const WORD_ENDINGS = [
    'иями', 'ями', 'ами',
    'ого', 'ему', 'ому', 'ыми', 'ими',
    'ах', 'ях', 'ов', 'ев', 'ам', 'ям', 'ом', 'ем',
    'ой', 'ый', 'ий', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ую', 'юю',
    'ы', 'и', 'а', 'я', 'у', 'ю', 'е', 'о',
];

function normalize(text) {
    return String(text || '')
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[^0-9a-zа-я\s]+/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function tokenize(value) {
    if (!value) return [];
    return value.split(' ').filter((word) => word.length >= 3);
}

function stemToken(word) {
    if (!word || word.length <= 4) return word;
    const ending = WORD_ENDINGS.find((item) => word.length - item.length >= 4 && word.endsWith(item));
    return ending ? word.slice(0, word.length - ending.length) : word;
}

function nameStems(value) {
    return tokenize(normalize(value)).map(stemToken);
}

function exactProductId(rawName, products) {
    const key = normalize(rawName);
    if (!key) return null;
    const hits = products.filter((product) => {
        if (normalize(product.name) === key) return true;
        if (product.sku && normalize(product.sku) === key) return true;
        if (product.barcode && String(product.barcode).trim() === String(rawName).trim()) return true;
        return false;
    });
    return hits.length === 1 ? hits[0].id : null;
}

export function matchProductId(rawName, products) {
    const list = Array.isArray(products) ? products : [];
    const exact = exactProductId(rawName, list);
    if (exact) return exact;
    const queryStems = nameStems(rawName);
    if (queryStems.length < 2) return null;
    const hits = list.filter((product) => {
        const productStems = nameStems(product.name);
        return queryStems.every((stem) => productStems.includes(stem));
    });
    return hits.length === 1 ? hits[0].id : null;
}

export function suggestProducts(rawName, products, limit = 5) {
    const list = Array.isArray(products) ? products : [];
    const query = normalize(rawName || '');
    const queryStems = nameStems(rawName);
    if (!query) return [];
    const scored = [];
    for (const product of list) {
        const name = normalize(product.name || '');
        const productStems = nameStems(product.name);
        let score = 0;
        if (name && name === query) score = 100;
        else if (queryStems.length && productStems.length) {
            const hits = queryStems.filter((stem) => productStems.includes(stem)).length;
            const nameCovered = productStems.every((stem) => queryStems.includes(stem));
            const queryCovered = queryStems.every((stem) => productStems.includes(stem));
            if (nameCovered) score = 70 + Math.round(20 * productStems.length / queryStems.length);
            else if (queryCovered) score = 70 + Math.round(20 * queryStems.length / productStems.length);
            else if (hits) score = Math.round(80 * hits / queryStems.length);
        }
        if (score >= 50) {
            scored.push({ productId: product.id, name: product.name, score });
        }
    }
    scored.sort((left, right) => right.score - left.score || left.productId - right.productId);
    return scored.slice(0, limit);
}
