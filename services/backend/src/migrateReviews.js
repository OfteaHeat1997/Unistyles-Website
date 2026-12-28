// Explicit, one-off repair for an EMPTY legacy reviews table. Never run on startup.
const { Client } = require('pg');

async function inspect(client) {
    const { rows: [info] } = await client.query(`
        SELECT a.atttypid = 'uuid'::regtype AS legacy, a.atttypid = 'integer'::regtype AS current_key,
               a.atthasdef AS has_default, a.attgenerated <> '' AS generated,
               c.relrowsecurity AS row_security,
               EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('products')
                       AND attname='id' AND NOT attisdropped AND atttypid='integer'::regtype) AS catalog,
               EXISTS (SELECT 1 FROM pg_constraint k WHERE k.contype='f' AND (
                       (k.conrelid=a.attrelid AND a.attnum=ANY(k.conkey)) OR
                       (k.confrelid=a.attrelid AND a.attnum=ANY(k.confkey)))) AS linked,
               to_regclass('directus_relations') IS NOT NULL AS cms_relations,
               to_regclass('directus_fields') IS NOT NULL AS cms_fields
        FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid
        WHERE a.attrelid=to_regclass('reviews') AND a.attname='product_id'
          AND NOT a.attisdropped AND c.relkind='r' AND c.relnamespace=to_regnamespace(current_schema())`);
    if (!info?.catalog || info.row_security || info.generated || info.has_default) return 'incompatible';
    if (info.current_key) return 'already-integer';
    if (!info.legacy || info.linked) return 'incompatible';
    if (info.cms_relations && (await client.query(`
        SELECT 1 FROM directus_relations WHERE (many_collection='reviews' AND many_field='product_id')
        OR (one_collection='reviews' AND one_field='product_id') LIMIT 1`)).rowCount)
        return 'cms-relation';
    if (info.cms_fields && (await client.query(`
        SELECT 1 FROM directus_fields WHERE collection='reviews' AND field='product_id'
        AND (coalesce(special::text,'') <> '' OR coalesce(interface,'') NOT IN ('','input')) LIMIT 1`)).rowCount)
        return 'cms-field';
    if ((await client.query('SELECT 1 FROM reviews LIMIT 1')).rowCount) return 'not-empty';
    return 'empty-uuid';
}

async function migrateReviews(client, { apply = false } = {}) {
    await client.query(apply ? 'BEGIN' : 'BEGIN READ ONLY');
    try {
        await client.query("SET LOCAL lock_timeout='2s'");
        await client.query("SET LOCAL statement_timeout='10s'");
        if (apply) {
            const { rows: [lock] } = await client.query(`
                SELECT pg_try_advisory_xact_lock(hashtext('unistyles.delivery.v5')) AND
                       pg_try_advisory_xact_lock(hashtext('unistyles.reviews.v1')) AND NOT EXISTS (
                          SELECT FROM pg_locks WHERE database=(SELECT oid FROM pg_database WHERE datname=current_database())
                            AND pid<>pg_backend_pid() AND mode='AccessExclusiveLock'
                       ) AS clear`);
            if (!lock.clear) throw new Error('schema-busy');
            // Stop if another session is editing Directus metadata. Reads remain available.
            const {rows:[cms]} = await client.query(`SELECT to_regclass('directus_relations') IS NOT NULL AS relations,
                to_regclass('directus_fields') IS NOT NULL AS fields`);
            if (cms.relations) await client.query('LOCK TABLE directus_relations IN SHARE MODE NOWAIT');
            if (cms.fields) await client.query('LOCK TABLE directus_fields IN SHARE MODE NOWAIT');
            // Hold the lock from the emptiness check until COMMIT. No concurrent insert can be lost.
            await client.query('LOCK TABLE reviews IN ACCESS EXCLUSIVE MODE NOWAIT');
        }
        const state = await inspect(client);
        if (!apply || state !== 'empty-uuid') {
            await client.query('ROLLBACK');
            return state;
        }
        // A UUID cannot silently become an unrelated catalog id, even if a row were present.
        await client.query('ALTER TABLE reviews ALTER COLUMN product_id TYPE integer USING product_id::text::integer');
        await client.query('CREATE UNIQUE INDEX idx_reviews_one_per_user ON reviews(product_id,user_id) WHERE user_id IS NOT NULL');
        if (await inspect(client) !== 'already-integer') throw new Error('verification-failed');
        await client.query('COMMIT');
        return 'converted-empty-table';
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
}

module.exports = migrateReviews;

if (require.main === module) {
    const run = async () => {
        const mode = process.argv[2];
        if (!['--check', '--apply-empty'].includes(mode) || !process.env.DATABASE_URL) throw new Error();
        const db = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
        try {
            await db.connect();
            await db.query('SET search_path = public');
            const { rows: [target] } = await db.query("SELECT current_database()='unistyles_db' AND current_schema()='public' AS expected");
            if (!target.expected) throw new Error();
            const result = await migrateReviews(db, { apply: mode === '--apply-empty' });
            console.log('Review schema status:', result);
            if (!['already-integer', 'converted-empty-table'].includes(result)) process.exitCode = 1;
        } finally { await db.end(); }
    };
    run().catch(error => {
        console.error('Review schema change stopped.', /^[0-9A-Z]{5}$/.test(error.code) ? error.code : 'Check target and concurrent schema work.');
        process.exitCode = 1;
    });
}
