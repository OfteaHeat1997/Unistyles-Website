const db=require('../utils/db');
const {asyncHandler}=require('../middleware/errorHandler');
const access=(...allowed)=>asyncHandler(async(req,res,next)=>{
    const {rows:[user]}=await db.query('SELECT is_admin,logistics_role FROM users WHERE id=$1',[req.user.id]);
    res.set('Cache-Control','private, no-store');
    if(user?.is_admin) return next();
    const role=user?.logistics_role;
    if(!role||!allowed.includes(role)) return res.sendStatus(403);
    req.staff=role;
    if(req.params.id){
        const {rows:[order]}=await db.query(`SELECT o.status,o.packing_stage,r.driver_id FROM orders o
          LEFT JOIN delivery_runs r ON r.id=o.run_id WHERE o.id=$1`,[req.params.id]);
        if(role==='driver' && order?.driver_id!==req.user.id) return res.sendStatus(403);
        if(role==='pack' && !['confirmed','processing'].includes(order?.status)) return res.sendStatus(403);
        if(req.route.path==='/orders/:id'){
            const fields=role==='pack'?['status','stage']:['status','code','recipient','failed'];
            if(Object.keys(req.body).some(k=>!fields.includes(k))) return res.sendStatus(403);
            if(role==='pack' && (req.body.status!=='processing' || (req.body.stage && req.body.stage!=='prepared'))) return res.sendStatus(403);
            if(role==='driver' && !['shipped','delivered'].includes(req.body.status) && !req.body.failed) return res.sendStatus(403);
        }
    }
    next();
});
function project(order,role){
    if(!role) return order;
    const fields=['id','order_number','status','packing_stage','fulfilment','delivery_date','delivery_time_slot','run_id','closed'];
    fields.push(...(role==='pack'?['items']:['delivery_lat','delivery_lng','appointment','shipping_address','payment_status','notes','needs_code','dispatch_decision']));
    return Object.fromEntries(fields.map(k=>[k,order[k]]));
}
function register(router,auth,admin){
    router.put('/orders/:id/items/:item',auth,access('pack'),asyncHandler(async(req,res)=>{
        if(!['checked','missing','reset'].includes(req.body.action)) return res.sendStatus(400);
        const result=await db.query(`WITH eligible AS (SELECT id FROM orders WHERE id=$1 AND status='processing'
          AND packing_stage IS NULL FOR UPDATE)
          UPDATE order_items SET verified=$3,missing=$4 WHERE id=$2 AND order_id IN(SELECT id FROM eligible)`,
          [req.params.id,req.params.item,req.body.action==='checked',req.body.action==='missing']);
        res.sendStatus(result.rowCount?200:409);
    }));
    router.get('/team',auth,admin,asyncHandler(async(req,res)=>{
        const {rows}=await db.query('SELECT id,email,logistics_role FROM users WHERE logistics_role IS NOT NULL AND NOT is_admin');
        res.json(rows);
    }));
    router.put('/team',auth,admin,asyncHandler(async(req,res)=>{
        const {email,role}=req.body;
        if(!['pack','driver',null].includes(role)) return res.sendStatus(400);
        const result=await db.query('UPDATE users SET logistics_role=$1 WHERE email=lower($2) AND NOT is_admin AND is_verified',[role,email]);
        res.sendStatus(result.rowCount?200:404);
    }));
    router.put('/routes/:id/driver',auth,admin,asyncHandler(async(req,res)=>{
        const result=await db.query(`UPDATE delivery_runs SET driver_id=$2 WHERE id=$1 AND area<>'pickup' AND departed_at IS NULL
            AND ($2::uuid IS NULL OR EXISTS (SELECT FROM users WHERE id=$2 AND logistics_role='driver'))`,[req.params.id,req.body.driver]);
        res.sendStatus(result.rowCount?200:409);
    }));
    router.put('/routes/:id/finish',auth,admin,asyncHandler(async(req,res)=>{
        const result=await db.query(`UPDATE delivery_runs SET finished_at=now(),closed=true WHERE id=$1
            AND departed_at IS NOT NULL AND finished_at IS NULL AND NOT EXISTS
            (SELECT FROM orders WHERE run_id=$1 AND status NOT IN ('cancelled','delivered'))`,[req.params.id]);
        res.sendStatus(result.rowCount?200:409);
    }));
}
module.exports={access,project,register};
