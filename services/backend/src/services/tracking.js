const {randomUUID}=require('node:crypto');
const redis=require('../utils/redis');
const db=require('../utils/db');
const {validPoint}=require('./fulfilment');
const {notify}=require('./trackingNotice');

// A single owner can broadcast one leg at a time, even across tabs or devices.
const key='unistyles:active-leg:'+(process.env.TRACKING_NAMESPACE||'shop');
const enabled=()=>process.env.LIVE_TRACKING==='true';
async function stop(id,session=''){
    await redis.eval(`if redis.call('hget',KEYS[1],'order')==ARGV[1] and
        (ARGV[2]=='' or redis.call('hget',KEYS[1],'session')==ARGV[2]) then
        return redis.call('del',KEYS[1]) end return 0`,1,key,id,session);
}
async function position(id){
    if(!enabled()) return null;
    const [order,point,until]=await redis.hmget(key,'order','point','until');
    if(order!==id || !point || Number(until)<=Date.now()) return null;
    const data=JSON.parse(point);
    return Date.now()-data.at<120000 ? data : null;
}

// Optional trusted OSRM endpoint. Suppress estimates on a poor fix or road snap.
async function eta(lat,lng,dest){
    const base=process.env.TRACKING_OSRM_URL;
    if(!base) return null;
    try {
        const res=await fetch(base+'/route/v1/driving/'+lng+','+lat+';'+Number(dest.lng)+','+Number(dest.lat)+'?overview=false',
            {signal:AbortSignal.timeout(3500),redirect:'error'});
        if(!res.ok) return null;
        const {code,routes,waypoints}=await res.json();
        const duration=routes?.[0]?.duration;
        if(code==='Ok' && waypoints?.length===2 && waypoints.every(w=>w.distance>=0&&w.distance<=50)
            && Number.isFinite(duration) && duration>0 && duration<=7200) return Math.ceil(duration/60);
    } catch { /* No ETA without a verified route. */ }
    return null;
}

async function update(req,res){
    const id=req.params.id;
    const {session,lat,lng,accuracy,timestamp}=req.body;
    if(!enabled()) return res.status(403).json({error:'Live tracking is disabled.'});
    if(req.body.stop===true){
        if(typeof session!=='string' || !session) return res.sendStatus(400);
        await stop(id,session);
        return res.json({sharing:false});
    }
    const {rows:[order]}=await db.query(`SELECT o.* FROM orders o JOIN run_calendar r ON r.id=o.run_id
        WHERE o.id=$1 AND o.fulfilment='delivery' AND o.status='shipped' AND o.payment_status='paid'
        AND r.departed_at IS NOT NULL AND NOT r.closed AND r.day=(now() AT TIME ZONE 'America/Curacao')::date`,[id]);
    if(!order) return res.status(409).json({error:'Only active stops on today’s route can share GPS.'});
    const now=Date.now();
    if(req.body.start===true) {
        const token=randomUUID();
        await redis.multi().del(key).hset(key,'order',id,'session',token,'until',now+900000)
            .expire(key,900).exec();
        return res.json({session:token});
    }
    if(!validPoint([lat,lng]) || !Number.isFinite(accuracy) || accuracy<0 || accuracy>150 ||
        !Number.isFinite(timestamp) || Math.abs(timestamp-now)>30000)
        return res.status(400).json({error:'Waiting for a recent, accurate GPS fix.'});
    if(typeof session!=='string' || await redis.hget(key,'session')!==session) return res.sendStatus(409);
    const dest=order.shipping_address;
    const metres=111195*Math.hypot(lat-dest.lat,(lng-dest.lng)*Math.cos(lat*Math.PI/180));
    const nearby=metres+accuracy<=200;
    const minutes=accuracy<=50 && !nearby ? await eta(lat,lng,dest) : null;
    const point={lat,lng,at:Math.min(timestamp,now),nearby,minutes};
    const saved=await redis.eval(`if redis.call('hget',KEYS[1],'order')~=ARGV[1] or
        redis.call('hget',KEYS[1],'session')~=ARGV[2] or
        tonumber(redis.call('hget',KEYS[1],'until'))<=tonumber(ARGV[3]) then return 0 end
        redis.call('hset',KEYS[1],'point',ARGV[4])
        return 1`,1,key,id,session,Date.now(),JSON.stringify(point));
    if(!saved) return res.sendStatus(409);
    if(nearby) await notify(order,'nearby');
    res.json({sharing:true,nearby,minutes});
}
module.exports={position,stop,update,enabled};
