const db=require('../utils/db');
const today="(now() AT TIME ZONE 'America/Curacao')::date";
const active="o.status NOT IN ('delivered','cancelled')";
const home="o.fulfilment='delivery'";
const filters={
    new: "o.status IN ('pending','awaiting_payment')",
    unpaid: "o.payment_status IN ('pending','failed')",
    prepare:"o.status IN ('confirmed','processing') AND o.packing_stage IS NULL",
    prepared:"o.status='processing' AND o.packing_stage IS NOT NULL",
    pickup:"o.fulfilment='pickup'",
    today:home+' AND o.delivery_date='+today,
    tomorrow:home+' AND o.delivery_date='+today+'+1',
    shipped:home+" AND o.status='shipped'",
    delivered:"o.status='delivered' AND "+home,
    failed:"EXISTS(SELECT FROM fulfilment_events e WHERE e.order_id=o.id AND e.stage='failed')",
    bandabou:"z.slug='bandabou'",
    revenue:"o.status='delivered' AND o.delivery_fee>0",
    incidents:"(o.customer_issue IS NOT NULL OR o.exception IS NOT NULL OR (r.closed AND "+active+") OR EXISTS (SELECT FROM shipping_notices n WHERE n.order_id=o.id AND n.result='failed'))",
    late:"(o.delivery_date<="+today+" AND o.status<>'shipped')",
    inventory:"EXISTS (SELECT FROM order_items i LEFT JOIN products p ON p.id=i.product_id WHERE i.order_id=o.id AND (p.id IS NULL OR p.stock_quantity<0))",
    messages:"EXISTS (SELECT FROM whatsapp_messages w WHERE w.order_id=o.id AND w.direction='outbound' AND w.status='failed') OR EXISTS (SELECT FROM shipping_notices n WHERE n.order_id=o.id AND (n.result='failed' OR (n.result='pending' AND n.created_at<now()-interval '2 minutes')))",
    missing:"EXISTS (SELECT FROM order_items i WHERE i.order_id=o.id AND i.missing)",
    pin:home+' AND (o.delivery_lat IS NULL OR o.delivery_lng IS NULL)',
    driver:home+" AND (o.status='shipped' OR o.packing_stage='assigned')"
};
for(const name of Object.keys(filters))
    if(!['delivered','failed','revenue','incidents','messages'].includes(name)) filters[name]=active+' AND '+filters[name];
const from=' FROM orders o LEFT JOIN run_calendar r ON r.id=o.run_id LEFT JOIN delivery_zones z ON z.id=o.delivery_zone_id ';
async function list(req,sql){
    const {q,day,zone,status,method,payment,run,group}=req.query;
    const page=Math.max(1,parseInt(req.query.page)||1);
    const conditions=[],params=[];
    const add=(field,value)=>{params.push(value); conditions.push(field+'=$'+params.length);};
    if(req.staff==='driver'){add('r.driver_id',req.user.id);conditions.push(filters.driver);}
    if(req.staff==='pack') conditions.push(filters.prepare);
    if(req.staff && (group||q||zone||payment)) throw Object.assign(Error('Restricted filter'),{statusCode:403});
    if(Object.hasOwn(filters,group)) conditions.push(filters[group]);
    if(q){
        params.push('%'+String(q).slice(0,100)+'%');
        conditions.push("concat_ws(' ',o.order_number,o.shipping_address->>'name',o.shipping_address->>'phone',o.shipping_address->>'whatsapp') ILIKE $"+params.length);
    }
    for(const [field,value] of Object.entries({'o.delivery_date':day,'z.slug':zone,'o.status':status,'o.fulfilment':method,'o.payment_status':payment,'o.run_id':run}))
        if(value) add(field,value);
    const where=conditions.length?' WHERE '+conditions.map(c=>'('+c+')').join(' AND '):'';
    const limit=20;
    const sort=" ORDER BY "+(req.staff==='driver'||group==='driver'?"(o.status='shipped') DESC,":"")+"  (o.status IN ('cancelled','delivered')),o.delivery_date NULLS FIRST,o.priority DESC,o.appointment,o.delivery_time_slot,o.created_at DESC,o.id ";
    // The local environment may be started before the Directus catalog is provisioned.
    const available=(await db.query("SELECT to_regclass('products') AS products")).rows[0].products
    const safeFilters=available?filters:{...filters,inventory:'false'}
    if(group==='inventory'&&!available) return {orders:[],total:0,page,limit,totalPages:0,noCatalog:true};
    const [orders,count,summary]=await Promise.all([
        db.query(sql+where+sort+'LIMIT 20 OFFSET '+(page-1)*limit,params),
        db.query('SELECT count(*)'+from+where,params),
        req.staff?null:db.query('SELECT '+Object.entries(safeFilters).map(([k,v])=>'count(*) FILTER(WHERE '+v+')::int AS "'+k+'"').join(',')+
          ",coalesce(sum(o.delivery_fee) FILTER(WHERE "+filters.revenue+"),0) amount"+from)
    ]);
    const total=Number(count.rows[0].count);
    return {orders:orders.rows.map(o=>require('./staff').project(o,req.staff)),total,page,limit,totalPages:Math.ceil(total/limit),summary:summary?.rows[0],
        noCatalog:!available,live:require('./tracking').enabled()};
}
module.exports=list;
