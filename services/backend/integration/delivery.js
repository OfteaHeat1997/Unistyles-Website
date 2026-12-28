// Run with a dedicated local *_test database, PostgreSQL 16 and local Redis.
// Each run owns a new schema. No provider, email or WhatsApp calls leave this process.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const express = require('express');

test('checkout, scheduling, payment and delivery', async t => {
    const url = new URL(process.env.DATABASE_URL);
    assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.pathname.endsWith('_test'));
    process.env.TRACKING_NAMESPACE=randomUUID();
    process.env.LIVE_TRACKING='true';
    process.env.DELIVERY_MESSAGES='false';
    const schema = 'test_' + randomUUID().replaceAll('-', '');
    url.searchParams.set('options', '-c search_path=' + schema + ',public');
    process.env.DATABASE_URL = url.href;
    process.env.JWT_SECRET = randomUUID();
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';
    const db = require('../src/utils/db');
    const redis = require('../src/utils/redis');
    const sentoo = require('../src/services/sentoo');
    const notify = require('../src/utils/notifications');
    for (const fn of ['sendOrderConfirmation','sendWhatsAppNotification','sendOrderStatusUpdate'])
        notify[fn] = async () => {};
    const app = express();
    app.use(express.json());
    for (const route of ['orders','delivery','payments','admin','reviews'])
        app.use('/' + route, require('../src/routes/' + route));
    app.use(require('../src/middleware/errorHandler').errorHandler);
    const server = app.listen(0, '127.0.0.1');
    const activeTokens = [];
    const sessions = require('../src/services/accountSessions');
    t.after(async () => {
        server.close();
        await Promise.allSettled(activeTokens.map(token => sessions.logout(token)));
        redis.disconnect();
        await db.query('DROP SCHEMA ' + schema + ' CASCADE');
        await db.pool.end();
    });
    await db.query('CREATE SCHEMA ' + schema);
    await db.query(readFileSync(join(__dirname, '../../../database/init.sql'), 'utf8'));
    // Exercise the same runner and physical SQL files shipped in the API container.
    const migrations = join(__dirname, '../migrations');
    const migrate = require('../src/migrateDelivery');
    const client = await db.getClient();
    try { await migrate(client, migrations); }
    finally { client.release(); }
    await db.query(`CREATE TABLE products (id int PRIMARY KEY, ref text, name text, price numeric,
        in_stock boolean, stock_quantity int, image text, legacy_image text);
        INSERT INTO products VALUES (1,'U1','Test',100,true,30,null,null);
        INSERT INTO coupons(code, discount_type, discount_value) VALUES ('LESS','fixed',10)`);
    async function user(admin) {
        const { rows } = await db.query(`INSERT INTO users(email,password_hash,is_admin,is_verified)
            VALUES ($1,'unused',$2,true) RETURNING *`, [randomUUID() + '@example.invalid', admin]);
        const { token } = await sessions.start(rows[0]);
        activeTokens.push(token);
        return { Authorization: 'Bearer ' + token };
    }
    const owner = await user(true);
    const customer = await user(false);
    async function request(path, headers = {}, body, expected = 200) {
        const res = await fetch('http://127.0.0.1:' + server.address().port + path, {
            method: !body ? 'GET' : ((path.startsWith('/admin') && path!=='/admin/calendar') || path.endsWith('/cancel')) ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body)
        });
        const text = await res.text();
        assert.equal(res.status, expected, path + ' ' + text.slice(0, 150));
        if (!text.startsWith('{')) return {};
        return { ...JSON.parse(text), cookie: res.headers.get('set-cookie')?.split(';')[0] };
    }
    await t.test('mail diagnostics only run for the owner', async t => {
        const result = { smtp:'configuration', mx:'missing', spf:'missing', dmarc:'missing' };
        const check = t.mock.method(require('../src/services/mailStatus'), 'diagnose', async () => result);
        await request('/admin/connections/mail', customer, undefined, 403);
        assert.equal(check.mock.callCount(), 0);
        const status = await request('/admin/connections/mail', owner);
        assert.equal(status.smtp, result.smtp);
        assert.equal(check.mock.callCount(), 1);
    });
    async function verify(id){
        const {rows:[item]}=await db.query('SELECT id FROM order_items WHERE order_id=$1',[id]);
        await request('/admin/orders/'+id,owner,{status:'processing',stage:'prepared'},409);
        await request('/admin/orders/'+id+'/items/'+item.id,owner,{action:'checked'});
    }
    await t.test('only owner can set independent store phone and WhatsApp numbers',async()=>{
        const contacts={storePhone:'123 4567',storeChat:'+599 9 765 4321'};
        await request('/admin/calendar/contact',customer,contacts,403);
        await request('/admin/calendar/contact',owner,{...contacts,storePhone:'wrong'},400);
        await request('/admin/calendar/contact',owner,contacts);
        const {policy}=await request('/delivery/zones');
        assert.equal(policy.storePhone,'59991234567');
        assert.equal(policy.storeChat,'59997654321');
        assert.ok(policy.address);
    });
    await t.test('pickup before calendar setup and safe repeated deployment',async()=>{
        const client=await db.getClient();
        try {
            for(let i=0;i<2;i++) await migrate(client,migrations);
            assert.deepEqual(await require('../src/services/checkoutSchema')(client), { store: [], logistics: [] });
        } finally {client.release();}
        const q=await request('/delivery/quote',{}, {});
        assert.equal(q.coordinatePickup,true);
        assert.equal(q.homeDeliveryAvailable,false);
        const rates=await request('/delivery/zones');
        assert.equal(rates.homeDeliveryAvailable,false);
        assert.ok(rates.zones.every(z => z.bookable===false && !('polygon' in z)));
        const body={checkoutKey:randomUUID(),fulfilment:'pickup',coordinatePickup:true,
            shippingAddress:{name:'Test',phone:'1234567',street:'test',area:'Pickup',city:'Pickup'},
            items:[{productId:1,quantity:1}],expectedTotal:100,paymentMethod:'cod'};
        await request('/orders',{}, {...body,fulfilment:'delivery',paymentMethod:'bank_transfer',shippingAddress:{...body.shippingAddress,landmark:'test'}},400);
        const {order,cookie}=await request('/orders',{},body,201);
        const tracked=await request('/orders/track/'+order.orderNumber,{cookie});
        assert.equal(tracked.address.street,q.policy.address);
        await request('/orders/'+order.id+'/cancel',owner,{});
    });
    const date=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
    for(const area of ['pickup','near','far']) {
        await request('/admin/calendar',owner,{area,day:date,start:'09:00',end:'12:00',cutoff:date+'T08:00',point:'Shop 1',capacity:8},201);
        if(area!=='pickup'){
            const x=area==='near'?-69.1:-68.9;
            await request('/admin/calendar/zone/'+area,owner,{polygon:[[12.1,x],[12.2,x],[12.2,x+.08],[12.1,x+.08]]});
        }
    }
    const calendar=(await request('/admin/calendar',owner)).runs;
    await t.test('shipping availability requires an active boundary and a future run with capacity',async()=>{
        const rates=await request('/delivery/zones');
        assert.equal(rates.homeDeliveryAvailable,true);
        assert.deepEqual(rates.zones.filter(z=>z.bookable).map(z=>z.slug), ['near','far']);
        const quote=await request('/delivery/quote',{}, {lat:12.15,lng:-69.06});
        assert.equal(quote.homeDeliveryAvailable,true);
        assert.equal(quote.zone.slug,'near');
        assert.ok(!('polygon' in quote.zone));
    });
    function checkout(area, paymentMethod, expectedTotal, couponCode) {
        const route=area==='Pickup'?'pickup':area==='Santa María'?'near':'far';
        return {checkoutKey:randomUUID(),fulfilment:route==='pickup'?'pickup':'delivery',runId:calendar.find(r=>r.area===route).id,
            shippingAddress: { landmark:'Gate',lat:12.15,lng:area==='Other'?-69:route==='near'?-69.06:-68.86, name: 'Test', phone: '1234567', street: 'Test 1', city: 'Test', area },
            items: [{ productId: 1, quantity: 1 }], expectedTotal, paymentMethod, couponCode };
    }

    await t.test('local day cutoff exactly at 16 in Curaçao',async()=>{
        const {runs}=require('../src/services/fulfilment');
        const eve=new Date(Date.parse(date)-86400000).toISOString().slice(0,10);
        assert.equal((await runs(false,eve+'T15:59:59-04:00')).length,3);
        assert.equal((await runs(false,eve+'T16:01:00-04:00')).length,0);
    });
    await t.test('unknown fees, invalid quantities and stale totals do not reserve stock', async () => {
        const body = checkout('Other','bank_transfer',90,'LESS');
        await request('/orders', {}, body, 422);
        await request('/orders', {}, checkout('Punta','bank_transfer',100,'LESS'), 409);
        await request('/orders', {}, { ...body, items: [{ productId:1, quantity:-1 }] }, 400);
        assert.equal((await db.query('SELECT stock_quantity FROM products')).rows[0].stock_quantity, 30);
        assert.equal((await request('/delivery/calculate?area=Other&subtotal=99.99')).fee, null);
    });
    await t.test('private pickup and code verified cash collection',async()=>{
        await request('/orders',{},{...checkout('Pickup','cod',90,'LESS'),runId:undefined,coordinatePickup:true},409);
        await request('/orders',{},checkout('Santa María','cod',100,'LESS'),400);
        const { order,cookie }=await request('/orders',{},checkout('Pickup','cod',90,'LESS'),201);
        const track='/orders/track/'+order.orderNumber;
        await request(track,{},undefined,404);
        const {code,address}=await request(track,{cookie});
        assert.equal(address.street,'Kaya Rakeliou 60, Schelpwijk, Curaçao');
        const path='/admin/orders/'+order.id;
        await request(path,customer,{status:'confirmed'},403);
        await request(path+'/decision',owner,{decision:'accept',appointment:'10:00'});
        for(const status of ['confirmed','processing']) await request(path,owner,{status});
        await verify(order.id);
        await request(path,owner,{status:'processing',stage:'prepared'});
        await request(path,owner,{status:'shipped'});
        await request(path,owner,{status:'delivered',received:true},400);
        await request(path,owner,{status:'delivered',code,recipient:'Buyer'},409);
        await request(path,owner,{status:'delivered',received:true,code,recipient:'Buyer'});
        assert.equal((await request(track,{cookie})).paymentStatus,'paid');
        await request('/orders/'+order.id+'/issue',{cookie},{issue:'missing'},201);
        assert.equal((await request(track,{cookie})).issue,'missing');
    });
    await t.test('verified transfer sends one receipt even when retried after a route change', async t => {
        const mail = require('../src/services/mail');
        const wa = require('../src/services/whatsapp');
        const notices = require('../src/services/trackingNotice');
        const outbox = [];
        t.mock.method(mail, 'available', async () => true);
        t.mock.method(mail, 'publicOrigin', () => 'https://store.example.invalid');
        t.mock.method(mail, 'send', async message => { outbox.push(message); });
        t.mock.method(wa, 'isConfigured', () => false);
        const original = (await db.query("SELECT value FROM settings WHERE key='tracking'")).rows[0].value;
        t.after(async () => {
            process.env.DELIVERY_MESSAGES='false';
            await db.query("UPDATE settings SET value=$1 WHERE key='tracking'",[original]);
        });
        await db.query("UPDATE settings SET value=$1 WHERE key='tracking'",[{auto:true}]);
        process.env.DELIVERY_MESSAGES='true';
        const { order } = await request('/orders', customer, checkout('Montaña','bank_transfer',110,'LESS'), 201);
        assert.equal(order.deliveryFee, 20);
        const path = '/admin/orders/' + order.id;
        await request(path, owner, { status:'confirmed' }, 409);
        assert.equal(outbox.length,0);
        await request(path, owner, { status:'confirmed', received:true });
        assert.equal((await request('/orders',customer)).orders[0].paymentStatus, 'paid');
        const paid = (await db.query('SELECT * FROM orders WHERE id=$1',[order.id])).rows[0];
        const events = async () => (await db.query('SELECT kind,run_id,result FROM shipping_notices WHERE order_id=$1',[order.id])).rows;
        for(let i=0;i<60 && !(await events()).some(n=>n.result==='email');i++)
            await new Promise(resolve=>setTimeout(resolve,20));
        assert.equal(outbox.length,1);
        assert.equal(outbox[0].channel,'orders');
        assert.match(outbox[0].text,/XCG 110\.00/);
        assert.match(outbox[0].text, /https:\/\/store\.example\.invalid\/track-order\?/);
        assert.equal(outbox[0].to,(await db.query('SELECT email FROM users WHERE id=$1',[paid.user_id])).rows[0].email);
        await Promise.all([notices.notify(paid,'paid'),notices.notify({...paid,run_id:999},'paid')]);
        assert.deepEqual(await events(),[{kind:'paid',run_id:0,result:'email'}]);
        assert.equal(outbox.length,1);
        process.env.DELIVERY_MESSAGES='false';
        await notices.notify(paid,'shipped');
        assert.equal(outbox.length,1);
    });
    await t.test('exactly 100 ships free and repeated cancellation restores stock only once', async () => {
        const { order, cookie } = await request('/orders', {}, checkout('Santa María','whatsapp',100), 201);
        assert.equal(order.deliveryFee, 0);
        const path = '/orders/' + order.id + '/cancel';
        await request(path, { cookie }, {});
        await request(path, { cookie }, {}, 400);
        assert.equal((await db.query('SELECT stock_quantity FROM products')).rows[0].stock_quantity, 28);
    });
    await t.test('server pricing, capacity race, closed routes, failed stop and expiry',async()=>{
        const body=checkout('Santa María','bank_transfer',100,'LESS');
        const far=calendar.find(r=>r.area==='far');
        await request('/orders',{}, {...body,runId:far.id},409);
        const near=calendar.find(r=>r.area==='near');
        await request('/admin/calendar/'+near.id,owner,{closed:true});
        await request('/orders',{},body,409);
        await request('/admin/calendar/'+near.id,owner,{closed:false});
        await request('/admin/calendar',owner,{area:'near',day:date,start:'14:00',end:'16:00',cutoff:date+'T12:00',capacity:1},201);
        const runId=(await request('/admin/calendar',owner)).runs.find(r=>r.window_label.startsWith('14')).id;
        const create=()=>fetch('http://127.0.0.1:'+server.address().port+'/orders',{
            method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,runId,checkoutKey:randomUUID()})});
        const responses=await Promise.all([create(),create()]);
        assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
        const accepted=responses.find(r=>r.status===201);
        const cookie=accepted.headers.get('set-cookie').split(';')[0];
        const {order}=await accepted.json();
        assert.equal(order.deliveryFee,10);
        const path='/admin/orders/'+order.id;
        await request(path,owner,{status:'confirmed',received:true});
        await request(path,owner,{status:'processing'});
        await request(path+'/decision',owner,{decision:'accept',appointment:'14:30'});
        await request(path,owner,{status:'shipped'},409);
        await verify(order.id);
        await request(path,owner,{status:'processing',stage:'prepared'});
        await request(path,owner,{status:'processing',stage:'assigned'});
        await request(path,owner,{status:'shipped'});
        await request(path,owner,{status:'processing',failed:'absent',retryFee:8});
        await request(path,owner,{status:'processing',settleRetry:'paid'},409);
        const consent='/orders/'+order.id+'/redelivery';
        await request(consent,customer,{accept:true,amount:8},404);
        await request(consent,{cookie},{accept:true,amount:7},409);
        await request(consent,{cookie},{accept:true,amount:8});
        await request(path,owner,{status:'processing',settleRetry:'paid'});
        await request('/admin/routes/'+runId,owner,{minutes:40,km:15,fuel:4,expenses:2});
        const metrics=(await db.query('SELECT km FROM delivery_runs WHERE id=$1',[runId])).rows[0];
        assert.equal(Number(metrics.km),15);
        const report=await fetch('http://127.0.0.1:'+server.address().port+'/admin/routes',{headers:owner});
        const row=(await report.json()).find(r=>r.id===runId);
        assert.equal(row.failures,1);
        assert.equal(Number(row.revenue),8);
        await request('/orders',{}, {...body,runId,checkoutKey:randomUUID()},409);
        await request(path,owner,{status:'shipped'},409);
        await request(path,owner,{status:'processing',runId:near.id});
        await request(path+'/decision',owner,{decision:'accept',appointment:'10:00'});
        await request(path,owner,{status:'processing',stage:'assigned'});
        const pending=await request('/orders',{},body,201);
        await request(path,owner,{status:'shipped'});
        const receipt=require('../src/middleware/orderAccess').privateLink({order_number:pending.order.orderNumber,id:pending.order.id}).split('#receipt=')[1];
        const tracking='/orders/track/'+pending.order.orderNumber;
        assert.ok((await request(tracking,{'X-Receipt':receipt})).cookie);
        await db.query("UPDATE orders SET reserved_until=now()-interval '1 minute' WHERE id=$1",[pending.order.id]);
        await require('../src/services/fulfilment').expireReservations();
        assert.equal((await request(tracking,{cookie:pending.cookie})).status,'cancelled');
        await assert.rejects(db.query('DELETE FROM fulfilment_events WHERE order_id=$1',[order.id]),/append-only/);
    });
    await t.test('Bandabou Friday, local cutoff, holiday, fees and pickup settings',async()=>{
        const weekly={weekly:true,area:'bandabou',start:'14:00',end:'17:00',capacity:4};
        await request('/admin/calendar',owner,{...weekly,weekday:4},400);
        await request('/admin/calendar',owner,{...weekly,weekday:5,start:'08:00'},400);
        await request('/admin/calendar',owner,{...weekly,weekday:5},201);
        await request('/admin/calendar/zone/bandabou',owner,{polygon:[[12.1,-69.02],[12.2,-69.02],[12.2,-68.93],[12.1,-68.93]]});
        const first=(await request('/admin/calendar',owner)).runs.find(r=>r.area==='bandabou');
        assert.equal(new Date(first.day).getUTCDay(),5);
        assert.equal(first.cutoff.slice(-5),'16:00');
        await request('/admin/calendar/holiday',owner,{day:first.day,closed:true});
        assert.ok((await request('/admin/calendar',owner)).runs.find(r=>r.id===first.id).closed);
        await request('/admin/calendar/holiday',owner,{day:first.day,closed:false});
        const slot=(await request('/delivery/quote',{}, {lat:12.15,lng:-69})).runs.find(r=>r.area==='bandabou');
        const body={...checkout('Other','bank_transfer',120,'LESS'),runId:slot.id};
        const {order}=await request('/orders',customer,body,201);
        assert.equal(order.deliveryFee,30);
        await request('/orders',customer,body,409);
        await request('/admin/calendar/'+slot.id,owner,{closed:true});
        await request('/admin/orders/'+order.id,owner,{status:'confirmed',received:true});
        const moved=await request('/orders/track/'+order.orderNumber,customer);
        assert.equal(moved.exception,'rescheduled');
        assert.equal(Date.parse(moved.deliveryDate)-Date.parse(slot.day),7*86400000);
        await request('/admin/calendar/policy',owner,{address:'Next store',threshold:100,near:12,far:20,bandabou:30,options:{bandabou:{free:false,cutoff:'13:00'}},cutoff:'15:30',leadDays:1});
        const quote=await request('/delivery/quote',{}, {lat:12.15,lng:-69.06});
        assert.equal(quote.zone.fee,12);
        const special=await request('/delivery/quote',{}, {lat:12.15,lng:-69});
        const next=special.runs.find(r=>r.area==='bandabou');
        assert.ok(next.cutoff.endsWith('13:00'));
        await request('/orders',customer,{...checkout('Other','bank_transfer',130),runId:next.id},201);
        assert.equal(quote.policy.address,'Next store');
        assert.equal(quote.policy.storeChat,'59997654321');
        assert.ok(quote.runs.every(r=>r.cutoff.endsWith('15:30')));
    });
    await t.test('Sentoo disabled, then simulated concurrent starts, retry and duplicate webhook', async () => {
        const body = checkout('Suaz','sentoo',100);
        sentoo.isConfigured = () => false;
        await request('/orders', {}, body, 503);
        sentoo.isConfigured = () => true;
        let calls = 0;
        sentoo.createTransaction = async () => {
            calls++;
            return { transactionId:randomUUID(), paymentUrl:'https://example.invalid' };
        };
        let status = 'pending';
        sentoo.fetchStatus = async () => ({ status });
        const { order, cookie } = await request('/orders', {}, body, 201);
        const start = () => request('/payments/sentoo', { cookie }, { orderId:order.id });
        const [first] = await Promise.all([start(), start()]);
        assert.equal(calls, 1);
        const check = () => request('/payments/' + order.id + '/sentoo-status', { cookie });
        assert.equal((await check()).paymentStatus, 'pending');
        const webhook = id => request('/payments/sentoo/webhook', {}, { transaction_id:id });
        status = 'expired';
        await webhook(first.transactionId);
        assert.equal((await check()).paymentStatus, 'failed');
        const second = await start();
        status = 'pending';
        sentoo.fetchStatus = async id => ({ status: id === first.transactionId ? 'success' : status });
        await webhook(first.transactionId);
        assert.equal((await check()).paymentStatus, 'pending');
        status = 'success';
        await Promise.all([webhook(second.transactionId),webhook(second.transactionId)]);
        assert.equal((await check()).paymentStatus, 'paid');
        await request('/orders/' + order.id + '/cancel', { cookie }, {}, 409);
    });
    await t.test('owner sends one Sentoo link for WhatsApp, callback on another phone has status only',async()=>{
        await request('/admin/connections',customer,undefined,403);
        assert.equal((await request('/admin/connections',owner)).hasProducts,true);
        const {order}=await request('/orders',customer,checkout('Montaña','whatsapp',100),201);
        const path='/admin/orders/'+order.id;
        const link=path+'/payment-link';
        await request(link,customer,{},403);
        let calls=0,ref;
        sentoo.createTransaction=async input=>{
            calls++;
            assert.equal(input.amount,10000);
            ref=new URL(input.returnUrl).searchParams.get('ref');
            return {transactionId:randomUUID(),paymentUrl:'https://example.invalid/pay'};
        };
        sentoo.fetchStatus=async()=>({status:'success'});
        const [one,two]=await Promise.all([request(link,owner,{}),request(link,owner,{})]);
        assert.equal(calls,1);
        assert.equal(one.transactionId,two.transactionId);
        assert.ok(ref);
        await request(path,owner,{status:'confirmed',received:true},400);
        const check='/payments/'+order.id+'/sentoo-status';
        await request(check,{'X-Payment-Return':randomUUID()},undefined,404);
        const callback=await request(check,{'X-Payment-Return':ref});
        assert.equal(callback.paymentStatus,'paid');
        assert.equal(callback.orderNumber,undefined);
        assert.equal(callback.transactionId,undefined);
        await request(link,owner,{},409);
        await request('/orders/track/'+order.orderNumber,{'X-Payment-Return':ref},undefined,404);
    });
    await t.test('staff scope, two private legs, stale updates, messages and completion', async()=>{
        const role=async name=>{
            const headers=await user(false);
            const id=require('jsonwebtoken').decode(headers.Authorization.slice(7)).id;
            await db.query('UPDATE users SET logistics_role=$1 WHERE id=$2',[name,id]);
            return {headers,id};
        };
        const pack=await role('pack'),driver=await role('driver'),other=await role('driver');
        const run=calendar.find(r=>r.area==='far');
        await request('/admin/routes/'+run.id+'/driver',owner,{driver:driver.id});
        const list=[];
        for(let i=0;i<2;i++){
            const {order,cookie}=await request('/orders',{},checkout('Montaña','bank_transfer',110,'LESS'),201);
            const path='/admin/orders/'+order.id;
            const track='/orders/track/'+order.orderNumber;
            await request(path,pack.headers,{status:'confirmed',received:true},403);
            await request(path,owner,{status:'confirmed',received:true});
            await request(path+'/decision',owner,{decision:'accept',appointment:'11:00'});
            await request(path,pack.headers,{status:'processing'});
            const view=(await request('/admin/orders',pack.headers)).orders.find(o=>o.id===order.id);
            assert.ok(view && !view.total && !view.shipping_address);
            await request(path+'/items/'+view.items[0].id,pack.headers,{action:'checked'});
            await request(path,pack.headers,{status:'processing',stage:'prepared'});
            await request(path,owner,{status:'processing',stage:'assigned'});
            await request(path,other.headers,{status:'shipped'},403);

            list.push({order,cookie,track,path,gps:path+'/location'});
        }
        const [a,b]=list;
        for(const {path} of list) await request(path,driver.headers,{status:'shipped'});
        await request('/admin/routes',driver.headers,undefined,403);
        await request('/admin/calendar',pack.headers,undefined,403);
        const assigned=(await request('/admin/orders',driver.headers)).orders;
        assert.ok(assigned.length===2 && !assigned[0].total && !assigned[0].email);
        await request(a.gps,driver.headers,{start:true},409);
        await db.query("UPDATE delivery_runs SET day=(now() AT TIME ZONE 'America/Curacao')::date WHERE id=$1",[run.id]);
        await request(a.gps,other.headers,{start:true},403);
        const point={lat:12.15,lng:-68.86,accuracy:6,timestamp:Date.now()};
        const one=await request(a.gps,driver.headers,{start:true});
        await request(a.gps,driver.headers,{...one,...point,timestamp:0},400);
        const wa=require('../src/services/whatsapp');
        const messages=[];
        wa.isConfigured=()=>true;
        wa.sendTextMessage=async(phone,text)=>{messages.push(text);return {wamid:'mock'};};
        process.env.DELIVERY_MESSAGES='true';
        process.env.SITE_URL='https://example.invalid';
        await db.query("UPDATE settings SET value='{\"auto\":true}' WHERE key='tracking'");
        for(let i=0;i<2;i++) await request(a.gps,driver.headers,{...one,...point});
        assert.equal(messages.length,1);
        assert.match(messages[0],/Estamos cerca/);
        const read=x=>request(x.track,{cookie:x.cookie});
        const [first,second]=await Promise.all([read(a),read(b)]);
        assert.ok(first.driver.nearby && first.driver.minutes===null && !second.driver);
        await request(b.track,{cookie:a.cookie},undefined,404);
        const two=await request(b.gps,driver.headers,{start:true});
        await request(a.gps,driver.headers,{...one,...point},409);
        await request(b.gps,driver.headers,{...two,...point});
        assert.equal((await read(a)).driver,null);
        await request(b.gps,driver.headers,{stop:true},400);
        await request(b.gps,driver.headers,{...one,stop:true});
        assert.ok((await read(b)).driver);
        await request(b.gps,driver.headers,{...two,stop:true});
        assert.equal((await read(b)).driver,null);
        const again=await request(b.gps,driver.headers,{start:true});
        await request(b.gps,driver.headers,{...again,...point});
        await request(b.path,driver.headers,{status:'delivered',recipient:'Demo',code:second.code});
        assert.equal((await read(b)).driver,null);
        await request(b.gps,driver.headers,{...again,...point},409);
        await request(a.path,driver.headers,{status:'processing',failed:'address'});
        assert.equal((await read(a)).driver,null);
        process.env.DELIVERY_MESSAGES='false';
        const audit=await db.query("SELECT actor,before_state FROM logistics_audit WHERE record_key=$1 AND after_state->>'status'='delivered'",[b.order.id]);
        assert.equal(audit.rows[0].actor,driver.id);
        assert.equal(audit.rows[0].before_state.status,'shipped');
    });
    await t.test('custom zone, external sale, size inventory and private links',async()=>{
        await request('/admin/calendar/settings/new-zone',owner,{name:'Demo',fee:7});
        const area=(await request('/admin/calendar',owner)).zones.find(z=>z.name==='Demo').slug;
        await request('/admin/calendar/policy',owner,{address:'Next store',threshold:100,near:12,far:20,bandabou:30,options:{[area]:{fee:7,free:false,active:true,cutoff:''}},cutoff:'15:30',leadDays:1});
        await request('/admin/calendar/zone/'+area,owner,{polygon:[[12.2,-69],[12.3,-69],[12.3,-68.93],[12.2,-68.93]]});
        await request('/admin/calendar',owner,{area,day:date,start:'09:00',end:'12:00',capacity:2},201);
        const quote=await request('/delivery/quote',{}, {lat:12.25,lng:-68.97});
        assert.equal(quote.zone.fee,7);
        await db.query(`ALTER TABLE products ADD COLUMN variants jsonb;
            UPDATE products SET variants='[{"size":"M","color":"Red","inStock":true,"stockQuantity":1}]'`);
        const body=checkout('Other','bank_transfer',107);
        body.runId=quote.runs.find(r=>r.area===area).id;
        Object.assign(body.shippingAddress,{lat:12.25,lng:-68.97});
        body.items[0].size='M';body.items[0].color='Red';
        await request('/orders',customer,{...body,channel:'Instagram'},403);
        const {order}=await request('/orders',owner,{...body,channel:'Instagram'},201);
        await request('/orders',customer,{...body,checkoutKey:randomUUID()},409);
        await request('/orders/'+order.id+'/cancel',owner,{});
        const sale=await request('/orders',customer,{...body,checkoutKey:randomUUID()},201);
        const dbOrder=(await db.query('SELECT * FROM orders WHERE id=$1',[sale.order.id])).rows[0];
        const receipt=require('../src/middleware/orderAccess').privateLink(dbOrder).split('#receipt=')[1];
        const view=await request('/orders/track/'+sale.order.orderNumber,{'X-Receipt':receipt});
        assert.ok(view.readOnly && !view.code);
        await request('/orders/'+sale.order.id+'/cancel',{cookie:view.cookie},{},403);
    });

    await t.test('review migration refuses legacy rows, ongoing writes and incompatible relationships', async () => {
        const repair = require('../src/migrateReviews');
        const client = await db.getClient();
        const blocker = await db.getClient();
        try {
            assert.equal(await repair(client), 'empty-uuid');
            await request('/reviews/product/1', {}, undefined, 503);
            await client.query('INSERT INTO reviews (product_id, rating) VALUES ($1, 4)', [randomUUID()]);
            assert.equal(await repair(client, {apply:true}), 'not-empty');
            assert.equal((await client.query('SELECT 1 FROM reviews')).rowCount,1);
            await client.query('DELETE FROM reviews');
            await client.query('ALTER TABLE reviews ADD CONSTRAINT fixture_fk FOREIGN KEY(product_id) REFERENCES orders(id)');
            assert.equal(await repair(client, {apply:true}), 'incompatible');
            await client.query('ALTER TABLE reviews DROP CONSTRAINT fixture_fk');
            await client.query('CREATE TABLE directus_relations (many_collection text, many_field text, one_collection text, one_field text)');
            await client.query("INSERT INTO directus_relations VALUES ('reviews','product_id')");
            assert.equal(await repair(client, {apply:true}), 'cms-relation');
            await client.query('DELETE FROM directus_relations');
            await client.query("INSERT INTO directus_relations (one_collection,one_field) VALUES ('reviews','product_id')");
            assert.equal(await repair(client, {apply:true}), 'cms-relation');
            await client.query('DELETE FROM directus_relations');
            await client.query('CREATE TABLE directus_fields (collection text, field text, special text, interface text)');
            await client.query("INSERT INTO directus_fields VALUES ('reviews','product_id','m2o','select-dropdown-m2o')");
            assert.equal(await repair(client, {apply:true}), 'cms-field');
            await client.query('DELETE FROM directus_fields');
            await blocker.query('BEGIN');
            await blocker.query('LOCK TABLE directus_fields IN ROW EXCLUSIVE MODE');
            await assert.rejects(repair(client, {apply:true}), {code:'55P03'});
            await blocker.query('ROLLBACK');
            await blocker.query('BEGIN');
            await blocker.query("SELECT pg_advisory_xact_lock(hashtext('unistyles.delivery.v5'))");
            await assert.rejects(repair(client, {apply:true}), /schema-busy/);
            await blocker.query('ROLLBACK');
            await blocker.query('BEGIN');
            await blocker.query('LOCK TABLE reviews IN ROW EXCLUSIVE MODE');
            await assert.rejects(repair(client, {apply:true}), {code:'55P03'});
            await blocker.query('ROLLBACK');
            assert.equal(await repair(client), 'empty-uuid');
            // Index name conflict must roll back the preceding ALTER.
            await client.query('CREATE INDEX idx_reviews_one_per_user ON reviews(title)');
            await assert.rejects(repair(client, {apply:true}), {code:'42P07'});
            assert.equal(await repair(client), 'empty-uuid');
            await client.query('DROP INDEX idx_reviews_one_per_user');
            assert.equal(await repair(client, {apply:true}), 'converted-empty-table');
            assert.equal(await repair(client, {apply:true}), 'already-integer');
        } finally {
            await blocker.query('ROLLBACK');
            blocker.release();
            client.release();
        }
    });

    await t.test('reviews use the signed-in customer and the delivered product, and reject concurrent duplicates', async () => {
        const path='/reviews/product/1';
        assert.equal((await request(path)).summary.totalReviews,0);
        const body={productId:1, rating:5, title:'Test', comment:'Synthetic'};
        await request('/reviews',{},body,401);
        await request('/reviews',customer,{...body,productId:999},404);
        await request('/reviews',customer,{...body,rating:6},400);
        await request('/reviews',customer,{...body,productId:[1]},400);
        const customerId=require('jsonwebtoken').decode(customer.Authorization.slice(7)).id;
        const {rows:[purchase]}=await db.query(`INSERT INTO orders
            (user_id,payment_method,subtotal,total,shipping_address,status,payment_status)
            VALUES ($1,'cod',100,100,'{}','delivered','paid') RETURNING id`,[customerId]);
        await db.query("INSERT INTO order_items (order_id,product_id,product_sku,product_name,quantity,price) VALUES ($1,1,'TEST-1','Test',1,100)",[purchase.id]);
        await request('/reviews',owner,{...body,orderId:purchase.id},400);
        const submit=()=>fetch('http://127.0.0.1:'+server.address().port+'/reviews',{
            method:'POST',headers:{...customer,'Content-Type':'application/json'},body:JSON.stringify(body)});
        const responses=await Promise.all([submit(),submit()]);
        assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);
        assert.equal((await responses.find(r=>r.status===201).json()).review.isVerified,true);
        assert.equal((await db.query('SELECT order_id FROM reviews WHERE user_id=$1',[customerId])).rows[0].order_id,purchase.id);
        const unverified=await request('/reviews',owner,{...body,rating:3,isVerified:true},201);
        assert.equal(unverified.review.isVerified,false);
        const publicPage=await request(path+'?limit=1');
        assert.equal(publicPage.summary.averageRating,4);
        assert.equal(publicPage.pagination.totalPages,2);
        assert.equal(publicPage.reviews.length,1);
        assert.ok(!JSON.stringify(publicPage).includes(purchase.id));
        await db.query('UPDATE reviews SET is_approved=false WHERE id=$1',[unverified.review.id]);
        assert.equal((await request(path)).summary.totalReviews,1);
        assert.equal((await request('/reviews/product/2')).summary.totalReviews,0);
    });
});
