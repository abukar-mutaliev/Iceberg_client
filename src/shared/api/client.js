import axios from 'axios';
import {
    bindClient,
    onApiRequest,
    onApiResponse,
    onApiResponseError,
} from './authSession';

export const getBaseUrl = () => {
    const productionUrl = 'http://85.192.33.223:5000';
    return productionUrl;
};

export const getApiUrl = (endpoint) => {
    const baseUrl = getBaseUrl();
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    return `${baseUrl}${cleanEndpoint}`;
};

export const api = axios.create({
    baseURL: getBaseUrl(),
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
    },
    withCredentials: true,
    timeout: 60000,
});

bindClient(api, getBaseUrl);

api.interceptors.request.use(onApiRequest);
api.interceptors.response.use(onApiResponse, onApiResponseError);

const shouldSilenceErrorLog = (error, url) => {
    if (error?.config?.silentError) {
        return true;
    }
    const isNotFound =
        error?.response?.status === 404 ||
        error?.status === 404 ||
        error?.response?.data?.status === 404;
    const isMyFeedback = typeof url === 'string' && url.includes('/api/app-feedback/my');
    return isNotFound && isMyFeedback;
};

export const createProtectedRequest = async (method, url, data = null, config = {}) => {
    const contentType = String(config.headers?.['Content-Type'] || '');
    const isFileUpload = contentType.includes('multipart/form-data');
    const isBinaryUpload = contentType.includes('application/octet-stream');

    const isBlobResponse = config.responseType === 'blob';
    let finalUrl = url;

    try {
        if (isFileUpload || isBinaryUpload) {
            config.transformRequest = [(data) => data];
            config.timeout = config.timeout || 300000;
        }
        if (isFileUpload) {
            const timestamp = Date.now();
            if (!finalUrl.includes('?')) {
                finalUrl = `${finalUrl}?_t=${timestamp}`;
            } else {
                finalUrl = `${finalUrl}&_t=${timestamp}`;
            }
        }

        const requestConfig = {
            method,
            url: finalUrl,
            ...config
        };

        const normalizedMethod = String(method || 'get').toLowerCase();
        const canHaveBody = normalizedMethod !== 'get' && normalizedMethod !== 'head';

        // iOS отклоняет GET/HEAD с телом (Axios Network Error)
        if (canHaveBody && data !== null && data !== undefined) {
            requestConfig.data = data;
        } else if (!canHaveBody) {
            delete requestConfig.data;
        }

        const response = await api(requestConfig);

        if (isBlobResponse) {
            if (!(response.data instanceof Blob)) {
                if (typeof response.data === 'string' || response.data instanceof ArrayBuffer) {
                    const blob = new Blob([response.data], { type: 'application/pdf' });
                    return blob;
                }

                throw new Error('Server returned non-blob data for blob request');
            }

            return response.data;
        }

        return response.data;

    } catch (error) {
        if (!shouldSilenceErrorLog(error, finalUrl)) {
            console.error(`Error in ${method.toUpperCase()} ${finalUrl}:`, error.message || 'Unknown error');
        }

        if (isFileUpload && error.code === 'ERR_NETWORK') {
            throw {
                message: 'Проблема с сетевым подключением при загрузке файла. Пожалуйста, проверьте подключение к интернету и попробуйте снова.'
            };
        }

        throw error.response?.data || error;
    }
};

export const createPublicRequest = async (method, url, data = null, config = {}) => {
    try {
        const requestConfig = {
            method,
            url,
            ...config,
            isPublicRequest: true
        };

        const normalizedMethod = String(method || 'get').toLowerCase();
        const canHaveBody = normalizedMethod !== 'get' && normalizedMethod !== 'head';

        if (canHaveBody && data !== null && data !== undefined) {
            requestConfig.data = data;
        } else if (!canHaveBody) {
            delete requestConfig.data;
        }

        const response = await api(requestConfig);
        return response.data;

    } catch (error) {
        if (!shouldSilenceErrorLog(error, url)) {
            console.error(`Error in ${method.toUpperCase()} ${url}:`, error.message || 'Unknown error');
        }
        throw error.response?.data || error;
    }
};

export const apiFetch = async (endpoint, options = {}) => {
    const url = getApiUrl(endpoint);

    const defaultOptions = {
        headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json',
            ...options.headers,
        },
        ...options,
    };

    return fetch(url, defaultOptions);
};

export const testNetworkConnection = async () => {
    try {
        const baseUrl = getBaseUrl();

        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(new Error('Request timeout'));
            }, 10000);

            const testUrl = getApiUrl('/api/health');

            fetch(testUrl, {
                method: 'GET',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                },
            })
                .then(response => {
                    clearTimeout(timeout);

                    if (response.status >= 200 && response.status < 500) {
                        resolve(true);
                    } else {
                        reject(new Error(`Server error: ${response.status}`));
                    }
                })
                .catch(error => {
                    clearTimeout(timeout);

                    reject(new Error(`Network request failed: ${error.message}`));
                });
        });

    } catch (error) {
        throw error;
    }
};
