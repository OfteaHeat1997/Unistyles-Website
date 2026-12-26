// Directus stores a model's SKUs together in products.variants.
// Keep this normalization consistent with the storefront's braFilters and braListing.
const sizePattern = /^(?:(?:2[89]|[34]\d|50)(?:AA|[A-K]|DD|DDD|FF|GG|HH|JJ)|XXS|XS|S|M|L|XL|XXL|XXXL|[2-5]XL)$/;
const text = value => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
const number = value => typeof value === 'number' ? value : Number(text(value) || NaN);
const sizeKey = value => text(value).toUpperCase().replace(/ /g, '');
const referenceKey = value => text(value).toUpperCase().replace(/^REF(?:ERENCE)?/, '').replace(/[ .#-]+/g, '');

// Never forward the whole JSON object. Stock flags must agree with the count and model.
function publicBraVariants(product) {
    if (!Array.isArray(product.variants)) return [];
    return product.variants.flatMap(row => {
        const size = sizeKey(row?.size);
        if (!sizePattern.test(size)) return [];
        const quantity = number(row.stockQuantity);
        const stockQuantity = Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 0;
        const price = number(row.price);
        return [{
            sku: text(row.sku),
            size,
            color: text(row.color),
            price: Number.isFinite(price) ? price : null,
            stockQuantity,
            inStock: product.in_stock !== false && row.inStock === true && stockQuantity > 0
        }];
    });
}

function braFilter({ reference, group, size, color }) {
    const ref = referenceKey(reference);
    const cup = text(group).toUpperCase();
    const wantedSize = sizeKey(size);
    const wantedColor = text(color).toLowerCase();
    if (!ref && !cup && !wantedSize && !wantedColor) return null;
    return product => {
        if (ref && !referenceKey(product.ref).includes(ref)) return false;
        // A reference alone also finds a sold-out model, as on the storefront.
        if (!cup && !wantedSize && !wantedColor) return true;
        return publicBraVariants(product).some(variant =>
            variant.inStock &&
            (!wantedSize || variant.size === wantedSize) &&
            (!wantedColor || variant.color.toLowerCase() === wantedColor) &&
            (!cup || (variant.size.match(/^\d{2}([A-Z]+)$/)?.[1] || 'LETTERS') === cup)
        );
    };
}

module.exports = { braFilter, publicBraVariants };
