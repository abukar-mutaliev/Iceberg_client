import { createProtectedRequest, createPublicRequest } from '@shared/api/api';
import { ensureJpegUploadFile } from '@shared/api/formDataFile';

const formatFeedback = (feedback, userData) => {
    const normalizedReply = feedback?.reply ?? feedback?.supplierReply ?? '';

    // Если в отзыве уже есть клиент с именем, возвращаем его как есть с проверкой на photoUrls
    if (feedback.client && feedback.client.name) {
        // Убедимся, что у отзыва есть поле photoUrls, даже если photos пустой
        return {
            ...feedback,
            reply: normalizedReply,
            supplierReply: feedback?.supplierReply ?? normalizedReply,
            photoUrls: feedback.photoUrls || (feedback.photos ? feedback.photos.map(photo =>
                `${process.env.REACT_APP_API_URL || ''}/uploads/${photo}`
            ) : [])
        };
    }

    // Проверяем, принадлежит ли отзыв текущему пользователю по id профиля
    if (userData && userData.profile && feedback.clientId === userData.profile.id) {
        const currentUserId = userData.id ?? userData.userId;
        return {
            ...feedback,
            reply: normalizedReply,
            supplierReply: feedback?.supplierReply ?? normalizedReply,
            client: {
                id: feedback.clientId,
                name: 'Вы',
                ...(currentUserId != null && { user: { id: currentUserId } }),
            },
            photoUrls: feedback.photoUrls || (feedback.photos ? feedback.photos.map(photo =>
                `${process.env.REACT_APP_API_URL || ''}/uploads/${photo}`
            ) : [])
        };
    }

    // ВАЖНО: Если у отзыва уже есть client, но нет имени, и это не текущий пользователь,
    // используем имя из client или другую доступную информацию
    if (feedback.client) {
        return {
            ...feedback,
            reply: normalizedReply,
            supplierReply: feedback?.supplierReply ?? normalizedReply,
            client: {
                ...feedback.client,
                name: feedback.client.name || `Пользователь ${feedback.clientId}`
            },
            photoUrls: feedback.photoUrls || (feedback.photos ? feedback.photos.map(photo =>
                `${process.env.REACT_APP_API_URL || ''}/uploads/${photo}`
            ) : [])
        };
    }

    // Для отзывов, которые не принадлежат текущему пользователю
    // ПРИМЕЧАНИЕ: В идеале здесь нужно получить реальное имя пользователя из API,
    // но как временное решение используем clientId
    if (feedback.clientId) {
        const authorUserId = feedback.userId ?? feedback.client?.user?.id ?? feedback.client?.userId;
        const clientWithUser = authorUserId != null
            ? { user: { id: authorUserId } }
            : {};
        if (feedback.clientName) {
            return {
                ...feedback,
                reply: normalizedReply,
                supplierReply: feedback?.supplierReply ?? normalizedReply,
                client: {
                    id: feedback.clientId,
                    name: feedback.clientName,
                    ...clientWithUser,
                },
                photoUrls: feedback.photoUrls || (feedback.photos ? feedback.photos.map(photo =>
                    `${process.env.REACT_APP_API_URL || ''}/uploads/${photo}`
                ) : [])
            };
        }

        return {
            ...feedback,
            reply: normalizedReply,
            supplierReply: feedback?.supplierReply ?? normalizedReply,
            client: {
                id: feedback.clientId,
                name: `Клиент`,
                ...clientWithUser,
            },
            photoUrls: feedback.photoUrls || (feedback.photos ? feedback.photos.map(photo =>
                `${process.env.REACT_APP_API_URL || ''}/uploads/${photo}`
            ) : [])
        };
    }

    // Убедимся, что у отзыва есть поле photoUrls, даже если photos пустой
    return {
        ...feedback,
        reply: normalizedReply,
        supplierReply: feedback?.supplierReply ?? normalizedReply,
        photoUrls: feedback.photoUrls || (feedback.photos ? feedback.photos.map(photo =>
            `${process.env.REACT_APP_API_URL || ''}/uploads/${photo}`
        ) : [])
    };
};

const formatFeedbacks = (feedbacks, userData) => {
    if (!Array.isArray(feedbacks)) {
        return [];
    }

    return feedbacks.map(feedback => formatFeedback(feedback, userData));
};

// Функция для получения информации о клиенте по ID
const getClientInfo = async (clientId) => {
    try {
        const response = await createProtectedRequest('get', `/api/clients/${clientId}`);
        if (response && response.status === 'success' && response.data) {
            return response.data;
        }
        return null;
    } catch (error) {
        console.warn(`Не удалось получить информацию о клиенте ${clientId}:`, error);
        return null;
    }
};

// Функция для создания FormData из массива файлов
const createFormDataWithPhotos = async (photos) => {
    const formData = new FormData();

    for (let index = 0; index < photos.length; index += 1) {
        const photo = photos[index];
        if (photo.uri) {
            const prepared = await ensureJpegUploadFile({
                uri: photo.uri,
                name: photo.fileName || photo.name || photo.uri.split('/').pop(),
                type: photo.mimeType || photo.type,
            });
            formData.append('photos', {
                uri: prepared.uri,
                name: prepared.name || `photo_${index}.jpg`,
                type: prepared.type || 'image/jpeg',
            });
        } else if (typeof File !== 'undefined' && photo instanceof File) {
            formData.append('photos', photo);
        }
    }

    return formData;
};

export const feedbackApi = {
    getProductFeedbacks: async (productId, userData) => {
        try {
            // Публичный эндпоинт - не требует авторизации для просмотра отзывов
            const response = await createPublicRequest('get', `/api/feedbacks?productId=${productId}`);

            if (response && response.status === 'success' && Array.isArray(response.data)) {
                // Форматируем все отзывы, добавляя информацию о клиенте и URL фотографий
                const formattedFeedbacks = formatFeedbacks(response.data, userData);
                return {
                    ...response,
                    data: formattedFeedbacks
                };
            }

            return response;
        } catch (error) {
            console.error('Ошибка при получении отзывов:', error);
            throw error;
        }
    },

    getSupplierFeedbacks: async (supplierId, userData) => {
        try {
            const response = await createPublicRequest(
                'get',
                `/api/feedbacks/supplier/${supplierId}`
            );

            if (response && response.status === 'success' && Array.isArray(response.data)) {
                const formattedFeedbacks = formatFeedbacks(response.data, userData);
                return {
                    ...response,
                    data: formattedFeedbacks
                };
            }

            return response || { status: 'success', data: [] };
        } catch (error) {
            console.error('Ошибка при получении отзывов поставщика:', error);
            throw error;
        }
    },

    createFeedback: async (feedbackData, userData) => {
        try {
            const response = await createProtectedRequest('post', '/api/feedbacks', feedbackData);

            if (response && response.status === 'success' && response.data) {
                // После успешного создания отзыва, форматируем его, добавляя информацию о клиенте
                const formattedFeedback = formatFeedback(response.data, userData);
                return {
                    ...response,
                    data: formattedFeedback
                };
            }

            return response;
        } catch (error) {
            console.error('Ошибка при создании отзыва:', error);
            throw error;
        }
    },

    updateFeedback: async (id, feedbackData, userData) => {
        try {
            const response = await createProtectedRequest('put', `/api/feedbacks/${id}`, feedbackData);

            if (response && response.status === 'success' && response.data) {
                // После успешного обновления, форматируем отзыв
                const formattedFeedback = formatFeedback(response.data, userData);
                return {
                    ...response,
                    data: formattedFeedback
                };
            }

            return response;
        } catch (error) {
            console.error(`Ошибка при обновлении отзыва ${id}:`, error);
            throw error;
        }
    },

    replyToFeedback: async (id, replyData, userData) => {
        try {
            const response = await createProtectedRequest('put', `/api/feedbacks/${id}/reply`, replyData);

            if (response && response.status === 'success' && response.data) {
                const formattedFeedback = formatFeedback(response.data, userData);
                return {
                    ...response,
                    data: formattedFeedback
                };
            }

            return response;
        } catch (error) {
            console.error(`Ошибка при ответе на отзыв ${id}:`, error);
            throw error;
        }
    },

    deleteFeedback: async (id) => {
        try {
            return await createProtectedRequest('delete', `/api/feedbacks/${id}`);
        } catch (error) {
            console.error(`Ошибка при удалении отзыва ${id}:`, error);
            throw error;
        }
    },

    // Новые методы для работы с фотографиями
    uploadFeedbackPhotos: async (feedbackId, photos) => {
        try {
            const formData = await createFormDataWithPhotos(photos);

            const response = await createProtectedRequest(
                'post',
                `/api/feedbacks/${feedbackId}/photos`,
                formData,
                {
                    headers: {
                        'Content-Type': 'multipart/form-data'
                    }
                }
            );

            return response;
        } catch (error) {
            console.error(`Ошибка при загрузке фотографий к отзыву ${feedbackId}:`, error);
            throw error;
        }
    },

    deleteFeedbackPhoto: async (feedbackId, photoIndex) => {
        try {
            return await createProtectedRequest(
                'delete',
                `/api/feedbacks/${feedbackId}/photos/${photoIndex}`
            );
        } catch (error) {
            console.error(`Ошибка при удалении фотографии ${photoIndex} из отзыва ${feedbackId}:`, error);
            throw error;
        }
    },

    // Получение полной информации об отзыве, включая фотографии
    getFeedbackById: async (feedbackId, userData) => {
        try {
            const response = await createProtectedRequest(
                'get',
                `/api/feedbacks/${feedbackId}`
            );

            if (response && response.status === 'success' && response.data) {
                // Форматируем отзыв, добавляя информацию о клиенте и URL фотографий
                const formattedFeedback = formatFeedback(response.data, userData);
                return {
                    ...response,
                    data: formattedFeedback
                };
            }

            return response;
        } catch (error) {
            console.error(`Ошибка при получении отзыва ${feedbackId}:`, error);
            throw error;
        }
    }
};

export default feedbackApi;