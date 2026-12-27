const LEGAL_FORMS = [
    'индивидуальный предприниматель',
    'общество с ограниченной ответственностью',
    'ооо',
    'оао',
    'зао',
    'пао',
    'ао',
    'ип',
];

export function supplierInnDigits(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.length === 10 || digits.length === 12) return digits;
    return null;
}

function foldSupplierName(value) {
    let text = String(value || '').toLowerCase().replace(/ё/g, 'е');
    text = text.replace(/[«»"'`]/g, ' ');
    LEGAL_FORMS.forEach((form) => {
        text = text.replace(new RegExp(`(^|\\s)${form}(?=\\s|$)`, 'g'), ' ');
    });
    return text.replace(/[^a-zа-я0-9]+/gi, ' ').replace(/\s+/g, ' ').trim();
}

function namesMatch(invoiceName, companyName) {
    const left = foldSupplierName(invoiceName);
    const right = foldSupplierName(companyName);
    if (!left || !right) return false;
    if (left === right) return true;
    const tokens = (name) => name.split(' ').filter((token) => token.length >= 3);
    const leftTokens = tokens(left);
    const rightTokens = tokens(right);
    const shorter = leftTokens.length <= rightTokens.length ? leftTokens : rightTokens;
    const longer = leftTokens.length <= rightTokens.length ? rightTokens : leftTokens;
    if (shorter.length < 2) return false;
    return shorter.every((token) => longer.includes(token));
}

export function supplierHint(note) {
    const text = String(note || '');
    const inn = text.match(/ИНН\s*([0-9\s]{10,16})/);
    const name = text.match(/Поставщик:\s*([^,\n]+)/);
    return {
        inn: supplierInnDigits(inn?.[1]),
        name: name ? name[1].trim() : '',
    };
}

export function pickSupplier(hint, suppliers) {
    if (!hint?.inn && !hint?.name) return null;
    const rows = Array.isArray(suppliers) ? suppliers : [];
    if (hint.inn) {
        const byInn = rows.filter((row) => supplierInnDigits(row.inn) === hint.inn);
        if (byInn.length === 1) return byInn[0];
    }
    if (hint.name) {
        const byName = rows.filter((row) => namesMatch(hint.name, row.name));
        if (byName.length === 1) return byName[0];
    }
    return null;
}
