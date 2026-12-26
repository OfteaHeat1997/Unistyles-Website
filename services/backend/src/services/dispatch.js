const db = require('../utils/db');

const whatsapp = require('./whatsapp');
const { asyncHandler } = require('../middleware/errorHandler');
const { validPoint } = require('./fulfilment');
const time = /^([01]\d|2[0-3]):[0-5]\d$/;
const date = d => typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
const validCapacity = n=>Number.isInteger(n) && n>=1 && n<=100;
const money = n=>Number.isFinite(n) && n>=0 && n<=99999 && Number(n.toFixed(2))===n;

module.exports = function dispatch(router,authenticate,requireAdmin) {
    const put=(url,handler)=>router.put(url,authenticate,requireAdmin,asyncHandler(handler));

    put('/calendar/contact',async(req,res)=>{
        const contact={};
        for(const key of ['storePhone','storeChat']){
            const value=req.body[key];
            if(typeof value!=='string' || value.length>30 || !/^\+?[0-9 ()-]*$/.test(value))
                return res.status(400).json({error:'Revisa los números de contacto.'});
            let digits=value.replace(/\D/g,'');
            if(/^([0]?9)?\d{7}$/.test(digits)) digits='5999'+digits.slice(-7);
            if(value.trim() && !/^[1-9]\d{9,14}$/.test(digits))
                return res.status(400).json({error:'Escribe 7 dígitos locales o el número con código de país.'});
            contact[key]=digits;
        }
        await db.query("UPDATE settings SET value=value || $1::jsonb WHERE key='dispatch_policy'",[contact]);
        res.json(contact);
    });

    put('/calendar/policy',async(req,res)=>{
        const {address,cutoff,leadDays,threshold,near,far,bandabou,options={}}=req.body;
        if(!options || Object.keys(options).some(k=>!options[k] || (k.startsWith('custom-')&&!money(options[k].fee)) ||
            (typeof options[k].free!=='boolean'||(options[k].cutoff && !time.test(options[k].cutoff))))) return res.sendStatus(400);
        if(typeof address!=='string' || !address.trim() || address.length>200 || !time.test(cutoff) ||
           !Number.isInteger(leadDays) || leadDays<1 || leadDays>7 || ![threshold,near,far,bandabou].every(money))
            return res.status(400).json({error:'Check the pickup address, prices, preparation days and cutoff.'});
        await db.query(`WITH policy AS (
            UPDATE settings SET value=value || $1::jsonb WHERE key='dispatch_policy'
        ), threshold AS (
            UPDATE settings SET value=to_jsonb($2::numeric) WHERE key='free_delivery_threshold'
        ) UPDATE delivery_zones SET fee=CASE slug WHEN 'near' THEN $3::numeric WHEN 'far' THEN $4::numeric WHEN 'bandabou' THEN $5::numeric ELSE coalesce(($6::jsonb->slug->>'fee')::numeric,fee) END,
            is_active=coalesce(($6::jsonb->slug->>'active')::boolean,is_active),
            free_enabled=coalesce(($6::jsonb->slug->>'free')::boolean,free_enabled),
            route_cutoff=CASE WHEN $6::jsonb ? slug THEN nullif($6::jsonb->slug->>'cutoff','')::time ELSE route_cutoff END,
            free_threshold=$2::numeric WHERE slug IN ('near','far','bandabou') OR slug LIKE 'custom-%'`,
            [{address:address.trim(),cutoff,leadDays},threshold,near,far,bandabou,options]);
        res.json({saved:true});
    });

    put('/calendar/holiday',async(req,res)=>{
        const {day,closed,until=day}=req.body;
        if(!date(until)||until<day||Date.parse(until)-Date.parse(day)>366*86400000) return res.sendStatus(400);
        if(!date(day) || typeof closed!=='boolean') return res.sendStatus(400);
        await db.query(closed?'INSERT INTO service_holidays(day) SELECT generate_series($1::date,$2::date,interval \'1 day\') ON CONFLICT DO NOTHING':
            'DELETE FROM service_holidays WHERE day BETWEEN $1 AND $2',[day,until]);
        res.json({saved:true});
    });

    router.post('/calendar',authenticate,requireAdmin,asyncHandler(async(req,res)=>{
        const {area,day,start,end,capacity,weekly} = req.body;
        const weekday=weekly?req.body.weekday:new Date(day).getUTCDay();
        if (!(area==='pickup'||(await db.query("SELECT id FROM delivery_zones WHERE slug=$1 AND (slug IN ('near','far','bandabou') OR slug LIKE 'custom-%')",[area])).rowCount) || !time.test(start) || !time.test(end) || start>=end ||
            !validCapacity(capacity) || !Number.isInteger(weekday) || weekday<0 || weekday>6 ||
            (!weekly && (!date(day) || day<=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Curacao'}))))
            return res.status(400).json({error:'Check the date, capacity and local times.'});
        if(area==='bandabou' && (weekday!==5 || start!=='14:00' || end!=='17:00'))
            return res.status(400).json({error:'Bandabou runs only on Friday afternoons (14:00–17:00).'});
        if (weekly) {
            await db.query('INSERT INTO weekly_routes(area,weekday,window_label,capacity) VALUES ($1,$2,$3,$4)',
                [area,weekday,start+'–'+end,capacity]);
            await db.query('SELECT expand_routes()');
        } else {
            const inserted=await db.query(`INSERT INTO delivery_runs(area,day,window_label,capacity)
                SELECT $1,$2::date,$3,$4 FROM settings WHERE key='dispatch_policy' AND
                (($2::date-(value->>'leadDays')::int)+coalesce((SELECT route_cutoff FROM delivery_zones WHERE slug=$1),(value->>'cutoff')::time)) AT TIME ZONE 'America/Curacao'>now()`,
                [area,day,start+'–'+end,capacity]);
            if(!inserted.rowCount) return res.status(409).json({error:'The cutoff has passed. Choose a later date.'});
        }
        res.status(201).json({saved:true});
    }));

    put('/calendar/weekly/:id',async(req,res)=>{
        const {active,capacity}=req.body;
        if(typeof active!=='boolean' || !validCapacity(capacity)) return res.sendStatus(400);
        await db.query(`WITH route AS (
            UPDATE weekly_routes SET active=$2,capacity=$3 WHERE id=$1 RETURNING id
        ) UPDATE delivery_runs r SET capacity=greatest($3,(SELECT count(*)::int FROM orders WHERE run_id=r.id AND status<>'cancelled'))
          WHERE route_id IN (SELECT id FROM route) AND day>=(now() AT TIME ZONE 'America/Curacao')::date`,
          [req.params.id,active,capacity]);
        if(active) await db.query('SELECT expand_routes()');
        res.json({saved:true});
    });

    put('/calendar/:id',async(req,res)=>{
        const {closed,capacity}=req.body;
        if(typeof closed!=='boolean' || (capacity!==undefined && !validCapacity(capacity))) return res.sendStatus(400);
        const changed=await db.query(`UPDATE delivery_runs r SET closed=$1, capacity=coalesce($3,capacity)
            WHERE id=$2 AND ($3::int IS NULL OR $3 >= (SELECT count(*) FROM orders WHERE run_id=r.id AND status<>'cancelled'))`,
            [closed,req.params.id,capacity]);
        if (!changed.rowCount) return res.status(409).json({error:'Capacity cannot be below bookings.'});
        res.json({saved:true});
    });

    put('/orders/:id/decision',async(req,res)=>{
        const {appointment,decision,priority}=req.body;
        const id=req.params.id;
        let result;
        if(Number.isInteger(priority) && priority>=0 && priority<=9999) {
            result=await db.query("UPDATE orders SET priority=$2 WHERE id=$1 AND status NOT IN ('cancelled','delivered')",[id,priority]);
        } else if(decision==='accept' && time.test(appointment)) {
            result=await db.query(`UPDATE orders o SET dispatch_decision='accepted',appointment=$2::time,exception=NULL
                FROM run_calendar r WHERE o.id=$1 AND r.id=o.run_id AND NOT r.closed
                AND o.status NOT IN ('cancelled','delivered','shipped')
                AND $2::time>=split_part(r.window_label,'–',1)::time AND $2::time<split_part(r.window_label,'–',2)::time
                AND (r.day+$2::time) AT TIME ZONE 'America/Curacao'>now()`,[id,appointment]);
        } else if(decision==='decline') {
            result=await db.query(`UPDATE orders SET packing_stage=CASE WHEN packing_stage='assigned' THEN 'prepared' ELSE packing_stage END,dispatch_decision='declined',appointment=NULL,run_id=NULL,
                delivery_date=NULL,delivery_time_slot=NULL,exception='reschedule'
                WHERE id=$1 AND status NOT IN ('cancelled','delivered','shipped')`,[id]);
        }
        if(!result?.rowCount) return res.status(409).json({error:'Choose a future time inside the booked window.'});
        if(decision==='accept'||decision==='decline'){
            const {rows:[order]}=await db.query('SELECT * FROM orders WHERE id=$1',[id]);
            require('./trackingNotice').notify(order,decision==='accept'?'scheduled':'rescheduled').catch(()=>{});
        }
        res.json({saved:true});
    });

    router.put('/orders/:id/location',authenticate,require('./staff').access('driver'),asyncHandler(require('./tracking').update));
    put('/calendar/settings/tracking',async(req,res)=>{
        const {messages,auto,seconds,retry}=req.body;
        if(![15,20,25,30].includes(seconds)||typeof auto!=='boolean'||!money(retry)||!messages||
            Object.keys(require('./trackingNotice').defaults).some(k=>typeof messages[k]!=='string'||!messages[k].trim()||messages[k].length>500))
            return res.sendStatus(400);
        await db.query("UPDATE settings SET value=$1 WHERE key='tracking'",[{messages,auto,seconds,retry}]);
        res.json({saved:true});
    });
    put('/calendar/settings/new-zone',async(req,res)=>{
        const {name,fee}=req.body;
        if(!money(fee)||typeof name!=='string'||!name.trim()||name.length>100) return res.sendStatus(400);
        await db.query("INSERT INTO delivery_zones(slug,name,fee,free_enabled,is_active) VALUES($1,$2,$3,false,false)",
            ['custom-'+require('node:crypto').randomUUID(),name.trim(),fee]);
        res.json({saved:true});
    });
    router.get('/orders/:id/link',authenticate,requireAdmin,asyncHandler(async(req,res)=>{
        const {rows:[order]}=await db.query('SELECT id,order_number,user_id FROM orders WHERE id=$1',[req.params.id]);
        if(!order) return res.sendStatus(404);
        res.set('Cache-Control','private, no-store').json({link:require('../middleware/orderAccess').viewPath(order)});
    }));

    put('/orders/:id/message',async(req,res)=>{
        const {rows:[order]}=await db.query('SELECT * FROM orders WHERE id=$1',[req.params.id]);
        if(!order || !whatsapp.isConfigured()) return res.status(503).json({error:'Use the manual WhatsApp link.'});
        const text=req.body.text;
        if(typeof text!=='string' || !text.trim() || text.length>900) return res.sendStatus(400);
        const sent=await whatsapp.sendTextMessage(order.shipping_address.whatsapp || order.shipping_address.phone,text,order.id);
        if(!sent?.wamid) return res.status(502).json({error:'Message not accepted. Use the manual WhatsApp link.'});
        res.json({accepted:true});
    });
};
