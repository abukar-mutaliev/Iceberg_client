import 'react-native-get-random-values';
import { createProtectedRequest } from '@shared/api/api';
import { retryRequest } from '@shared/api/retryHelper';

const UPLOAD_ATTEMPTS = 5;

function unwrap(response) {
    if (response && response.status === 'success' && response.data !== undefined) {
        return response.data;
    }
    return response;
}

export function invoiceErrorMessage(error) {
    if (!error) return 'Не удалось выполнить запрос';
    if (typeof error === 'string') return error;
    return error.message || error.error || 'Не удалось выполнить запрос';
}

export function logInvoice(action, details) {
    if (details === undefined) {
        console.log(`[Накладная] ${action}`);
        return;
    }
    console.log(`[Накладная] ${action}`, details);
}

export function invoiceErrorDetails(error) {
    return {
        message: invoiceErrorMessage(error),
        code: error?.code || error?.errorCode || null,
        status: error?.status || error?.response?.status || null,
    };
}

function isUploadNetworkError(error) {
    const message = invoiceErrorMessage(error).toLowerCase();
    const code = error?.code || error?.errorCode || '';
    const status = Number(error?.response?.status || error?.status);
    if (Number.isInteger(status) && status > 0 && status < 500 && status !== 408 && status !== 429) {
        return false;
    }
    if (code === 'ERR_NETWORK' || code === 'ECONNABORTED' || code === 'ETIMEDOUT') return true;
    return message.includes('network')
        || message.includes('сетев')
        || message.includes('интернет')
        || message.includes('timeout')
        || message.includes('время загрузки');
}

function uuidV4() {
    const bytes = new Uint8Array(16);
    const cryptoApi = global.crypto;
    if (cryptoApi?.getRandomValues) {
        cryptoApi.getRandomValues(bytes);
    } else {
        for (let index = 0; index < bytes.length; index += 1) {
            bytes[index] = Math.floor(Math.random() * 256);
        }
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const invoiceApi = {
    async list(page = 1, config = {}) {
        return unwrap(await createProtectedRequest(
            'get',
            `/api/accounting/invoice-scans?page=${page}&limit=20`,
            null,
            config
        ));
    },

    async get(id) {
        return unwrap(await createProtectedRequest('get', `/api/accounting/invoice-scans/${id}`));
    },

    async upload(file, { onAttempt } = {}) {
        const started = Date.now();
        logInvoice('отправка файла', {
            name: file.name,
            type: file.type,
            size: file.size || null,
            scheme: String(file.uri || '').split(':')[0] || null,
            attempts: UPLOAD_ATTEMPTS,
        });
        onAttempt?.(1, UPLOAD_ATTEMPTS);
        try {
            const scan = await retryRequest(async () => {
                const form = new FormData();
                form.append('file', {
                    uri: file.uri,
                    name: file.name || 'invoice.jpg',
                    type: file.type || 'image/jpeg',
                });
                return unwrap(await createProtectedRequest('post', '/api/accounting/invoice-scans', form, {
                    headers: { 'Content-Type': 'multipart/form-data' },
                    timeout: 120000,
                }));
            }, {
                maxRetries: UPLOAD_ATTEMPTS - 1,
                waitForConnection: true,
                connectionTimeoutMs: 15000,
                baseDelayMs: 1500,
                maxDelayMs: 8000,
                shouldRetry: isUploadNetworkError,
                onRetry: (retryIndex) => {
                    const tryNumber = retryIndex + 1;
                    logInvoice('повтор загрузки', { try: tryNumber, of: UPLOAD_ATTEMPTS });
                    onAttempt?.(tryNumber, UPLOAD_ATTEMPTS);
                },
            });
            logInvoice('сервер принял файл', { scanId: scan?.id, ms: Date.now() - started });
            return scan;
        } catch (error) {
            logInvoice('сервер не ответил на загрузку', { ms: Date.now() - started, ...invoiceErrorDetails(error) });
            throw error;
        }
    },

    async update(id, payload) {
        return unwrap(await createProtectedRequest('patch', `/api/accounting/invoice-scans/${id}`, payload));
    },

    async addLine(id, payload) {
        return unwrap(await createProtectedRequest('post', `/api/accounting/invoice-scans/${id}/lines`, payload));
    },

    async updateLine(id, lineId, payload) {
        return unwrap(await createProtectedRequest(
            'patch',
            `/api/accounting/invoice-scans/${id}/lines/${lineId}`,
            payload
        ));
    },

    async confirmLine(id, lineId, quantity) {
        return unwrap(await createProtectedRequest(
            'post',
            `/api/accounting/invoice-scans/${id}/lines/${lineId}/confirm`,
            { quantity }
        ));
    },

    async createProduct(id, lineId, payload) {
        return unwrap(await createProtectedRequest(
            'post',
            `/api/accounting/invoice-scans/${id}/lines/${lineId}/product`,
            payload
        ));
    },

    async match(id) {
        return unwrap(await createProtectedRequest('post', `/api/accounting/invoice-scans/${id}/match`));
    },

    async cancel(id, reason) {
        return unwrap(await createProtectedRequest('post', `/api/accounting/invoice-scans/${id}/cancel`, { reason }));
    },

    async post(id, confirmLateEntry = false) {
        return unwrap(await createProtectedRequest(
            'post',
            `/api/accounting/invoice-scans/${id}/post`,
            { confirmLateEntry },
            { headers: { 'Idempotency-Key': uuidV4() } }
        ));
    },

    async remove(id, confirmLateEntry = false) {
        return unwrap(await createProtectedRequest(
            'post',
            `/api/accounting/invoice-scans/${id}/remove`,
            { confirmLateEntry },
            { headers: { 'Idempotency-Key': uuidV4() } }
        ));
    },

    async correct(id, payload) {
        return unwrap(await createProtectedRequest(
            'post',
            `/api/accounting/invoice-scans/${id}/correct`,
            payload,
            { headers: { 'Idempotency-Key': uuidV4() } }
        ));
    },
};

export const INVOICE_STATUS_LABELS = {
    UPLOADED: 'Загружена',
    PROCESSING: 'Распознаётся',
    RECOGNIZED: 'Распознана',
    FAILED: 'Нужна проверка',
};
