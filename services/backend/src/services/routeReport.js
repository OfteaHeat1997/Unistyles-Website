const db = require('../utils/db');
const { asyncHandler } = require('../middleware/errorHandler');

// Use local plane distances at 12 degrees north, never an estimated road time.
function sequence(rows) {
    const stops=[];
    while(rows.length) {
        const last=stops.at(-1)?.shipping_address;
        const distance=({shipping_address:p})=>last ?
            (p.lat-last.lat)**2 + ((p.lng-last.lng)*0.978)**2 : 0;
        rows.sort((a,b)=>b.priority-a.priority || distance(a)-distance(b));
        stops.push(rows.shift());
    }
    return stops;
}
module.exports=function routes(router,auth,admin){
    router.get('/routes',auth,admin,asyncHandler(async(req,res)=>{
        const {rows}=await db.query(`WITH events AS (
            SELECT run_id,count(*) FILTER (WHERE stage='failed') failures
            FROM fulfilment_events GROUP BY run_id
        ), bookings AS (
            SELECT run_id,count(*) booked,count(*) FILTER (WHERE status='delivered') delivered,
                count(*) FILTER (WHERE status='delivered' AND delivery_fee=0) free,
                sum(subtotal-discount) transported,
                CASE WHEN bool_and(costs.cost IS NOT NULL) THEN sum(subtotal-discount-costs.cost) END margin,
                sum(delivery_fee) FILTER (WHERE status='delivered') revenue
            FROM orders LEFT JOIN LATERAL (
                  SELECT CASE WHEN bool_and(unit_cost IS NOT NULL) THEN sum(unit_cost*quantity) END cost
                  FROM order_items WHERE order_id=orders.id
                ) costs ON true WHERE status<>'cancelled' GROUP BY run_id
        ), receipts AS (
            SELECT run_id,sum(retry_fee) extra FROM (
              SELECT retry_fee,retry_state,lag(retry_state) OVER (PARTITION BY order_id ORDER BY id) previous,
                (SELECT f.run_id FROM fulfilment_events f WHERE f.order_id=e.order_id AND f.stage='failed'
                  AND f.id<e.id ORDER BY f.id DESC LIMIT 1) run_id
              FROM fulfilment_events e
            ) x WHERE retry_state='paid' AND previous IS DISTINCT FROM 'paid' GROUP BY run_id
        )
        SELECT r.id,r.area,r.day::text,r.window_label,r.km,r.minutes,r.fuel,r.expenses,r.retry_cost,r.driver_id,r.departed_at,r.finished_at,b.margin,
          coalesce(b.booked,0)::int booked,coalesce(e.failures,0)::int failures,coalesce(b.delivered,0)::int delivered,
          coalesce(b.free,0)::int free,coalesce(b.transported,0) transported,
          coalesce(b.revenue,0)+coalesce(p.extra,0) revenue
        FROM delivery_runs r LEFT JOIN bookings b ON r.id=b.run_id LEFT JOIN events e ON r.id=e.run_id
        LEFT JOIN receipts p ON r.id=p.run_id
        WHERE area<>'pickup' AND (b.booked>0 OR e.failures>0 OR r.km IS NOT NULL OR day>=(now() AT TIME ZONE 'America/Curacao')::date)
        ORDER BY r.day DESC,r.window_label`);
        res.set('Cache-Control','no-store').json(rows);
    }));
    router.get('/routes/:id',auth,admin,asyncHandler(async(req,res)=>{
        const {rows}=await db.query(`SELECT id,order_number,status,priority,appointment,shipping_address,
            (SELECT json_agg(json_build_object('sku',product_sku,'name',product_name,'size',size,'color',color,'qty',quantity))
            FROM order_items WHERE order_id=orders.id) items
          FROM orders WHERE run_id=$1 AND fulfilment='delivery' AND status<>'cancelled'
          ORDER BY appointment NULLS LAST,created_at`,[req.params.id]);
        res.set('Cache-Control','no-store').json(sequence(rows));
    }));
    router.get('/routes/:id/estimate',auth,admin,asyncHandler(async(req,res)=>{
        const base=process.env.TRACKING_OSRM_URL;
        if(!base) return res.json({minutes:null});
        const {rows}=await db.query(`SELECT priority,shipping_address FROM orders WHERE run_id=$1 AND fulfilment='delivery'
          AND status NOT IN ('cancelled','delivered') ORDER BY appointment NULLS LAST,created_at`,[req.params.id]);
        if(rows.length<2) return res.json({minutes:null});
        const points=sequence(rows).map(({shipping_address:a})=>Number(a.lng)+','+Number(a.lat));
        try {
            const response=await fetch(base+'/route/v1/driving/'+points.join(';')+'?overview=false',
              {signal:AbortSignal.timeout(4000),redirect:'error'});
            const {code,routes,waypoints}=await response.json();
            const seconds=routes?.[0]?.duration;
            if(response.ok && code==='Ok' && waypoints?.length===points.length && waypoints.every(w=>w.distance<=50)
                && Number.isFinite(seconds)&&seconds>0)
                return res.json({minutes:Math.ceil(seconds/60),km:(routes[0].distance/1000).toFixed(1)});
        } catch { /* No route estimate. */ }
        res.json({minutes:null});
    }));
    router.put('/routes/:id',auth,admin,asyncHandler(async(req,res)=>{
        const {km,minutes,fuel,expenses,retry_cost=0}=req.body;
        if(!Number.isInteger(minutes)|| ![km,minutes,fuel,expenses,retry_cost].every(n=>Number.isFinite(n)&&n>=0&&n<=999999&&Number(n.toFixed(2))===n))
            return res.sendStatus(400);
        const result=await db.query(`UPDATE delivery_runs SET km=$2,minutes=$3,fuel=$4,expenses=$5,retry_cost=$6
            WHERE id=$1 AND area<>'pickup'`,[req.params.id,km,minutes,fuel,expenses,retry_cost]);
        res.sendStatus(result.rowCount?200:404);
    }));
};
