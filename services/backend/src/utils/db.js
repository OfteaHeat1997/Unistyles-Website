// ===========================================
// DATABASE CONNECTION - PostgreSQL
// With retry logic for Docker startup ordering
// ===========================================

const { Pool } = require('pg');

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false
});

pool.on('connect', () => {
    console.log('Connected to PostgreSQL database');
});

pool.on('error', (err) => {
    console.error('Unexpected error on idle PostgreSQL client', err);
});

/**
 * Retry database connection with exponential backoff.
 * Useful when PostgreSQL starts slower than the backend in Docker.
 */
async function connectWithRetry(maxRetries = 5) {
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            const client = await pool.connect();
            await client.query('SELECT 1');
            client.release();
            console.log(`PostgreSQL connected (attempt ${attempt})`);
            return;
        } catch (err) {
            const delay = Math.min(1000 * Math.pow(2, attempt - 1), 10000);
            console.warn(`DB connection attempt ${attempt}/${maxRetries} failed: ${err.message}. Retrying in ${delay}ms...`);
            if (attempt === maxRetries) {
                console.error('FATAL: Could not connect to PostgreSQL after max retries');
                process.exit(1);
            }
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }
}

// Initiate connection on module load
connectWithRetry().catch(() => process.exit(1));

const actor=new (require('node:async_hooks').AsyncLocalStorage)();
async function query(text,params) {
    const id=actor.getStore();
    if(!id || !/^\s*(WITH|UPDATE|INSERT|DELETE)/i.test(text)) return pool.query(text,params);
    const client=await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('app.actor',$1,true)",[id]);
        const result=await client.query(text,params);
        await client.query('COMMIT');
        return result;
    } catch(e) { await client.query('ROLLBACK'); throw e; }
    finally {client.release();}
}
module.exports = {
    actor,query,
    getClient: () => pool.connect(),
    pool
};
