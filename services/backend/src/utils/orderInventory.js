const { publicBraVariants } = require('./braCatalog');

const clean = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
const sizeKey = value => clean(value).toUpperCase().replace(/ /g, '');
const colorKey = value => clean(value).toUpperCase();
const reject = (message, statusCode = 409) => { throw Object.assign(new Error(message), { statusCode }); };

function cents(value) {
    if (!['number', 'string'].includes(typeof value) || !/^\d+(?:\.\d{1,2})?$/.test(String(value).trim())) {
        reject('Invalid amount. Please contact the store.');
    }
    const result = Math.round(Number(value) * 100);
    if (!Number.isSafeInteger(result) || result > 9999999999) reject('Amount outside the supported range.');
    return result;
}

function checkQuantity(quantity) {
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 2147483647) {
        reject('Please select a positive whole number of units.', 400);
    }
}

function variantIndexFor(product, item) {
    if (product.variants != null && !Array.isArray(product.variants)) reject('Product variants need review.');
    if (!product.variants?.length) {
        if (product.category_slug === 'bras') reject('Please reselect an available bra size and color.');
        return -1;
    }
    const matches = [];
    product.variants.forEach((v, index) => {
        if (v && sizeKey(v.size) === sizeKey(item.size) && colorKey(v.color) === colorKey(item.color)) matches.push(index);
    });
    if (matches.length !== 1) reject('Please reselect an available size and color for ' + product.name + '.');
    const variant = product.variants[matches[0]];
    if ((product.category_slug && !clean(variant.sku)) || (product.category_slug === 'bras' && !publicBraVariants({ variants: [variant] }).length)) {
        reject('This variant is unavailable. Please contact the store.');
    }
    return matches[0];
}

// Pure lookup for carts and checkout. The SKU and unit price always come from Directus.
function resolveOrderLine(product, item) {
    checkQuantity(item.quantity);
    if (!product || !product.in_stock) reject('A product is no longer available. Please review your cart.');
    if (product.stock_quantity != null && (!Number.isSafeInteger(Number(product.stock_quantity)) ||
        Number(product.stock_quantity) < item.quantity)) reject('Not enough stock for ' + product.name + '.');
    const variantIndex = variantIndexFor(product, item);
    if (variantIndex < 0 && ['panties', 'shapewear'].includes(product.category_slug)) {
        const options = value => String(value || '').split(/[,;|]/).map(s => s.trim()).filter(Boolean);
        const sizes = options(product.size);
        const colors = options(product.color);
        if (!sizes.some(size => sizeKey(size) === sizeKey(item.size)) ||
            (colors.length ? !colors.some(color => colorKey(color) === colorKey(item.color)) : clean(item.color))) {
            reject('Check the available size and color with the store before ordering.');
        }
    }
    const variant = product.variants?.[variantIndex];
    if (variant && (variant.inStock !== true || !['number', 'string'].includes(typeof variant.stockQuantity) ||
        !Number.isSafeInteger(Number(variant.stockQuantity)) ||
        Number(variant.stockQuantity) < item.quantity)) {
        reject('Not enough stock for ' + [product.name, variant.size, variant.color].join(' ') + '.');
    }
    const size = variant ? sizeKey(variant.size) : clean(item.size);
    const color = clean(variant ? variant.color : item.color);
    const productSku = clean(variant?.sku || product.ref);
    if (size.length > 20 || color.length > 50 || productSku.length > 50) reject('Please review the product options.');
    const price = cents(variant?.price ?? product.price);
    if (!price) reject('Please confirm the price with the store.');
    return {
        productId: product.id, productName: product.name, productSku, size: size || null, color: color || null,
        price: price / 100, quantity: item.quantity,
        variantId: null, variantIndex, imageUrl: product.legacy_image || null
    };
}

function orderImageId(product, color) {
    if (!color || product.category_slug !== 'bras') return product.image;
    const gallery = Array.isArray(product.gallery) ? product.gallery : [];
    const exact = gallery.find(g => g?.view === 'front' && colorKey(g.color) === colorKey(color));
    if (exact) return exact.id;
    const cover = gallery.find(g => g?.color && g.id === product.image) || gallery.find(g => g?.color && g.view !== 'front');
    const singleColor = product.variants?.every(v => colorKey(v?.color) === colorKey(color));
    return (cover ? colorKey(cover.color) === colorKey(color) : singleColor) ? product.image : null;
}

async function lockProducts(client, ids) {
    // Older stores may not have optional Directus fields or a separate categories collection yet.
    const { rows } = await client.query(`
        SELECT p.id, p.ref, p.name, p.price, p.in_stock, p.stock_quantity, p.image, p.legacy_image,
               to_jsonb(p)->'variants' AS variants, to_jsonb(p)->'gallery' AS gallery,
               to_jsonb(p)->>'size' AS size, to_jsonb(p)->>'color' AS color,
               to_jsonb(p)->>'brand' AS brand, to_jsonb(p)->>'cost_price' AS cost_price,
               to_jsonb(p)->>'category_id' AS category_id
        FROM products p WHERE p.id = ANY($1) ORDER BY p.id FOR UPDATE OF p`, [ids]);
    const categoryIds = [...new Set(rows.map(p => p.category_id).filter(Boolean))];
    if (categoryIds.length) {
        const categories = await client.query('SELECT id, slug FROM categories WHERE id = ANY($1)', [categoryIds]);
        const slugs = new Map(categories.rows.map(row => [String(row.id), row.slug]));
        for (const product of rows) product.category_slug = slugs.get(String(product.category_id));
    }
    return new Map(rows.map(p => [p.id, p]));
}

// Only mutate rows returned by lockProducts within the transaction. Repeated lines
// see the already reduced stock. Never overwrite unrelated JSON attributes.
function reserveLine(product, item) {
    const line = resolveOrderLine(product, item);
    const variant = product.variants?.[line.variantIndex];
    if (variant) {
        variant.stockQuantity = Number(variant.stockQuantity) - line.quantity;
        variant.inStock = variant.stockQuantity > 0;
    }
    if (product.stock_quantity != null) product.stock_quantity = Number(product.stock_quantity) - line.quantity;
    product.in_stock = product.stock_quantity !== 0 &&
        (!variant || product.variants.some(v => v?.inStock === true && Number(v.stockQuantity) > 0));
    return line;
}

function restoreLine(product, item) {
    if (!product) reject('The original product is no longer available. Please contact the store.');
    checkQuantity(item.quantity);
    // Older orders did not reserve a JSON variant. Never credit a size retroactively.
    const index = item.reserved_variant === false ? -1 : variantIndexFor(product, item);
    if (item.reserved_variant && index < 0) reject('The original SKU is missing. Please contact the store.');
    const variant = product.variants?.[index];
    if (variant) {
        if ((item.product_sku !== (variant.sku || product.ref)) ||
            variant.stockQuantity == null || !Number.isSafeInteger(Number(variant.stockQuantity)) || Number(variant.stockQuantity) < 0) {
            reject('The original SKU needs review before cancellation.');
        }
        variant.stockQuantity = Number(variant.stockQuantity) + item.quantity;
        variant.inStock = true;
    }
    if (product.stock_quantity != null) product.stock_quantity = Number(product.stock_quantity) + item.quantity;
    product.in_stock = true;
}

async function saveProducts(client, products) {
    for (const product of products.values()) {
        if (!product.variants?.length) {
            await client.query('UPDATE products SET stock_quantity = $1, in_stock = $2 WHERE id = $3',
                [product.stock_quantity, product.in_stock, product.id]);
            continue;
        }
        await client.query(`UPDATE products SET stock_quantity = $1, in_stock = $2,
            variants = $3 WHERE id = $4`, [
            product.stock_quantity, product.in_stock, product.variants == null ? null : JSON.stringify(product.variants), product.id
        ]);
    }
}

module.exports = { cents, orderImageId, resolveOrderLine, lockProducts, reserveLine, restoreLine, saveProducts };
