import { getBaseUrl, authService } from '@shared/api/api';
import { appendLocalFile, describeLocalImage, ensureJpegUploadFile } from '@shared/api/formDataFile';
import NetInfo from '@react-native-community/netinfo';

const STORAGE_KEYS = {
    TOKENS: 'tokens'
};

/**
 * Возвращает актуальный токен доступа, при необходимости обновляя его
 * @returns {Promise<string>} - Токен доступа
 */
const getValidToken = async () => {
    try {
        const tokens = await authService.getStoredTokens();
        if (!tokens?.accessToken) {
            throw new Error('Токен авторизации не найден');
        }

        const decoded = authService.decodeToken(tokens.accessToken);
        const currentTime = Math.floor(Date.now() / 1000);

        if (!decoded || !decoded.exp || decoded.exp < currentTime + 30) {
            console.log('Обновление токена, текущий истекает/истек');
            return await authService.handleRefreshToken();
        }

        return tokens.accessToken;
    } catch (error) {
        console.error('Ошибка получения/обновления токена:', error);
        throw error;
    }
};

/**
 * Нормализация значения категории для отправки на сервер
 */
const normalizeCategory = (categoryValue) => {
    if (categoryValue === null || categoryValue === undefined) return null;

    if (typeof categoryValue === 'number') {
        return categoryValue;
    }

    if (typeof categoryValue === 'string') {
        const parsed = parseInt(categoryValue, 10);
        return !isNaN(parsed) ? parsed : categoryValue;
    }

    if (typeof categoryValue === 'object' && 'id' in categoryValue) {
        return normalizeCategory(categoryValue.id);
    }

    if (Array.isArray(categoryValue) && categoryValue.length > 0) {
        return normalizeCategory(categoryValue[0]);
    }

    return String(categoryValue);
};

/**
 * Улучшенная функция для выполнения fetch запросов с повторными попытками
 */
const fetchWithRetry = async (url, options, maxRetries = 3) => {
    let attempts = 0;
    let lastError = null;

    while (attempts < maxRetries) {
        try {
            console.log(`Попытка ${attempts + 1}/${maxRetries} для ${options.method} ${url}`);

            // Проверяем состояние сети перед каждой попыткой
            const netInfo = await NetInfo.fetch();
            if (!netInfo.isConnected || !netInfo.isInternetReachable) {
                throw new Error('Отсутствует подключение к интернету');
            }

            const response = await fetch(url, {
                ...options,
                timeout: options.timeout || 60000
            });

            if (!response.ok) {
                const errorText = await response.text();
                let errorData;
                try {
                    errorData = JSON.parse(errorText);
                } catch (e) {
                    errorData = { message: `HTTP ${response.status}: ${response.statusText}` };
                }
                throw new Error(errorData.message || `Ошибка сервера: ${response.status}`);
            }

            return response;
        } catch (error) {
            lastError = error;
            attempts++;

            console.warn(`Ошибка запроса (попытка ${attempts}/${maxRetries}):`, error.message);

            if (attempts >= maxRetries) break;

            // Экспоненциальная задержка
            const delay = Math.min(2000 * Math.pow(2, attempts - 1), 10000);
            await new Promise(resolve => setTimeout(resolve, delay));
        }
    }

    throw lastError;
};

const preuploadProductImage = async (file, accessToken, baseUrl) => {
    const formData = new FormData();
    appendLocalFile(formData, 'image', file);

    const response = await fetchWithRetry(`${baseUrl}/api/products/preupload-image`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Accept': 'application/json',
        },
        body: formData,
        timeout: 60000,
    }, 3);

    const responseText = await response.text();
    let result;
    try {
        result = JSON.parse(responseText);
    } catch (error) {
        throw new Error('Сервер не подтвердил загрузку изображения');
    }

    const imagePath = result?.data?.imagePath;
    if (!imagePath) {
        throw new Error(result?.message || 'Сервер не вернул адрес изображения');
    }
    return imagePath;
};

/**
 * Обновляет продукт с изображениями с улучшенной обработкой ошибок
 */
export const updateProductWithImages = async (params) => {
    try {
        if (!params || !params.productId || !params.formData) {
            return {
                status: 'error',
                message: 'Не предоставлены необходимые данные для обновления продукта'
            };
        }

        const { productId, formData, images, removeImages = [] } = params;

        console.log('updateProductWithImages: Начало обновления продукта', {
            productId,
            hasFormData: !!formData,
            imagesCount: images?.length || 0,
            removeImagesCount: removeImages.length
        });

        // Проверяем состояние сети
        const netInfoState = await NetInfo.fetch();
        console.log('Состояние сети перед отправкой:', {
            isConnected: netInfoState.isConnected,
            type: netInfoState.type,
            isInternetReachable: netInfoState.isInternetReachable
        });

        if (!netInfoState.isConnected || !netInfoState.isInternetReachable) {
            return {
                status: 'error',
                message: 'Отсутствует подключение к интернету. Пожалуйста, проверьте ваше соединение и попробуйте снова.',
                networkError: true
            };
        }

        // Получаем актуальный токен доступа
        let accessToken;
        try {
            accessToken = await getValidToken();
        } catch (tokenError) {
            console.error('Ошибка получения токена:', tokenError);
            return {
                status: 'error',
                message: 'Ошибка авторизации. Пожалуйста, войдите снова.'
            };
        }

        // Создаем FormData
        const formDataToSend = new FormData();

        // Детальное логирование всех полей перед добавлением в FormData
        console.log('Данные формы для обновления продукта:', {
            id: productId,
            name: formData.name,
            category: formData.category,
            categoryType: typeof formData.category,
            price: formData.price,
            stockQuantity: formData.stockQuantity,
            weight: formData.weight,
            discount: formData.discount,
            description: formData.description,
            supplierId: formData.supplierId,
            warehouses: formData.warehouses,
            warehousesType: typeof formData.warehouses,
            warehousesLength: Array.isArray(formData.warehouses) ? formData.warehouses.length : 'не массив'
        });

        // Добавляем все обычные поля
        Object.keys(formData).forEach(key => {
            if (formData[key] !== undefined && formData[key] !== null) {
                // Особая обработка для категории
                if (key === 'category' || key === 'categories') {
                    let categoryValue = formData[key];
                    console.log(`Обработка поля ${key}:`, {
                        исходноеЗначение: categoryValue,
                        исходныйТип: typeof categoryValue,
                        isArray: Array.isArray(categoryValue)
                    });

                    // Если это массив категорий
                    if (Array.isArray(categoryValue)) {
                        // Отправляем весь массив категорий
                        formDataToSend.append('categories', JSON.stringify(categoryValue));
                        console.log('Отправка массива категорий:', categoryValue);
                    } else {
                        // Если это одиночная категория, нормализуем и отправляем как массив
                        const normalizedCategory = normalizeCategory(categoryValue);
                        if (normalizedCategory !== null) {
                            formDataToSend.append('categories', JSON.stringify([normalizedCategory]));
                            console.log('Отправка одиночной категории как массив:', [normalizedCategory]);
                        }
                    }
                } else if (key === 'warehouses') {
                    // Особая обработка для складов
                    console.log(`Обработка поля ${key}:`, {
                        исходноеЗначение: formData[key],
                        исходныйТип: typeof formData[key],
                        isArray: Array.isArray(formData[key])
                    });

                    if (Array.isArray(formData[key])) {
                        // Если это массив складов, преобразуем в JSON строку для корректной передачи
                        const warehousesJson = JSON.stringify(formData[key]);
                        formDataToSend.append('warehouses', warehousesJson);
                        console.log('Отправка массива складов как JSON:', warehousesJson);
                    } else {
                        // Если это строка "all" или другое значение
                        formDataToSend.append('warehouses', String(formData[key]));
                    }
                } else if (key === 'warehouseStocks') {
                    // Обработка остатков по складам
                    console.log(`Обработка поля ${key}:`, {
                        исходноеЗначение: formData[key],
                        исходныйТип: typeof formData[key],
                        isArray: Array.isArray(formData[key])
                    });
                    
                    if (Array.isArray(formData[key])) {
                        // Отправляем массив остатков по складам
                        formDataToSend.append('warehouseStocks', JSON.stringify(formData[key]));
                        console.log('Отправка остатков по складам:', formData[key]);
                    }
                } else {
                    console.log(`Добавление поля ${key}:`, {
                        значение: formData[key],
                        тип: typeof formData[key]
                    });
                    formDataToSend.append(key, String(formData[key]));
                }
            }
        });

        // Добавляем список изображений для удаления
        if (removeImages && removeImages.length > 0) {
            console.log('Изображения для удаления:', removeImages);
            formDataToSend.append('removeImages', removeImages.join(','));
        }

        // Подготавливаем массивы изображений.
        // Уже сохранённые фото (http(s) и относительные пути products/...) сервер оставляет сам.
        // В multipart кладём только новые файлы с устройства.
        const flatImages = Array.isArray(images) ? images.flat() : [];
        const localImages = [];
        for (let index = 0; index < flatImages.length; index += 1) {
            const described = describeLocalImage(flatImages[index], index);
            if (!described) continue;
            localImages.push(await ensureJpegUploadFile(described));
        }

        console.log('Статистика изображений:', {
            всегоИзображений: flatImages.length,
            локальныхИзображений: localImages.length,
            удаляемыхИзображений: removeImages.length
        });

        if (localImages.length > 10) {
            return {
                status: 'error',
                message: 'Превышен лимит новых файлов (максимум 10). Пожалуйста, выберите меньше новых файлов.'
            };
        }

        const remoteImages = flatImages.filter(
            (img) => typeof img === 'string' && /^https?:\/\//i.test(img)
        );
        const imagesChanged = localImages.length > 0 || (removeImages && removeImages.length > 0);

        // Новый файл уходит отдельным запросом. В общем PUT он терялся:
        // поля товара сохранялись, а фото на карточке оставалось прежним.
        if (imagesChanged) {
            const baseUrlForImages = getBaseUrl();
            const uploadedPaths = [];
            for (const file of localImages) {
                uploadedPaths.push(await preuploadProductImage(file, accessToken, baseUrlForImages));
            }
            formDataToSend.append('imageList', JSON.stringify([...remoteImages, ...uploadedPaths]));
        }

        // Выводим содержимое FormData перед отправкой
        console.log('FormData перед отправкой:');
        for (const pair of formDataToSend._parts) {
            console.log(`${pair[0]}: ${typeof pair[1] === 'object' ? 'Файл: ' + pair[1].name : pair[1]}`);
        }

        // Базовый URL
        const baseUrl = getBaseUrl();
        const url = `${baseUrl}/api/products/${productId}`;

        console.log(`Отправка запроса на ${url}:`, {
            productId,
            formData: Object.keys(formData),
            fieldsCount: formDataToSend._parts.length,
            imagesCount: formDataToSend._parts.filter(p => p[0] === 'images').length
        });

        // Отправляем с использованием улучшенной функции fetch
        const response = await fetchWithRetry(url, {
            method: 'PUT',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Accept': 'application/json'
                // НЕ устанавливаем Content-Type для FormData - fetch сделает это автоматически
            },
            body: formDataToSend,
            timeout: 120000 // 2 минуты для загрузки файлов
        }, 3);

        // Проверяем и разбираем ответ
        const responseText = await response.text();
        console.log('Успешный ответ сервера:', responseText.substring(0, 200) + '...');

        let result;
        try {
            result = JSON.parse(responseText);
            console.log('Успешный ответ сервера:', result);
        } catch (e) {
            console.error('Ошибка парсинга JSON ответа:', e);
            return {
                status: 'error',
                message: 'Ошибка парсинга ответа сервера'
            };
        }

        // Возвращаем успешный результат
        return {
            status: 'success',
            data: {
                product: result.data?.product || result.data || result
            },
            message: result.message || 'Продукт успешно обновлен'
        };

    } catch (error) {
        console.error('Ошибка при обновлении продукта:', error);

        // Определяем тип ошибки для пользователя
        if (error.message && (
            error.message.includes('Network request failed') ||
            error.message.includes('Отсутствует подключение к интернету') ||
            error.message.includes('Failed to fetch')
        )) {
            return {
                status: 'error',
                message: 'Не удалось подключиться к серверу. Проверьте соединение с интернетом.',
                networkError: true
            };
        }

        if (error.message && error.message.includes('Ошибка авторизации')) {
            return {
                status: 'error',
                message: 'Ошибка авторизации. Пожалуйста, войдите снова.'
            };
        }

        return {
            status: 'error',
            message: error.message || 'Произошла ошибка при обновлении продукта'
        };
    }
};

/**
 * Загружает продукт с изображениями используя fetch
 */
export const uploadProductWithImages = async (params) => {
    try {
        if (!params || !params.formData) {
            return {
                status: 'error',
                message: 'Не предоставлены данные для загрузки продукта'
            };
        }

        const { formData, images } = params;

        console.log('uploadProductWithImages: Начало создания продукта', {
            hasFormData: !!formData,
            imagesCount: images?.length || 0
        });

        // Проверяем состояние сети
        const netInfoState = await NetInfo.fetch();
        console.log('Состояние сети перед отправкой:', {
            isConnected: netInfoState.isConnected,
            type: netInfoState.type,
            isInternetReachable: netInfoState.isInternetReachable
        });

        if (!netInfoState.isConnected || !netInfoState.isInternetReachable) {
            return {
                status: 'error',
                message: 'Отсутствует подключение к интернету. Пожалуйста, проверьте ваше соединение и попробуйте снова.',
                networkError: true
            };
        }

        // Получаем актуальный токен доступа
        let accessToken;
        try {
            accessToken = await getValidToken();
        } catch (tokenError) {
            console.error('Ошибка получения токена:', tokenError);
            return {
                status: 'error',
                message: 'Ошибка авторизации. Пожалуйста, войдите снова.'
            };
        }

        // Подготавливаем изображения
        const flatImages = Array.isArray(images) ? images.flat() : [];
        if (flatImages.length > 5) {
            return {
                status: 'error',
                message: 'Превышен лимит файлов (максимум 5). Пожалуйста, выберите меньше файлов.'
            };
        }

        // Отправляем только данные продукта сначала без изображений
        const formDataToSend = new FormData();
        Object.keys(formData).forEach(key => {
            if (formData[key] !== undefined && formData[key] !== null) {
                if (key === 'category' || key === 'categories') {
                    // Правильная обработка категорий
                    let categoryValue = formData[key];
                    
                    // Если это массив категорий
                    if (Array.isArray(categoryValue)) {
                        // Отправляем весь массив категорий
                        formDataToSend.append('categories', JSON.stringify(categoryValue));
                        console.log('Отправка массива категорий:', categoryValue);
                    } else {
                        // Если это одиночная категория, нормализуем и отправляем как массив
                        const normalizedCategory = normalizeCategory(categoryValue);
                        if (normalizedCategory !== null) {
                            formDataToSend.append('categories', JSON.stringify([normalizedCategory]));
                            console.log('Отправка одиночной категории как массив:', [normalizedCategory]);
                        }
                    }
                } else {
                    formDataToSend.append(key, String(formData[key]));
                }
            }
        });

        // Указываем, что загрузка будет в несколько этапов
        formDataToSend.append('chunkedUpload', 'true');

        // Базовый URL
        const baseUrl = getBaseUrl();
        const url = `${baseUrl}/api/products`;

        console.log(`Отправка базовых данных на ${url}`);

        // Отправляем метаданные продукта
        const productResponse = await fetchWithRetry(url, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Accept': 'application/json',
            },
            body: formDataToSend,
            timeout: 30000,
        }, 3);

        // Обрабатываем ответ
        const productResponseText = await productResponse.text();
        let productData;
        try {
            productData = JSON.parse(productResponseText);
        } catch (jsonError) {
            console.error('Ошибка при парсинге JSON ответа:', jsonError);
            return {
                status: 'error',
                message: 'Получен некорректный формат ответа от сервера'
            };
        }

        // Получаем ID созданного продукта для привязки фотографий
        const productId = productData.data?.product?.id;
        if (!productId) {
            return {
                status: 'error',
                message: 'Не удалось получить ID созданного продукта'
            };
        }

        // Отправляем изображения по одному (если есть)
        const uploadedImages = [];
        for (let i = 0; i < flatImages.length; i++) {
            const img = flatImages[i];

            if (typeof img === 'string' && (img.startsWith('http://') || img.startsWith('https://'))) {
                uploadedImages.push(img);
                continue;
            }

            const described = describeLocalImage(img, i);
            if (!described) {
                console.warn('Пропуск изображения, которое не является локальным файлом:', img);
                continue;
            }
            const localFile = await ensureJpegUploadFile(described);

            const imgFormData = new FormData();
            appendLocalFile(imgFormData, 'image', localFile);
            imgFormData.append('productId', productId);

            // Отправляем с повторными попытками
            try {
                console.log(`Отправка изображения ${i+1}/${flatImages.length}`);
                const imageUrl = `${baseUrl}/api/products/${productId}/images`;

                const imageResponse = await fetchWithRetry(imageUrl, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${accessToken}`,
                        'Accept': 'application/json',
                    },
                    body: imgFormData,
                    timeout: 60000,
                }, 3);

                const imageResponseText = await imageResponse.text();
                let imageData;
                try {
                    imageData = JSON.parse(imageResponseText);
                    if (imageData.status === 'success') {
                        uploadedImages.push(imageData.data.imagePath);
                    } else {
                        console.warn(`Ошибка загрузки изображения ${i+1}:`, imageData.message);
                    }
                } catch (error) {
                    console.warn(`Не удалось загрузить изображение ${i+1}:`, error);
                }
            } catch (error) {
                console.warn(`Ошибка при отправке изображения ${i+1}:`, error);
            }
        }

        // Завершаем загрузку, обновляя продукт с информацией о загруженных изображениях
        const finalizeUrl = `${baseUrl}/api/products/${productId}/finalize`;
        const finalizeFormData = new FormData();
        finalizeFormData.append('productId', productId);

        if (uploadedImages.length > 0) {
            finalizeFormData.append('images', JSON.stringify(uploadedImages));
        }

        try {
            const finalizeResponse = await fetchWithRetry(finalizeUrl, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${accessToken}`,
                    'Accept': 'application/json',
                },
                body: finalizeFormData,
                timeout: 30000,
            }, 3);

            const finalizeResponseText = await finalizeResponse.text();
            let finalizeData;
            try {
                finalizeData = JSON.parse(finalizeResponseText);

                // Успешное завершение
                return {
                    status: 'success',
                    message: finalizeData.message || 'Продукт успешно создан',
                    data: {
                        product: finalizeData.data?.product || productData.data?.product
                    }
                };
            } catch (error) {
                // Продукт создан, но финализация не удалась
                return {
                    status: 'warning',
                    message: 'Продукт создан, но произошла ошибка при финализации',
                    data: {
                        product: productData.data?.product
                    }
                };
            }
        } catch (error) {
            // Продукт создан, но финализация не удалась из-за сетевой ошибки
            console.error('Ошибка финализации:', error);
            return {
                status: 'warning',
                message: 'Продукт создан, но не удалось завершить процесс из-за проблем с сетью',
                data: {
                    product: productData.data?.product
                }
            };
        }
    } catch (error) {
        console.error('Общая ошибка при создании продукта с изображениями:', error);

        // Определяем тип ошибки для пользователя
        if (error.message && (
            error.message.includes('Network request failed') ||
            error.message.includes('Отсутствует подключение к интернету') ||
            error.message.includes('Failed to fetch')
        )) {
            return {
                status: 'error',
                message: 'Не удалось подключиться к серверу. Проверьте соединение с интернетом.',
                networkError: true
            };
        }

        return {
            status: 'error',
            message: error.message || 'Произошла ошибка при создании продукта',
            error: error
        };
    }
};