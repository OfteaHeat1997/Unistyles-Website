// Read only the published catalog. Coolify may host the Directus catalog
// separately from the commerce database. Never send a customer token or cart ID.
const fields = 'id,ref,name,slug,price,image,gallery,variants,in_stock,stock_quantity,size,color,category_id.slug';
async function cartProducts(ids, connection) {
    if (!process.env.DIRECTUS_URL) {
        const { rows } = await connection.query(`
            SELECT p.id, p.ref, p.name, p.slug, p.price, p.image, p.gallery, p.variants, p.in_stock, p.size, p.color,
                   p.stock_quantity, c.slug AS category_slug
            FROM products p LEFT JOIN categories c ON c.id = p.category_id
            WHERE p.id = ANY($1)`, [ids]);
        return rows;
    }
    try {
        const selected = new Set(ids);
        const result = new Map();
        for (let offset = 0; offset < ids.length; offset += 25) {
            const batch = ids.slice(offset, offset + 25);
            const url = new URL('/items/products', process.env.DIRECTUS_URL);
            url.searchParams.set('fields', fields);
            url.searchParams.set('filter[id][_in]', batch.join(','));
            url.searchParams.set('limit', String(batch.length));
            const response = await fetch(url, {
                headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
                signal: AbortSignal.timeout(8000), redirect: 'error'
            });
            if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error();
            const { data } = await response.json();
            if (!Array.isArray(data)) throw new Error();
            for (const product of data) {
                if (!selected.has(product.id) || !batch.includes(product.id) || result.has(product.id) ||
                    typeof product.in_stock !== 'boolean' || !product.category_id?.slug ||
                    !Object.hasOwn(product, 'stock_quantity') || !Object.hasOwn(product, 'variants')) throw new Error();
                result.set(product.id, { ...product, category_slug: product.category_id.slug });
            }
        }
        return [...result.values()];
    } catch {
        throw Object.assign(new Error('We could not confirm product availability. Please refresh your cart.'), { statusCode: 503 });
    }
}
module.exports = { cartProducts };
