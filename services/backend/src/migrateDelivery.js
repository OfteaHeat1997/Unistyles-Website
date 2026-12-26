const {Client}=require('pg');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');

async function migrate(client,dir){
    await client.query('BEGIN');
    try {
        await client.query("SET LOCAL lock_timeout='10s'");
        await client.query("SELECT pg_advisory_xact_lock(hashtext('unistyles.delivery.v5'))");
        await client.query('CREATE TABLE IF NOT EXISTS shop_migrations (version text PRIMARY KEY, applied_at timestamptz DEFAULT now(), previous_policy jsonb)');
        if(!(await client.query("SELECT 1 FROM shop_migrations WHERE version='delivery-v5'")).rowCount){
            for(const file of ['002_delivery_zones','003_address_geocoding','004_delivery_policy','005_fulfilment']){
                if(file.startsWith('004')) await client.query(`INSERT INTO shop_migrations(version,previous_policy)
                    SELECT 'delivery-v5',jsonb_build_object('zones',(SELECT jsonb_agg(z) FROM delivery_zones z),
                        'threshold',(SELECT value FROM settings WHERE key='free_delivery_threshold'))`);
                await client.query(readFileSync(join(dir,file+'.sql'),'utf8'));
            }
        }
        await client.query('COMMIT');
    } catch(error) {
        await client.query('ROLLBACK');
        throw error;
    }
}
module.exports=migrate;
if(require.main===module){
    const client=new Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:10000});
    client.connect().then(()=>migrate(client,'/app/migrations'))
        .then(()=>console.log('Delivery schema ready'))
        .catch(error=>{console.error('Delivery migration failed',error.code,error.message);process.exitCode=1;})
        .finally(()=>client.end());
}
