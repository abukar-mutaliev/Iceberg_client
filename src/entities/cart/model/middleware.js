/**
 * Middleware для автоматической перезагрузки корзины после операций с поддержкой коробочной логики
 */

import { fetchCart, fetchCartStats } from './slice';
import { showCartToast } from '../lib/showCartToast';
import { toUserFacingMessage } from '@shared/lib/errorMessages';

const cartOperationTypes = [
    'cart/addToCart/fulfilled',
    'cart/updateCartItem/fulfilled',
    'cart/removeFromCart/fulfilled',
    'cart/setClientType/fulfilled',
    'cart/bulkUpdateQuantities/fulfilled',
    'cart/bulkRemoveItems/fulfilled'
];

const notificationOperationTypes = [
    'cart/addToCart/fulfilled',
    // 'cart/updateCartItem/fulfilled', // Убираем уведомления при изменении количества
    'cart/removeFromCart/fulfilled'
];

/**
 * Форматирует количество в коробочном формате
 * @param {Object} product - Данные продукта
 * @param {number} quantity - Количество (коробок)
 * @returns {string} - Отформатированное количество
 */
const formatBoxQuantity = (product, quantity) => {
    if (!product) return `${quantity} шт.`;

    const itemsPerBox = product.itemsPerBox || 1;
    const totalItems = quantity * itemsPerBox;

    if (itemsPerBox === 1) {
        return `${quantity} шт.`;
    }

    return `${quantity} коробок (${totalItems} шт.)`;
};

/**
 * Создает уведомление об операции с корзиной
 * @param {string} operationType - Тип операции
 * @param {Object} payload - Данные операции
 * @param {Object} state - Состояние приложения
 * @returns {Object|null} - Объект уведомления или null
 */
const normalizeCartActionPayload = (payload) => {
    if (typeof payload === 'number' || typeof payload === 'string') {
        return { itemId: payload };
    }

    return payload || {};
};

const createCartOperationNotification = (operationType, payload, state) => {
    const { productId, quantity, itemId, guestCart, product: payloadProduct } = normalizeCartActionPayload(payload);

    let product = payloadProduct || null;

    if (guestCart && guestCart.items) {
        const cartItem = guestCart.items.find(item =>
            item.productId === productId || item.id === itemId
        );
        product = product || cartItem?.product;
    } else {
        product = product || state.products?.items?.find(p => p.id === productId);

        if (!product) {
            const cartItem = state.cart?.items?.find(item =>
                item.id === itemId || item.productId === productId || item.product?.id === productId
            );
            product = cartItem?.product;
        }
    }

    const productName = product?.name || 'Товар';
    const formattedQuantity = formatBoxQuantity(product, quantity);

    switch (operationType) {
        case 'cart/addToCart/fulfilled':
            return {
                id: `add_${productId}_${Date.now()}`,
                type: 'success',
                message: `${productName} добавлен в корзину: ${formattedQuantity}`,
                autoHide: true,
                duration: 3000,
                icon: '🛒',
                productId,
                quantity,
                action: 'add'
            };

        case 'cart/updateCartItem/fulfilled':
            if (quantity === 0) {
                return {
                    id: `remove_${itemId}_${Date.now()}`,
                    type: 'info',
                    message: `${productName} удален из корзины`,
                    autoHide: true,
                    duration: 3000,
                    icon: '🗑️',
                    itemId,
                    action: 'remove'
                };
            } else {
                return {
                    id: `update_${itemId}_${Date.now()}`,
                    type: 'info',
                    message: `Количество ${productName} изменено на ${formattedQuantity}`,
                    autoHide: true,
                    duration: 3000,
                    icon: '📝',
                    itemId,
                    quantity,
                    action: 'update'
                };
            }

        case 'cart/removeFromCart/fulfilled':
            return {
                id: `remove_${itemId}_${Date.now()}`,
                type: 'info',
                message: `${productName} удален из корзины`,
                autoHide: true,
                duration: 3000,
                icon: '🗑️',
                itemId,
                action: 'remove'
            };

        default:
            return null;
    }
};

export const cartReloadMiddleware = (store) => (next) => (action) => {
    const shouldCreateNotification = notificationOperationTypes.includes(action.type);
    const preActionState = shouldCreateNotification ? store.getState() : null;

    const result = next(action);

    if (cartOperationTypes.includes(action.type)) {
        const state = store.getState();
        const isAuthenticated = state.auth?.user?.id;
        const userRole = state.auth?.user?.role;

        // Проверяем, доступна ли корзина для текущей роли
        // Корзина доступна для клиентов и неавторизованных пользователей (гостей)
        const isCartAvailable = userRole === 'CLIENT' || !isAuthenticated;

        if (__DEV__) {
            console.log(`🔄 CartReloadMiddleware: Detected ${action.type}`, {
                isAuthenticated: !!isAuthenticated,
                userRole,
                isCartAvailable,
                currentItemsCount: state.cart?.items?.length || 0,
                lastFetchTime: state.cart?.lastFetchTime,
                payload: action.payload
            });
        }

        // Прерываем обработку, если корзина недоступна для роли
        if (!isCartAvailable) {
            if (__DEV__) {
                console.log(`🔄 CartReloadMiddleware: Skipping cart operations for role ${userRole || 'guest'}`);
            }
            return result;
        }

        if (shouldCreateNotification) {
            const notification = createCartOperationNotification(
                action.type,
                action.payload,
                preActionState || store.getState()
            );

            if (notification) {
                showCartToast(notification);

                if (__DEV__) {
                    console.log(`📢 CartReloadMiddleware: Toast for ${action.type}:`, notification.message);
                }
            }
        }

        if (isAuthenticated) {
            // Пропускаем автоматическую перезагрузку для updateCartItem - это делается в хуке с дебаунсингом
            if (action.type === 'cart/updateCartItem/fulfilled') {
                if (__DEV__) {
                    console.log(`🔄 CartReloadMiddleware: Skipping auto-reload for updateCartItem (handled in hook with debouncing)`);
                }
                return;
            }

            if (__DEV__) {
                console.log(`🔄 CartReloadMiddleware: Auto-reloading cart after ${action.type}`);
            }

            let delay = 100;

            switch (action.type) {
                case 'cart/addToCart/fulfilled':
                    delay = 150; // Уменьшили с 300мс до 150мс
                    break;
                case 'cart/removeFromCart/fulfilled':
                    delay = 100; // Уменьшили с 200мс до 100мс
                    break;
                case 'cart/bulkUpdateQuantities/fulfilled':
                case 'cart/bulkRemoveItems/fulfilled':
                    delay = 200; // Уменьшили с 500мс до 200мс
                    break;
                case 'cart/setClientType/fulfilled':
                    delay = 200; // Уменьшили с 400мс до 200мс
                    break;
                default:
                    delay = 100; // Уменьшили с 200мс до 100мс
            }

            setTimeout(() => {
                if (__DEV__) {
                    console.log(`🔄 CartReloadMiddleware: Dispatching fetchCart(true) for ${action.type} (after ${delay}ms delay)`);
                }

                store.dispatch(fetchCart(true));

                if (action.type === 'cart/setClientType/fulfilled') {
                    setTimeout(() => {
                        store.dispatch(fetchCartStats());
                    }, 100);
                }
            }, delay);
        } else if (__DEV__) {
            console.log(`🔄 CartReloadMiddleware: Skipping reload for guest user`);
        }
    }

    if (action.type === 'cart/checkout/fulfilled') {
        showCartToast({
            type: 'success',
            message: '🎉 Заказ успешно оформлен!',
            duration: 5000,
            position: 'top',
        });

        if (__DEV__) {
            console.log('🎉 CartReloadMiddleware: Order completed successfully');
        }
    }

    if (action.type.startsWith('cart/') && action.type.endsWith('/rejected')) {
        const rawErrorMessage = typeof action.payload === 'string'
            ? action.payload
            : (action.payload?.message || 'Произошла ошибка');
        const errorMessage = toUserFacingMessage(rawErrorMessage, 'Произошла ошибка');

        // Не показываем уведомления об ошибках авторизации, так как у нас есть специальный UI для этого
        const isAuthError = rawErrorMessage.includes('не авторизован') || 
                           rawErrorMessage.includes('Не авторизован') || 
                           rawErrorMessage.includes('недоступна для данной роли') ||
                           rawErrorMessage.includes('Доступ запрещен') ||
                           rawErrorMessage.includes('Корзина недоступна') ||
                           rawErrorMessage.includes('unauthorized') ||
                           rawErrorMessage.includes('403') ||
                           rawErrorMessage.includes('401') ||
                           rawErrorMessage.includes('токена истек') ||
                           rawErrorMessage.includes('Срок действия токена') ||
                           rawErrorMessage.includes('Токен недействителен') ||
                           rawErrorMessage.includes('недействителен') ||
                           rawErrorMessage.includes('NO_AUTH');

        // Не логируем ошибки авторизации для корзины (корзина скрыта в первой версии приложения)
        if (isAuthError) {
            // Не логируем вообще, так как корзина скрыта
        } else {
            showCartToast({
                type: 'error',
                message: errorMessage,
                duration: 5000,
                position: 'top',
            });

            if (__DEV__) {
                console.error(`❌ CartReloadMiddleware: Error in ${action.type}:`, errorMessage);
            }
        }
    }

    return result;
};

export default cartReloadMiddleware;