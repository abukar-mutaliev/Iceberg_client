import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StatusBar,
    ScrollView,
    ActivityIndicator,
    Modal,
    Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, useNavigation } from '@react-navigation/native';
import { useDispatch } from 'react-redux';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import { useOrderChoice } from '@entities/order';
import {
    OrderAlternativesApi,
    ALTERNATIVE_TYPE_LABELS,
    ALTERNATIVE_TYPE_ICONS,
    ALTERNATIVE_TYPE_COLORS,
    CHOICE_TYPE_LABELS
} from '@entities/order';
import { getImageUrl } from '@shared/api/api';
import { fetchCart } from '@entities/cart';
import { calculateItemsFromBoxes } from '@shared/utils/productBoxUtils';
import { formatAmount, formatOrderNumber, formatAdditionalCost, formatEstimatedDate } from './orderChoice/orderChoice.format';
import { createStyles } from './orderChoice/orderChoice.styles';
import { AlternativeCard } from './orderChoice/AlternativeCard';
import { ChoiceConfirmModal } from './orderChoice/ChoiceConfirmModal';
import { useCustomAlert } from '@shared/ui/CustomAlert';


export const OrderChoiceScreen = () => {
    const route = useRoute();
    const navigation = useNavigation();
    const dispatch = useDispatch();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const { choiceId, orderId, allChoices } = route.params || {};

    // Хуки
    const {
        choiceDetails,
        loading,
        error,
        loadChoiceDetails,
        clearError
    } = useOrderChoice(choiceId);
    
    // Custom Alert (используем глобальный через Provider)
    const { showAlert, showError, showConfirm, hideAlert } = useCustomAlert();

    // Локальное состояние
    const [selectedAlternativeId, setSelectedAlternativeId] = useState(null);
    const [responding, setResponding] = useState(false);
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [showProductsModal, setShowProductsModal] = useState(false);
    const [availableProducts, setAvailableProducts] = useState([]);
    const [loadingProducts, setLoadingProducts] = useState(false);
    const [selectedProductQuantity, setSelectedProductQuantity] = useState(1);
    const [selectedProducts, setSelectedProducts] = useState({}); // {productId: {product, quantity}}
    const [selectedProductsToRemove, setSelectedProductsToRemove] = useState(new Set()); // ID товаров для удаления
    const [isChoiceProcessed, setIsChoiceProcessed] = useState(false); // Флаг обработанного предложения
    const [isDeletionRequestSent, setIsDeletionRequestSent] = useState(false); // Флаг отправленного запроса на удаление

    // Проверяем срок действия предложения
    const isExpired = choiceDetails?.expiresAt && new Date(choiceDetails.expiresAt) < new Date();
    const timeLeft = choiceDetails?.expiresAt ? 
        Math.max(0, new Date(choiceDetails.expiresAt) - new Date()) : 0;
    const hoursLeft = Math.floor(timeLeft / (1000 * 60 * 60));
    const minutesLeft = Math.floor((timeLeft % (1000 * 60 * 60)) / (1000 * 60));

    /**
     * Получение информации о товаре из заказа
     */
    const getProductInfo = useCallback(() => {
        if (!choiceDetails?.order) return null;

        // Пытаемся найти товар в orderItems
        if (choiceDetails.order.orderItems && choiceDetails.order.orderItems.length > 0) {
            const orderItem = choiceDetails.order.orderItems[0];
            if (orderItem.product) {
                return {
                    name: orderItem.product.name,
                    image: orderItem.product.images?.[0] || orderItem.product.image || orderItem.product.imageUrl,
                    price: orderItem.product.price,
                    boxPrice: orderItem.product.boxPrice
                };
            }
        }

        // Пытаемся найти товар в items
        if (choiceDetails.order.items && choiceDetails.order.items.length > 0) {
            const orderItem = choiceDetails.order.items[0];
            if (orderItem.product) {
                return {
                    name: orderItem.product.name,
                    image: orderItem.product.images?.[0] || orderItem.product.image || orderItem.product.imageUrl,
                    price: orderItem.product.price,
                    boxPrice: orderItem.product.boxPrice
                };
            }
        }

        return null;
    }, [choiceDetails]);

    /**
     * Подсчет общего количества товаров (штук) в заказе
     */
    const getTotalItemsCount = useCallback(() => {
        if (!choiceDetails?.order) return 0;

        const orderItems = choiceDetails.order.orderItems?.length
            ? choiceDetails.order.orderItems
            : choiceDetails.order.items;

        if (!orderItems?.length) return 0;

        return orderItems.reduce(
            (sum, item) => sum + calculateItemsFromBoxes(item.quantity || 0, item.product?.itemsPerBox || 1),
            0
        );
    }, [choiceDetails]);

    /**
     * Подсчет количества коробок в заказе
     */
    const getTotalBoxesCount = useCallback(() => {
        if (!choiceDetails?.order) return 0;

        const orderItems = choiceDetails.order.orderItems?.length
            ? choiceDetails.order.orderItems
            : choiceDetails.order.items;

        if (!orderItems?.length) return 0;

        return orderItems.reduce((sum, item) => sum + (item.quantity || 0), 0);
    }, [choiceDetails]);

    /**
     * Получение изображения товара с правильным URL
     */
    const getProductImage = useCallback((imageUrl) => {
        if (!imageUrl) {
            return null;
        }
        
        // Если уже полный URL
        if (imageUrl.startsWith('http') || imageUrl.startsWith('https')) {
            return { uri: imageUrl };
        }
        
        // Нормализуем путь: заменяем обратные слеши на прямые
        const normalizedPath = imageUrl.replace(/\\/g, '/');
        
        const fullUrl = getImageUrl(normalizedPath);
        return { uri: fullUrl };
    }, []);

    /**
     * Обработка выбора альтернативы
     */
    const handleAlternativeSelect = useCallback((alternativeId, autoSelect = false) => {
        setSelectedAlternativeId(alternativeId);
        
        // Очищаем выбранные товары при выборе других альтернатив
        setSelectedProducts({});
        
        // Если выбрана альтернатива REMOVE_UNAVAILABLE и это НЕ автоматический выбор, 
        // автоматически выбираем все недоступные товары
        const selectedAlternative = choiceDetails?.alternatives?.find(alt => alt.id === alternativeId);
        if (selectedAlternative?.alternativeType === 'REMOVE_UNAVAILABLE' && !autoSelect && choiceDetails?.unavailableItems) {
            const allUnavailableIds = new Set(choiceDetails.unavailableItems.map(item => item.productId));
            setSelectedProductsToRemove(allUnavailableIds);
        } else if (selectedAlternative?.alternativeType !== 'REMOVE_UNAVAILABLE') {
            // Очищаем выбранные товары только если выбрана другая альтернатива
            setSelectedProductsToRemove(new Set());
        }
    }, [choiceDetails]);
    
    /**
     * Переключение выбора товара для удаления
     */
    const handleToggleProductToRemove = useCallback((productId) => {
        setSelectedProductsToRemove(prev => {
            const newSet = new Set(prev);
            if (newSet.has(productId)) {
                newSet.delete(productId);
            } else {
                newSet.add(productId);
            }
            return newSet;
        });
    }, []);

    /**
     * Быстрое удаление недоступных товаров и продолжение оформления
     */
    const handleQuickRemoveAndContinue = useCallback(async () => {
        // Проверяем, не обработано ли уже предложение
        if (isChoiceProcessed) {
            console.log('⚠️ Предложение уже обработано, игнорируем повторный запрос');
            showError('Ошибка', 'Это предложение уже было обработано');
            return;
        }

        // Проверяем, не был ли уже отправлен запрос на удаление
        if (isDeletionRequestSent) {
            console.log('⚠️ Запрос на удаление уже был отправлен. Выберите товары на замену или вернитесь к корзине.');
            showError('Товары уже удалены', 'Товары уже были удалены из заказа. Выберите похожие товары на замену или вернитесь к корзине.');
            return;
        }

        // Проверяем, не выполняется ли уже запрос
        if (responding) {
            console.log('⚠️ Запрос уже выполняется, игнорируем повторное нажатие');
            return;
        }

        try {
            setResponding(true);

            console.log('🗑️ handleQuickRemoveAndContinue: Начало удаления', {
                choiceDetails: !!choiceDetails,
                alternativesCount: choiceDetails?.alternatives?.length,
                alternatives: choiceDetails?.alternatives?.map(alt => ({
                    id: alt.id,
                    type: alt.alternativeType,
                    description: alt.description
                }))
            });

            // Определяем товары для удаления
            let productsToRemove = Array.from(selectedProductsToRemove);
            
            // Если не выбрано ни одного товара - удаляем все недоступные
            if (productsToRemove.length === 0) {
                if (!choiceDetails?.unavailableItems || choiceDetails.unavailableItems.length === 0) {
                    showError('Ошибка', 'Нет товаров для удаления');
                    setResponding(false);
                    return;
                }
                productsToRemove = choiceDetails.unavailableItems.map(item => item.productId);
            }

            // Находим альтернативу REMOVE_UNAVAILABLE
            const removeAlternative = choiceDetails?.alternatives?.find(
                alt => alt.alternativeType === 'REMOVE_UNAVAILABLE'
            );

            console.log('🔍 Поиск альтернативы REMOVE_UNAVAILABLE:', {
                found: !!removeAlternative,
                removeAlternative: removeAlternative ? {
                    id: removeAlternative.id,
                    type: removeAlternative.alternativeType,
                    description: removeAlternative.description
                } : null,
                allAlternativeTypes: choiceDetails?.alternatives?.map(alt => alt.alternativeType)
            });

            if (!removeAlternative) {
                console.error('❌ Альтернатива REMOVE_UNAVAILABLE не найдена!', {
                    availableAlternatives: choiceDetails?.alternatives?.map(alt => ({
                        id: alt.id,
                        type: alt.alternativeType,
                        description: alt.description
                    }))
                });
                showError(
                    'Ошибка',
                    'Опция удаления товаров недоступна. Возможно, не применена миграция БД на сервере.\n\nДоступные альтернативы:\n' + 
                    (choiceDetails?.alternatives?.map(alt => `- ${alt.alternativeType}`).join('\n') || 'нет')
                );
                setResponding(false);
                return;
            }

            console.log('🗑️ Быстрое удаление товаров:', {
                productsToRemove,
                alternativeId: removeAlternative.id
            });

            // ПРОВЕРЯЕМ ЗАРАНЕЕ: приведет ли удаление к пустому заказу?
            // Получаем все товары из заказа (проверяем и orderItems и items)
            const allOrderItems = choiceDetails?.order?.orderItems || choiceDetails?.order?.items || [];
            const currentItemsCount = allOrderItems.length;
            const availableItemsCount = allOrderItems.filter(
                item => !productsToRemove.includes(item.productId)
            ).length || 0;
            
            const willBeEmpty = availableItemsCount === 0;
            
            console.log('🔍 Проверка перед удалением:', {
                currentItemsCount,
                productsToRemoveCount: productsToRemove.length,
                availableItemsCount,
                allOrderItemsCount: allOrderItems.length,
                allOrderItemsIds: allOrderItems.map(i => i.productId),
                productsToRemove,
                willBeEmpty
            });

            // Если заказ станет пустым - сначала спросим что делать
            if (willBeEmpty) {
                console.log('⚠️ Удаление приведет к пустому заказу - спрашиваем что делать');
                
                // Проверяем, есть ли альтернативные товары для замены или ожидание
                const hasSubstituteAlternatives = choiceDetails?.alternatives?.some(
                    alt => alt.alternativeType === 'SUBSTITUTE'
                );
                const hasWaitStockAlternative = choiceDetails?.alternatives?.some(
                    alt => alt.alternativeType === 'WAIT_STOCK'
                );
                
                setResponding(false);
                
                if (hasSubstituteAlternatives || hasWaitStockAlternative) {
                    // Есть альтернативы - предлагаем выбрать
                    // Порядок кнопок: основные действия вверху, деструктивное внизу
                    const buttons = [];
                    
                    if (hasSubstituteAlternatives) {
                        buttons.push({
                            text: 'Выбрать похожие товары',
                            style: 'primary',
                            icon: 'swap-horiz',
                            onPress: () => {
                                handleShowAlternativeProducts();
                            }
                        });
                    }
                    
                    if (hasWaitStockAlternative) {
                        buttons.push({
                            text: 'Подождать поступления',
                            style: 'primary',
                            icon: 'schedule',
                            onPress: () => {
                                console.log('🕐 Пользователь выбрал "Подождать поступления" из Alert');
                                // Автоматически выбираем альтернативу WAIT_STOCK
                                const waitStockAlt = choiceDetails?.alternatives?.find(
                                    alt => alt.alternativeType === 'WAIT_STOCK'
                                );
                                if (waitStockAlt) {
                                    console.log('✅ Найдена альтернатива WAIT_STOCK:', {
                                        id: waitStockAlt.id,
                                        description: waitStockAlt.description
                                    });
                                    setSelectedAlternativeId(waitStockAlt.id);
                                    // Небольшая задержка для корректного обновления состояния
                                    setTimeout(() => {
                                        setShowConfirmModal(true);
                                    }, 100);
                                } else {
                                    console.error('❌ Альтернатива WAIT_STOCK не найдена!');
                                    showError('Ошибка', 'Опция ожидания не найдена');
                                }
                            }
                        });
                    }
                    
                    // Деструктивное действие в конце
                    buttons.push({
                        text: 'Удалить и вернуться',
                        style: 'destructive',
                        icon: 'delete',
                        onPress: async () => {
                            // Теперь удаляем товары и возвращаемся к корзине
                            setResponding(true);
                            try {
                                const deleteResult = await OrderAlternativesApi.respondToChoice(
                                    choiceId,
                                    'ACCEPTED',
                                    removeAlternative.id,
                                    {
                                        selectedAlternativeId: removeAlternative.id,
                                        unavailableProductIds: productsToRemove
                                    }
                                );
                                
                                if (deleteResult.success) {
                                    setIsChoiceProcessed(true);
                                    setIsDeletionRequestSent(true);
                                    navigation.navigate('Main', { 
                                        screen: 'Cart'
                                    });
                                }
                            } catch (err) {
                                console.error('❌ Ошибка удаления:', err);
                                showError('Ошибка', err.message || 'Не удалось удалить товары');
                            } finally {
                                setResponding(false);
                            }
                        }
                    });
                    
                    showAlert({
                        type: 'warning',
                        title: 'В заказе не останется товаров',
                        message: `После удаления ${productsToRemove.length} недоступных товаров в заказе не останется товаров для оплаты.\n\nВыберите действие:`,
                        buttons: buttons
                    });
                } else {
                    // Нет альтернатив - только удаление и возврат к корзине
                    showAlert({
                        type: 'warning',
                        title: 'В заказе не останется товаров',
                        message: 'После удаления недоступных товаров в заказе не останется товаров для оплаты.',
                        buttons: [
                            {
                                text: 'Удалить и вернуться к корзине',
                                style: 'primary',
                                icon: 'shopping-cart',
                                onPress: async () => {
                                    setResponding(true);
                                    try {
                                        const deleteResult = await OrderAlternativesApi.respondToChoice(
                                            choiceId,
                                            'ACCEPTED',
                                            removeAlternative.id,
                                            {
                                                selectedAlternativeId: removeAlternative.id,
                                                unavailableProductIds: productsToRemove
                                            }
                                        );
                                        
                                        if (deleteResult.success) {
                                            setIsChoiceProcessed(true);
                                            setIsDeletionRequestSent(true);
                                            navigation.navigate('Main', { 
                                                screen: 'Cart'
                                            });
                                        }
                                    } catch (err) {
                                        console.error('❌ Ошибка удаления:', err);
                                        showError('Ошибка', err.message || 'Не удалось удалить товары');
                                    } finally {
                                        setResponding(false);
                                    }
                                }
                            }
                        ]
                    });
                }
                
                return; // НЕ отправляем запрос на удаление
            }

            // Если товары останутся - удаляем как обычно
            const result = await OrderAlternativesApi.respondToChoice(
                choiceId,
                'ACCEPTED',
                removeAlternative.id,
                {
                    selectedAlternativeId: removeAlternative.id,
                    unavailableProductIds: productsToRemove
                }
            );

            if (result.success) {
                // Помечаем предложение как обработанное и запрос на удаление как отправленный
                setIsChoiceProcessed(true);
                setIsDeletionRequestSent(true);
                
                const orderIdToUse = choiceDetails?.order?.id || orderId;
                const orderNumberToUse = choiceDetails?.order?.orderNumber || choiceDetails?.orderNumber;
                const totalAmountToUse = result.data?.newTotalAmount || result.newTotalAmount || choiceDetails?.order?.totalAmount;
                
                if (!orderIdToUse) {
                    console.error('❌ Ошибка: orderId не найден ни в choiceDetails, ни в route.params');
                    showError('Ошибка', 'Не удалось определить ID заказа для оплаты');
                    setResponding(false);
                    return;
                }
                
                // Переход к оплате оставшихся товаров
                navigation.navigate('PaymentScreen', {
                    orderId: orderIdToUse,
                    orderNumber: orderNumberToUse,
                    totalAmount: totalAmountToUse,
                    usePreauthorization: false,
                    returnScreen: 'MyOrders'
                });
            } else {
                throw new Error(result.error || 'Не удалось удалить товары');
            }
        } catch (err) {
            console.error('❌ Ошибка быстрого удаления:', err);
            
            // Проверяем, не обработано ли уже предложение
            if (err.message && err.message.includes('Предложение уже обработано')) {
                console.log('⚠️ Получена ошибка "Предложение уже обработано", устанавливаем флаг');
                setIsChoiceProcessed(true);
                showError(
                    'Предложение обработано',
                    'Это предложение уже было обработано ранее. Пожалуйста, обновите список заказов.',
                    [
                        {
                            text: 'Вернуться к заказам',
                            style: 'primary',
                            icon: 'arrow-back',
                            onPress: () => {
                                navigation.navigate('MyOrders');
                            }
                        }
                    ]
                );
            } else if (err.isCriticalOperation) {
                // Специальная обработка для критичных операций (истек токен)
                showAlert({
                    type: 'error',
                    title: 'Сессия истекла',
                    message: 'Ваша сессия истекла. Пожалуйста, войдите снова для продолжения оформления заказа.',
                    buttons: [
                        {
                            text: 'Отмена',
                            style: 'cancel'
                        },
                        {
                            text: 'Войти',
                            style: 'primary',
                            icon: 'login',
                            onPress: () => {
                                navigation.navigate('Auth');
                            }
                        }
                    ]
                });
            } else {
                showError('Ошибка', err.message || 'Не удалось удалить товары');
            }
        } finally {
            setResponding(false);
        }
    }, [choiceId, orderId, choiceDetails, selectedProductsToRemove, navigation, showAlert, showError, handleShowAlternativeProducts, isChoiceProcessed, responding, isDeletionRequestSent]);

    /**
     * Подтверждение выбора
     */
    const handleConfirmChoice = useCallback(async () => {
        // Проверяем, не обработано ли уже предложение
        if (isChoiceProcessed) {
            console.log('⚠️ Предложение уже обработано, игнорируем повторный запрос');
            showError('Ошибка', 'Это предложение уже было обработано');
            return;
        }

        // Проверяем, не выполняется ли уже запрос
        if (responding) {
            console.log('⚠️ Запрос уже выполняется, игнорируем повторное нажатие');
            return;
        }

        // Проверяем, что выбран хотя бы один вариант
        if (!selectedAlternativeId) {
            showError('Ошибка', 'Выберите один из предложенных вариантов');
            return;
        }

        // Для SUBSTITUTE альтернатив проверяем, что выбраны товары
        const selectedAlternative = choiceDetails?.alternatives?.find(
            alt => alt.id === selectedAlternativeId
        );

        if (selectedAlternative?.alternativeType === 'SUBSTITUTE' && Object.keys(selectedProducts).length === 0) {
            showError('Ошибка', 'Выберите товары для замены');
            return;
        }

        try {
            setResponding(true);

            console.log('🔍 Отладка выбора альтернативы:', {
                selectedAlternativeId,
                alternativeType: selectedAlternative?.alternativeType,
                selectedProducts: Object.keys(selectedProducts),
                alternatives: choiceDetails?.alternatives?.map(alt => ({
                    id: alt.id,
                    productId: alt.productId,
                    alternativeType: alt.alternativeType
                }))
            });
            
            console.log('🔍 Найденная альтернатива:', selectedAlternative);
            
            // Подготавливаем данные для ответа
            let responseData = {
                selectedAlternativeId: selectedAlternative?.id
            };
            
            if (selectedAlternative?.alternativeType === 'SUBSTITUTE') {
                // Подготавливаем данные для замены товаров
                const substitutedItems = [];
                const unavailableItems = choiceDetails?.unavailableItems || [];
                
                // Если есть выбранные товары в модальном окне
                if (Object.keys(selectedProducts).length > 0) {
                    console.log('🔍 Отладка замены товаров:', {
                        selectedProducts,
                        unavailableItems,
                        availableProducts: availableProducts.map(alt => ({
                            id: alt.id,
                            productId: alt.productId,
                            description: alt.description
                        }))
                    });
                    
                    // Используем выбранные товары из модального окна
                    for (const [alternativeId, productData] of Object.entries(selectedProducts)) {
                        // alternativeId здесь - это ID альтернативы
                        // productData.alternative содержит всю информацию об альтернативе
                        const substituteAlternative = productData.alternative;
                        
                        if (substituteAlternative) {
                            console.log('🔍 Найдена альтернатива:', {
                                alternativeId,
                                substituteAlternative: {
                                    id: substituteAlternative.id,
                                    productId: substituteAlternative.productId,
                                    originalProductId: substituteAlternative.originalProductId,
                                    description: substituteAlternative.description
                                }
                            });
                            
                            // Используем originalProductId из альтернативы
                            if (substituteAlternative.originalProductId) {
                                substitutedItems.push({
                                    originalProductId: substituteAlternative.originalProductId,
                                    newProductId: productData.product.id,
                                    newPrice: productData.product.price,
                                    quantity: productData.quantity
                                });
                                console.log('✅ Добавлена замена:', {
                                    originalProductId: substituteAlternative.originalProductId,
                                    newProductId: productData.product.id,
                                    newPrice: productData.product.price,
                                    quantity: productData.quantity
                                });
                            } else {
                                console.log('❌ У альтернативы нет originalProductId:', substituteAlternative);
                            }
                        } else {
                            console.log('❌ Альтернатива не найдена для alternativeId:', alternativeId);
                        }
                    }
                } else {
                    // Используем старую логику для обратной совместимости
                    const originalProduct = unavailableItems.find(item => 
                        item.productName && selectedAlternative.description.includes(item.productName)
                    );
                    
                    if (originalProduct && selectedAlternative.product) {
                        substitutedItems.push({
                            originalProductId: originalProduct.productId,
                            newProductId: selectedAlternative.product.id,
                            newPrice: selectedAlternative.product.price,
                            quantity: selectedProductQuantity
                        });
                    }
                }
                
                console.log('🔍 Итоговые данные для замены:', {
                    substitutedItemsCount: substitutedItems.length,
                    substitutedItems
                });
                
                if (substitutedItems.length > 0) {
                    responseData.substitutedItems = substitutedItems;
                }
            }
            
            // Для REMOVE_UNAVAILABLE передаем выбранные товары на удаление
            if (selectedAlternative?.alternativeType === 'REMOVE_UNAVAILABLE') {
                if (selectedProductsToRemove.size === 0) {
                    showError('Ошибка', 'Выберите товары для удаления');
                    setResponding(false);
                    return;
                }
                
                // ПРОВЕРЯЕМ ЗАРАНЕЕ: приведет ли удаление к пустому заказу?
                const productsToRemove = Array.from(selectedProductsToRemove);
                // Получаем все товары из заказа (проверяем и orderItems и items)
                const allOrderItems = choiceDetails?.order?.orderItems || choiceDetails?.order?.items || [];
                const currentItemsCount = allOrderItems.length;
                const availableItemsCount = allOrderItems.filter(
                    item => !productsToRemove.includes(item.productId)
                ).length || 0;
                
                const willBeEmpty = availableItemsCount === 0;
                
                console.log('🔍 Проверка перед удалением (handleConfirmChoice):', {
                    currentItemsCount,
                    productsToRemoveCount: productsToRemove.length,
                    availableItemsCount,
                    allOrderItemsCount: allOrderItems.length,
                    allOrderItemsIds: allOrderItems.map(i => i.productId),
                    productsToRemove,
                    willBeEmpty
                });

                // Если заказ станет пустым - НЕ отправляем запрос, спрашиваем что делать
                if (willBeEmpty) {
                    console.log('⚠️ Удаление приведет к пустому заказу - спрашиваем что делать (из handleConfirmChoice)');
                    setResponding(false);
                    setShowConfirmModal(false);
                    
                    // Проверяем, есть ли альтернативные товары для замены или ожидание
                    const hasSubstituteAlternatives = choiceDetails?.alternatives?.some(
                        alt => alt.alternativeType === 'SUBSTITUTE'
                    );
                    const hasWaitStockAlternative = choiceDetails?.alternatives?.some(
                        alt => alt.alternativeType === 'WAIT_STOCK'
                    );
                    
                    if (hasSubstituteAlternatives || hasWaitStockAlternative) {
                        // Есть альтернативы - предлагаем выбрать
                        const buttons = [];
                        
                        if (hasSubstituteAlternatives) {
                            buttons.push({
                                text: 'Выбрать похожие товары',
                                style: 'primary',
                                icon: 'swap-horiz',
                                onPress: () => {
                                    handleShowAlternativeProducts();
                                }
                            });
                        }
                        
                        if (hasWaitStockAlternative) {
                            buttons.push({
                                text: 'Подождать поступления',
                                style: 'primary',
                                icon: 'schedule',
                                onPress: () => {
                                    console.log('🕐 Пользователь выбрал "Подождать поступления" из Alert (handleConfirmChoice)');
                                    const waitStockAlt = choiceDetails?.alternatives?.find(
                                        alt => alt.alternativeType === 'WAIT_STOCK'
                                    );
                                    if (waitStockAlt) {
                                        console.log('✅ Найдена альтернатива WAIT_STOCK:', {
                                            id: waitStockAlt.id,
                                            description: waitStockAlt.description
                                        });
                                        setSelectedAlternativeId(waitStockAlt.id);
                                        setTimeout(() => {
                                            setShowConfirmModal(true);
                                        }, 100);
                                    } else {
                                        console.error('❌ Альтернатива WAIT_STOCK не найдена!');
                                        showError('Ошибка', 'Опция ожидания не найдена');
                                    }
                                }
                            });
                        }
                        
                        // Деструктивное действие в конце
                        buttons.push({
                            text: 'Удалить и вернуться',
                            style: 'destructive',
                            icon: 'delete',
                            onPress: async () => {
                                // Теперь удаляем товары и возвращаемся к корзине
                                setResponding(true);
                                try {
                                    const deleteResult = await OrderAlternativesApi.respondToChoice(
                                        choiceId,
                                        'ACCEPTED',
                                        selectedAlternative.id,
                                        {
                                            selectedAlternativeId: selectedAlternative.id,
                                            unavailableProductIds: productsToRemove
                                        }
                                    );
                                    
                                    if (deleteResult.success) {
                                        setIsChoiceProcessed(true);
                                        setIsDeletionRequestSent(true);
                                        navigation.navigate('Main', { 
                                            screen: 'Cart'
                                        });
                                    }
                                } catch (err) {
                                    console.error('❌ Ошибка удаления:', err);
                                    showError('Ошибка', err.message || 'Не удалось удалить товары');
                                } finally {
                                    setResponding(false);
                                }
                            }
                        });
                        
                        showAlert({
                            type: 'warning',
                            title: 'В заказе не останется товаров',
                            message: `После удаления ${productsToRemove.length} недоступных товаров в заказе не останется товаров для оплаты.\n\nВыберите действие:`,
                            buttons: buttons
                        });
                    } else {
                        // Нет альтернатив - только удаление и возврат к корзине
                        showAlert({
                            type: 'warning',
                            title: 'В заказе не останется товаров',
                            message: 'После удаления недоступных товаров в заказе не останется товаров для оплаты.',
                            buttons: [
                                {
                                    text: 'Удалить и вернуться к корзине',
                                    style: 'primary',
                                    icon: 'shopping-cart',
                                    onPress: async () => {
                                        setResponding(true);
                                        try {
                                            const deleteResult = await OrderAlternativesApi.respondToChoice(
                                                choiceId,
                                                'ACCEPTED',
                                                selectedAlternative.id,
                                                {
                                                    selectedAlternativeId: selectedAlternative.id,
                                                    unavailableProductIds: productsToRemove
                                                }
                                            );
                                            
                                            if (deleteResult.success) {
                                                setIsChoiceProcessed(true);
                                                setIsDeletionRequestSent(true);
                                                navigation.navigate('Main', { 
                                                    screen: 'Cart'
                                                });
                                            }
                                        } catch (err) {
                                            console.error('❌ Ошибка удаления:', err);
                                            showError('Ошибка', err.message || 'Не удалось удалить товары');
                                        } finally {
                                            setResponding(false);
                                        }
                                    }
                                }
                            ]
                        });
                    }
                    
                    return; // НЕ отправляем запрос на удаление
                }
                
                // Если товары останутся - добавляем данные для удаления
                responseData.unavailableProductIds = productsToRemove;
                
                console.log('🗑️ Отладка удаления товаров:', {
                    selectedProductsToRemove: productsToRemove,
                    unavailableItems: choiceDetails?.unavailableItems
                });
            }

            console.log('🔍 Отправляем данные на сервер:', {
                choiceId,
                selectedAlternativeId: selectedAlternative?.id,
                responseData,
                substitutedItems: responseData.substitutedItems?.length || 0,
                unavailableProductIds: responseData.unavailableProductIds?.length || 0
            });

            const result = await OrderAlternativesApi.respondToChoice(
                choiceId,
                'ACCEPTED',
                selectedAlternative?.id,
                responseData
            );

            if (result.success) {
                setShowConfirmModal(false);
                
                // Проверяем, был ли заказ разделен на 2 части (доступные и ожидающие товары)
                if (result.data?.action === 'WAIT_STOCK_SPLIT' && result.data?.splitInfo) {
                    // Помечаем предложение как обработанное
                    setIsChoiceProcessed(true);
                    console.log('🔀 Заказ разделен, переход к оплате обоих заказов', {
                        immediateOrderId: result.data.splitInfo.immediateOrder?.id,
                        waitingOrderId: result.data.splitInfo.waitingOrder?.id
                    });
                    
                    // Переходим к экрану оплаты разделенных заказов
                    navigation.navigate('PaymentScreen', {
                        // Информация о заказе с доступными товарами (сразу в обработку)
                        orderId: result.data.splitInfo.immediateOrder?.id,
                        orderNumber: result.data.splitInfo.immediateOrder?.orderNumber,
                        totalAmount: result.data.splitInfo.immediateOrder?.totalAmount,
                        
                        // Информация о заказе с ожидающими товарами (предавторизация)
                        waitingOrderId: result.data.splitInfo.waitingOrder?.id,
                        waitingOrderNumber: result.data.splitInfo.waitingOrder?.orderNumber,
                        waitingOrderAmount: result.data.splitInfo.waitingOrder?.totalAmount,
                        
                        // Флаг, что это разделенный заказ
                        isSplitOrder: true,
                        returnScreen: 'MyOrders'
                    });
                } else if (result.data?.action === 'SUBSTITUTE') {
                    // Помечаем предложение как обработанное
                    setIsChoiceProcessed(true);
                    
                    // Клиент выбрал замену товаров - переходим к оплате (обычная оплата, БЕЗ предавторизации)
                    console.log('🔄 Товары заменены, переход к оплате (обычная оплата)', {
                        orderId: choiceDetails?.order?.id,
                        newTotalAmount: result.data?.newTotalAmount || result.newTotalAmount,
                        substitutedItems: result.data?.substitutedItems
                    });
                    
                    // Перезагружаем корзину и ждем завершения, чтобы отобразить замененные товары
                    console.log('🔄 Начинаем перезагрузку корзины после замены товаров...');
                    try {
                        const cartData = await dispatch(fetchCart(true)).unwrap();
                        console.log('✅ Корзина успешно перезагружена после замены товаров', {
                            itemsCount: cartData?.items?.length || 0,
                            items: cartData?.items?.map(item => ({
                                productId: item.productId || item.product?.id,
                                productName: item.product?.name,
                                quantity: item.quantity
                            }))
                        });
                    } catch (cartError) {
                        console.error('❌ Ошибка перезагрузки корзины:', cartError);
                    }
                    
                    // Небольшая задержка для стабилизации состояния
                    await new Promise(resolve => setTimeout(resolve, 500));
                    
                    // Подсчитываем количество штук и коробов для передачи
                    const itemsCount = result.data?.newItemsCount || result.newItemsCount || getTotalItemsCount();
                    const boxesCount = getTotalBoxesCount();
                    
                    console.log('📊 Передаем данные в PaymentScreen:', {
                        itemsCount,
                        boxesCount,
                        newItemsCountFromData: result.data?.newItemsCount,
                        newItemsCountFromResult: result.newItemsCount
                    });
                    
                    navigation.navigate('PaymentScreen', {
                        orderId: choiceDetails?.order?.id,
                        orderNumber: choiceDetails?.order?.orderNumber,
                        totalAmount: result.data?.newTotalAmount || result.newTotalAmount || choiceDetails?.order?.totalAmount,
                        itemsCount: itemsCount,
                        boxesCount: boxesCount,
                        usePreauthorization: false, // Товары доступны - обычная оплата
                        returnScreen: 'MyOrders'
                    });
                } else if (result.data?.action === 'REMOVE_UNAVAILABLE') {
                    // Клиент удалил недоступные товары - переходим к оплате
                    const orderIdToUse = choiceDetails?.order?.id || orderId;
                    const orderNumberToUse = choiceDetails?.order?.orderNumber || choiceDetails?.orderNumber;
                    const totalAmountToUse = result.data?.newTotalAmount || result.newTotalAmount || choiceDetails?.order?.totalAmount;
                    const itemsCountToUse = result.data?.newItemsCount || result.newItemsCount || 0;
                    
                    console.log('🗑️ Недоступные товары удалены', {
                        orderId: orderIdToUse,
                        orderNumber: orderNumberToUse,
                        newTotalAmount: totalAmountToUse,
                        itemsCount: itemsCountToUse,
                        choiceDetails: {
                            hasOrder: !!choiceDetails?.order,
                            orderId: choiceDetails?.order?.id,
                            orderNumber: choiceDetails?.order?.orderNumber
                        },
                        routeParams: {
                            orderId,
                            choiceId
                        }
                    });
                    
                    // Проверяем, остались ли товары в заказе
                    if (!totalAmountToUse || totalAmountToUse <= 0 || itemsCountToUse <= 0) {
                        console.log('⚠️ В заказе не осталось товаров для оплаты');
                        
                        // Проверяем, есть ли альтернативные товары для замены
                        const hasSubstituteAlternatives = choiceDetails?.alternatives?.some(
                            alt => alt.alternativeType === 'SUBSTITUTE'
                        );
                        
                        if (hasSubstituteAlternatives) {
                            // НЕ помечаем как обработанное - даем клиенту выбрать альтернативы
                            // НО помечаем что запрос на удаление уже отправлен
                            setIsDeletionRequestSent(true);
                            // Предлагаем выбрать товары на замену
                            showAlert({
                                type: 'warning',
                                title: 'Заказ пуст',
                                message: 'После удаления недоступных товаров в заказе не осталось товаров для оплаты. Хотите выбрать похожие товары на замену из ближайшего склада?',
                                buttons: [
                                    {
                                        text: 'Выбрать похожие товары',
                                        style: 'primary',
                                        icon: 'swap-horiz',
                                        onPress: () => {
                                            handleShowAlternativeProducts();
                                        }
                                    },
                                    {
                                        text: 'Вернуться к корзине',
                                        style: 'cancel',
                                        icon: 'shopping-cart',
                                        onPress: () => {
                                            navigation.navigate('Main', { 
                                                screen: 'Cart'
                                            });
                                        }
                                    }
                                ]
                            });
                        } else {
                            // Альтернатив нет, помечаем как обработанное и возвращаемся к корзине
                            setIsChoiceProcessed(true);
                            showAlert({
                                type: 'warning',
                                title: 'Заказ пуст',
                                message: 'После удаления недоступных товаров в заказе не осталось товаров для оплаты. Вернитесь к корзине для повторного оформления заказа.',
                                buttons: [
                                    {
                                        text: 'Вернуться к корзине',
                                        style: 'primary',
                                        icon: 'shopping-cart',
                                        onPress: () => {
                                            navigation.navigate('Main', { 
                                                screen: 'Cart'
                                            });
                                        }
                                    }
                                ]
                            });
                        }
                        return;
                    }
                    
                    // Помечаем предложение как обработанное только если есть товары для оплаты
                    setIsChoiceProcessed(true);
                    
                    if (!orderIdToUse) {
                        console.error('❌ Ошибка: orderId не найден ни в choiceDetails, ни в route.params');
                        showError('Ошибка', 'Не удалось определить ID заказа для оплаты');
                        return;
                    }
                    
                    // Подсчитываем коробы для передачи
                    const boxesCountToUse = getTotalBoxesCount();
                    
                    navigation.navigate('PaymentScreen', {
                        orderId: orderIdToUse,
                        orderNumber: orderNumberToUse,
                        totalAmount: totalAmountToUse,
                        itemsCount: itemsCountToUse,
                        boxesCount: boxesCountToUse,
                        usePreauthorization: false, // Товары доступны - обычная оплата
                        returnScreen: 'MyOrders'
                    });
                } else {
                    // Помечаем предложение как обработанное
                    setIsChoiceProcessed(true);
                    
                    // Подсчитываем количество штук и коробов из заказа
                    const fallbackItemsCount = getTotalItemsCount();
                    const fallbackBoxesCount = getTotalBoxesCount();
                    
                    console.log('📊 Подсчет количества товаров для OrderSuccess:', {
                        newItemsCountFromData: result.data?.newItemsCount,
                        newItemsCountFromResult: result.newItemsCount,
                        fallbackItemsCount,
                        fallbackBoxesCount,
                        orderItemsLength: choiceDetails?.order?.orderItems?.length || 0,
                        itemsLength: choiceDetails?.order?.items?.length || 0
                    });
                    
                    // Обычный флоу (например, отмена заказа) - переходим к экрану успешного заказа
                    navigation.navigate('OrderSuccess', {
                        orderNumber: choiceDetails?.order?.orderNumber || 'N/A',
                        totalAmount: result.data?.newTotalAmount || result.newTotalAmount || choiceDetails?.order?.totalAmount || 0,
                        deliveryDate: choiceDetails?.order?.expectedDeliveryDate || new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
                        itemsCount: result.data?.newItemsCount || result.newItemsCount || fallbackItemsCount,
                        boxesCount: fallbackBoxesCount,
                        orderId: choiceDetails?.order?.id,
                        isChoiceResult: true,
                        choiceMessage: result.data?.message || result.message || 'Ваш выбор успешно обработан'
                    });
                }
            } else {
                throw new Error(result.error);
            }
        } catch (err) {
            console.error('❌ Ошибка подтверждения выбора:', err);
            
            // Проверяем, не обработано ли уже предложение
            if (err.message && err.message.includes('Предложение уже обработано')) {
                console.log('⚠️ Получена ошибка "Предложение уже обработано", устанавливаем флаг');
                setIsChoiceProcessed(true);
                showError(
                    'Предложение обработано',
                    'Это предложение уже было обработано ранее. Пожалуйста, обновите список заказов.',
                    [
                        {
                            text: 'Вернуться к заказам',
                            style: 'primary',
                            icon: 'arrow-back',
                            onPress: () => {
                                navigation.navigate('MyOrders');
                            }
                        }
                    ]
                );
            } else if (err.isCriticalOperation) {
                // Специальная обработка для критичных операций (истек токен)
                showAlert({
                    type: 'error',
                    title: 'Сессия истекла',
                    message: 'Ваша сессия истекла. Пожалуйста, войдите снова для продолжения оформления заказа.',
                    buttons: [
                        {
                            text: 'Отмена',
                            style: 'cancel'
                        },
                        {
                            text: 'Войти',
                            style: 'primary',
                            icon: 'login',
                            onPress: () => {
                                navigation.navigate('Auth');
                            }
                        }
                    ]
                });
            } else {
                showError('Ошибка', err.message || 'Не удалось обработать ваш выбор');
            }
        } finally {
            setResponding(false);
        }
    }, [choiceId, orderId, choiceDetails, selectedProducts, selectedProductsToRemove, dispatch, navigation, showAlert, showError, handleShowAlternativeProducts, isChoiceProcessed, responding, selectedAlternativeId]);

    /**
     * Открытие модального окна с альтернативными товарами
     */
    const handleShowAlternativeProducts = useCallback(() => {
        // Собираем все альтернативы типа SUBSTITUTE
        const substituteAlternatives = choiceDetails?.alternatives?.filter(
            alt => alt.alternativeType === 'SUBSTITUTE'
        ) || [];
        
        setAvailableProducts(substituteAlternatives);
        setShowProductsModal(true);
    }, [choiceDetails]);

    /**
     * Получение названия склада для похожих товаров
     */
    const getWarehouseNameForSubstitutes = useCallback(() => {
        // Сначала пытаемся получить название из альтернатив SUBSTITUTE
        const substituteAlternative = choiceDetails?.alternatives?.find(
            alt => alt.alternativeType === 'SUBSTITUTE' && alt.warehouse?.name
        );
        
        if (substituteAlternative?.warehouse?.name) {
            return substituteAlternative.warehouse.name;
        }
        
        // Если не найдено, используем склад заказа
        if (choiceDetails?.order?.warehouse?.name) {
            return choiceDetails.order.warehouse.name;
        }
        
        // Fallback
        return 'ближайшем';
    }, [choiceDetails]);

    /**
     * Выбор альтернативного товара
     */
    const handleSelectProduct = useCallback((product) => {
        const productId = product.id;
        setSelectedProducts(prev => {
            const newSelected = { ...prev };
            if (newSelected[productId]) {
                // Товар уже выбран, увеличиваем количество
                newSelected[productId].quantity += 1;
            } else {
                // Новый товар, добавляем с количеством 1
                newSelected[productId] = {
                    product: product,
                    quantity: 1
                };
            }
            return newSelected;
        });
    }, []);

    const handleToggleProduct = useCallback((alternative) => {
        const alternativeId = alternative.id; // Используем ID альтернативы
        setSelectedProducts(prev => {
            const newSelected = { ...prev };
            if (newSelected[alternativeId]) {
                // Товар уже выбран, удаляем его
                delete newSelected[alternativeId];
            } else {
                // Новый товар, добавляем с количеством 1
                newSelected[alternativeId] = {
                    product: alternative.product,
                    quantity: 1,
                    alternative: alternative // Сохраняем всю альтернативу
                };
            }

            // Автоматически устанавливаем selectedAlternativeId для первого выбранного товара
            const firstSelectedId = Object.keys(newSelected)[0];
            if (firstSelectedId) {
                setSelectedAlternativeId(parseInt(firstSelectedId));
            } else {
                setSelectedAlternativeId(null);
            }

            return newSelected;
        });
    }, []);
    
    const handleConfirmProductSelection = useCallback(() => {
        // Устанавливаем selectedAlternativeId для первого выбранного товара
        // Это нужно для совместимости с существующей логикой
        const firstSelectedProductId = Object.keys(selectedProducts)[0];
        if (firstSelectedProductId) {
            setSelectedAlternativeId(parseInt(firstSelectedProductId));
        }
        setShowProductsModal(false);
    }, [selectedProducts]);

    const handleUpdateProductQuantity = useCallback((alternativeId, newQuantity) => {
        if (newQuantity <= 0) {
            // Удаляем товар если количество 0 или меньше
            setSelectedProducts(prev => {
                const newSelected = { ...prev };
                delete newSelected[alternativeId];
                return newSelected;
            });
        } else {
            // Обновляем количество
            setSelectedProducts(prev => ({
                ...prev,
                [alternativeId]: {
                    ...prev[alternativeId],
                    quantity: newQuantity
                }
            }));
        }
    }, []);

    const handleRemoveProduct = useCallback((alternativeId) => {
        setSelectedProducts(prev => {
            const newSelected = { ...prev };
            delete newSelected[alternativeId];
            return newSelected;
        });
    }, []);

    /**
     * Отклонение предложения
     */
    const handleRejectChoice = useCallback(async () => {
        showConfirm(
            'Отклонить предложение',
            'Вы уверены, что хотите отклонить все предложенные варианты? Заказ будет отменен.',
            async () => {
                try {
                    setResponding(true);

                    const result = await OrderAlternativesApi.respondToChoice(
                        choiceId,
                        'REJECTED'
                    );

                    if (result.success) {
                        showAlert({
                            type: 'info',
                            title: 'Заказ отменен',
                            message: 'Заказ был отменен по вашему выбору',
                            buttons: [
                                { 
                                    text: 'OK',
                                    style: 'primary',
                                    onPress: () => navigation.navigate('MyOrders') 
                                }
                            ]
                        });
                    } else {
                        throw new Error(result.error);
                    }
                } catch (err) {
                    console.error('❌ Ошибка отклонения предложения:', err);
                    showError('Ошибка', err.message || 'Не удалось отклонить предложение');
                } finally {
                    setResponding(false);
                }
            }
        );
    }, [choiceId, showConfirm, showAlert, showError, navigation]);


    // Рендер карточки альтернативы
    const renderAlternative = (alternative) => (
        <AlternativeCard
            key={alternative.id}
            alternative={alternative}
            isSelected={selectedAlternativeId === alternative.id}
            isDisabled={alternative.alternativeType === 'REMOVE_UNAVAILABLE' && isDeletionRequestSent}
            colors={colors}
            styles={styles}
            onSelect={handleAlternativeSelect}
            onDisabledPress={() => showError('Товары уже удалены', 'Недоступные товары уже были удалены из заказа. Выберите другую альтернативу.')}
        />
    );
    // Состояние загрузки
    if (loading) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                <StatusBar barStyle={colors.statusBarStyle} />
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={colors.primary} />
                    <Text style={styles.loadingText}>Загрузка предложений...</Text>
                </View>
            </SafeAreaView>
        );
    }

    // Состояние ошибки
    if (error) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                <StatusBar barStyle={colors.statusBarStyle} />
                <View style={styles.errorContainer}>
                    <Icon name="error-outline" size={80} color={colors.error} />
                    <Text style={styles.errorTitle}>Ошибка загрузки</Text>
                    <Text style={styles.errorText}>{error}</Text>
                    <TouchableOpacity
                        style={styles.retryButton}
                        onPress={loadChoiceDetails}
                    >
                        <Icon name="refresh" size={20} color={colors.textInverse} />
                        <Text style={styles.retryButtonText}>Попробовать снова</Text>
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        );
    }

    // Состояние истекшего предложения
    if (isExpired) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
                <StatusBar barStyle={colors.statusBarStyle} />
                <View style={styles.expiredContainer}>
                    <Icon name="access-time" size={80} color={colors.warning} />
                    <Text style={styles.expiredTitle}>Время выбора истекло</Text>
                    <Text style={styles.expiredText}>
                        К сожалению, время для ответа на это предложение истекло. 
                        Заказ был автоматически отменен.
                    </Text>
                    <TouchableOpacity
                        style={styles.backButton}
                        onPress={() => navigation.goBack()}
                    >
                        <Text style={styles.backButtonText}>Вернуться к заказам</Text>
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        );
    }

    // Основной рендер
    return (
        <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
            <StatusBar barStyle={colors.statusBarStyle} />
            
            {/* Заголовок */}
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.headerBackButton}
                    onPress={() => navigation.goBack()}
                >
                    <Icon name="arrow-back" size={24} color={colors.textPrimary} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Выберите вариант</Text>
                <View style={styles.headerPlaceholder} />
            </View>

            <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
                {choiceDetails && (
                    <>
                        {/* Информация о проблеме */}
                        <View style={styles.problemSection}>
                            <View style={styles.problemHeader}>
                                <Icon name="info-outline" size={24} color={colors.warning} />
                                <Text style={styles.problemTitle}>
                                    {CHOICE_TYPE_LABELS[choiceDetails?.choiceType] || 'Требуется ваш выбор'}
                                </Text>
                            </View>
                            <Text style={styles.problemDescription}>
                                {choiceDetails?.description}
                            </Text>
                            
                            {/* Карточки недоступных товаров */}
                            {choiceDetails.unavailableItems && choiceDetails.unavailableItems.length > 0 ? (
                                <View style={styles.unavailableProductsContainer}>
                                    <View style={styles.unavailableProductsHeader}>
                                        <Icon name="inventory-2" size={18} color={colors.warning} />
                                        <Text style={styles.unavailableProductsTitle}>
                                            Недоступные товары ({choiceDetails.unavailableItems.length}):
                                        </Text>
                                    </View>
                                    {choiceDetails.unavailableItems.map((item, index) => {
                                        const productImage = item.productImage ? getProductImage(item.productImage) : null;
                                        const isSelectedForRemoval = selectedProductsToRemove.has(item.productId);
                                        
                                        return (
                                            <TouchableOpacity 
                                                key={index} 
                                                style={[
                                                    styles.unavailableProductCard,
                                                    isSelectedForRemoval && styles.unavailableProductCardSelected
                                                ]}
                                                onPress={() => {
                                                    handleToggleProductToRemove(item.productId);
                                                    // Автоматически выбираем альтернативу REMOVE_UNAVAILABLE (с флагом autoSelect=true)
                                                    const removeAlternative = choiceDetails?.alternatives?.find(
                                                        alt => alt.alternativeType === 'REMOVE_UNAVAILABLE'
                                                    );
                                                    if (removeAlternative && selectedAlternativeId !== removeAlternative.id) {
                                                        handleAlternativeSelect(removeAlternative.id, true);
                                                    }
                                                }}
                                                activeOpacity={0.7}
                                            >
                                                <View style={[
                                                    styles.productCheckbox,
                                                    isSelectedForRemoval && styles.productCheckboxSelected
                                                ]}>
                                                    {isSelectedForRemoval && (
                                                        <Icon name="check" size={16} color={colors.textInverse} />
                                                    )}
                                                </View>
                                                
                                                <View style={styles.productImageContainer}>
                                                    {productImage ? (
                                                        <Image 
                                                            source={productImage}
                                                            style={styles.productImage}
                                                            resizeMode="cover"
                                                            onError={() => console.log('Error loading product image')}
                                                        />
                                                    ) : (
                                                        <View style={[styles.productImage, styles.placeholderContainer]}>
                                                            <Icon name="image" size={24} color={colors.textTertiary} />
                                                        </View>
                                                    )}
                                                </View>
                                                
                                                <View style={styles.productDetails}>
                                                    <View style={styles.productInfo}>
                                                        <View style={styles.productNameContainer}>
                                                            <Icon name="shopping-cart" size={12} color={colors.textSecondary} style={{ marginTop: 2, flexShrink: 0 }} />
                                                            <Text style={styles.productName} numberOfLines={2} ellipsizeMode="tail">
                                                                {item.productName}
                                                            </Text>
                                                        </View>
                                                        
                                                        {item.quantity && (
                                                            <View style={styles.productQuantityContainer}>
                                                                <Text style={styles.productQuantityLabel}>Количество:</Text>
                                                                <Text style={styles.productQuantityValue}>
                                                                    {item.quantity} коробок
                                                                </Text>
                                                            </View>
                                                        )}
                                                        
                                                        {item.productPrice && (
                                                            <View style={styles.productPriceContainer}>
                                                                <Text style={styles.productPriceLabel}>Цена за коробку:</Text>
                                                                <Text style={styles.productPrice}>
                                                                    {formatAmount(item.productPrice)}
                                                                </Text>
                                                            </View>
                                                        )}
                                                    </View>
                                                </View>
                                            </TouchableOpacity>
                                        );
                                    })}
                                    
                                    {/* Подсказка о выборе товаров */}
                                    <View style={styles.removeHintContainer}>
                                        <Icon name="info" size={16} color={colors.primary} />
                                        <Text style={styles.removeHintText}>
                                            💡 Нажмите на товар, чтобы выбрать/отменить его для удаления из заказа.
                                            {selectedProductsToRemove.size > 0 && (
                                                ` Выбрано: ${selectedProductsToRemove.size} из ${choiceDetails.unavailableItems.length}`
                                            )}
                                        </Text>
                                    </View>
                                    
                                    {/* Подсказка о товарах на замену */}
                                    {choiceDetails?.alternatives?.some(alt => alt.alternativeType === 'SUBSTITUTE') && (
                                        <View style={styles.substituteHintContainer}>
                                            <Icon name="swap-horiz" size={16} color={colors.success} />
                                            <Text style={styles.substituteHintText}>
                                                ✨ Доступны похожие товары на замену из ближайшего склада "{getWarehouseNameForSubstitutes()}"
                                            </Text>
                                        </View>
                                    )}
                                    
                                    {/* Кнопка быстрого удаления и продолжения */}
                                    <TouchableOpacity
                                        style={[
                                            styles.quickRemoveButton,
                                            (responding || isChoiceProcessed || isDeletionRequestSent) && styles.quickRemoveButtonDisabled
                                        ]}
                                        onPress={handleQuickRemoveAndContinue}
                                        disabled={responding || isChoiceProcessed || isDeletionRequestSent}
                                        activeOpacity={0.8}
                                    >
                                        {responding ? (
                                            <ActivityIndicator color={colors.textInverse} size="small" />
                                        ) : (
                                            <>
                                                <Icon name="delete-outline" size={20} color={colors.textInverse} />
                                                <Text style={styles.quickRemoveButtonText}>
                                                    {isChoiceProcessed ? 'Предложение обработано' :
                                                     isDeletionRequestSent ? 'Товары удалены - выберите замену' :
                                                     selectedProductsToRemove.size > 0 
                                                        ? `Удалить выбранные (${selectedProductsToRemove.size}) и продолжить`
                                                        : 'Удалить все недоступные и продолжить'
                                                    }
                                                </Text>
                                            </>
                                        )}
                                    </TouchableOpacity>
                                </View>
                            ) : null}
                            
                            {/* Информация о заказе */}
                            {choiceDetails?.order && (
                                <View style={styles.orderInfo}>
                                    <Text style={styles.orderInfoLabel}>Заказ:</Text>
                                    <Text style={styles.orderInfoText}>
                                        {formatOrderNumber(choiceDetails?.order?.orderNumber)} на сумму{' '}
                                        {formatAmount(choiceDetails?.order?.totalAmount)}
                                    </Text>
                                </View>
                            )}

                            {/* Таймер */}
                            {timeLeft > 0 && (
                                <View style={styles.timerContainer}>
                                    <Icon name="schedule" size={16} color={colors.warning} />
                                    <Text style={styles.timerText}>
                                        Время на выбор: {hoursLeft}ч {minutesLeft}мин
                                    </Text>
                                </View>
                            )}
                        </View>

                        {/* Варианты выбора */}
                        <View style={styles.alternativesSection}>
                            <Text style={styles.alternativesTitle}>Доступные варианты:</Text>
                            
                            {/* 1. Кнопка для просмотра альтернативных товаров (SUBSTITUTE) - ПЕРВАЯ */}
                            {choiceDetails?.alternatives?.some(alt => alt.alternativeType === 'SUBSTITUTE') && (
                                <TouchableOpacity
                                    style={styles.viewProductsButton}
                                    onPress={handleShowAlternativeProducts}
                                    activeOpacity={0.8}
                                >
                                    <Icon name="swap-horiz" size={24} color={colors.primary} />
                                    <View style={styles.viewProductsInfo}>
                                        <Text style={styles.viewProductsTitle}>
                                            Выбрать товары для замены
                                        </Text>
                                        <Text style={styles.viewProductsSubtitle}>
                                            Доступны на складе "{getWarehouseNameForSubstitutes()}"
                                        </Text>
                                    </View>
                                    <Icon name="chevron-right" size={24} color={colors.primary} />
                                </TouchableOpacity>
                            )}
                            
                            {/* 2. Подождать поступления товара (WAIT_STOCK) */}
                            {choiceDetails?.alternatives?.filter(alt => alt.alternativeType === 'WAIT_STOCK').map(renderAlternative)}
                            
                            {/* 3. Убрать недоступные товары (REMOVE_UNAVAILABLE) */}
                            {choiceDetails?.alternatives?.filter(alt => alt.alternativeType === 'REMOVE_UNAVAILABLE').map(renderAlternative)}
                            
                            {/* 4. Отменить заказ (CANCEL_ORDER) */}
                            {choiceDetails?.alternatives?.filter(alt => alt.alternativeType === 'CANCEL_ORDER').map(renderAlternative)}
                        </View>

                        {/* Кнопки действий */}
                        <View style={styles.actionsSection}>
                            <TouchableOpacity
                                style={[
                                    styles.confirmButton,
                                    (!selectedAlternativeId || responding || isChoiceProcessed) && styles.confirmButtonDisabled
                                ]}
                                onPress={() => setShowConfirmModal(true)}
                                disabled={!selectedAlternativeId || responding || isChoiceProcessed}
                            >
                                {responding ? (
                                    <ActivityIndicator color={colors.textInverse} size="small" />
                                ) : (
                                    <>
                                        <Icon name="check" size={20} color={colors.textInverse} />
                                        <Text style={styles.confirmButtonText}>
                                            {isChoiceProcessed ? 'Предложение обработано' : 'Подтвердить выбор'}
                                        </Text>
                                    </>
                                )}
                            </TouchableOpacity>
                        </View>
                    </>
                )}
            </ScrollView>

            <ChoiceConfirmModal
                visible={showConfirmModal}
                onClose={() => setShowConfirmModal(false)}
                onConfirm={handleConfirmChoice}
                responding={responding}
                choiceDetails={choiceDetails}
                selectedAlternativeId={selectedAlternativeId}
                selectedProducts={selectedProducts}
                colors={colors}
                styles={styles}
            />

            {/* Модальное окно выбора альтернативных товаров */}
            <Modal
                visible={showProductsModal}
                animationType="slide"
                transparent={true}
                onRequestClose={() => setShowProductsModal(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalContent, styles.productsModalContent]}>
                        <View style={styles.productsModalHeader}>
                            <Text style={styles.productsModalTitle}>Похожие товары</Text>
                            <TouchableOpacity
                                style={styles.closeModalButton}
                                onPress={() => setShowProductsModal(false)}
                            >
                                <Icon name="close" size={24} color={colors.textSecondary} />
                            </TouchableOpacity>
                        </View>
                        
                        <Text style={styles.productsModalSubtitle}>
                            Выберите товар-заменитель из доступных на складе "{getWarehouseNameForSubstitutes()}"
                        </Text>

                        <ScrollView 
                            style={styles.productsScrollView}
                            showsVerticalScrollIndicator={false}
                        >
                            {/* Отображение выбранных товаров */}
                            {Object.keys(selectedProducts).length > 0 && (
                                <View style={styles.selectedProductsContainer}>
                                    <Text style={styles.selectedProductsTitle}>Выбранные товары:</Text>
                                    {Object.entries(selectedProducts).map(([alternativeId, productData]) => (
                                        <View key={alternativeId} style={styles.selectedProductItem}>
                                            <View style={styles.selectedProductInfo}>
                                                <Text style={styles.selectedProductName}>{productData.product.name}</Text>
                                                <Text style={styles.selectedProductPrice}>
                                                    {new Intl.NumberFormat('ru-RU', {
                                                        style: 'currency',
                                                        currency: 'RUB'
                                                    }).format(productData.product.price)} × {productData.quantity} = {new Intl.NumberFormat('ru-RU', {
                                                        style: 'currency',
                                                        currency: 'RUB'
                                                    }).format(productData.product.price * productData.quantity)}
                                                </Text>
                                            </View>
                                            <View style={styles.selectedProductActions}>
                                                <TouchableOpacity
                                                    style={styles.quantityButton}
                                                    onPress={() => handleUpdateProductQuantity(alternativeId, productData.quantity - 1)}
                                                >
                                                    <Icon name="remove" size={16} color={colors.primary} />
                                                </TouchableOpacity>
                                                <Text style={styles.selectedProductQuantity}>{productData.quantity}</Text>
                                                <TouchableOpacity
                                                    style={styles.quantityButton}
                                                    onPress={() => handleUpdateProductQuantity(alternativeId, productData.quantity + 1)}
                                                >
                                                    <Icon name="add" size={16} color={colors.primary} />
                                                </TouchableOpacity>
                                                <TouchableOpacity
                                                    style={styles.removeProductButton}
                                                    onPress={() => handleRemoveProduct(alternativeId)}
                                                >
                                                    <Icon name="close" size={16} color={colors.error} />
                                                </TouchableOpacity>
                                            </View>
                                        </View>
                                    ))}
                                </View>
                            )}

                            {availableProducts.map((alternative) => {
                                const isSelected = selectedProducts[alternative.id] !== undefined;
                                const selectedQuantity = selectedProducts[alternative.id]?.quantity || 0;
                                
                                // Рассчитываем разницу в цене между заменяемым и новым товаром
                                const originalProductPrice = choiceDetails?.unavailableItems?.find(
                                    item => item.productId === alternative.productId
                                )?.productPrice || 0;
                                const newProductPrice = alternative.product?.price || 0;
                                const priceDifference = newProductPrice - originalProductPrice;
                                const additionalCost = formatAdditionalCost(priceDifference);
                                
                                // Получаем изображение товара
                                const productImage = alternative.product?.images?.[0] || 
                                                   alternative.product?.image || 
                                                   alternative.product?.imageUrl;
                                const productImageUri = productImage ? getProductImage(productImage) : null;
                                
                                return (
                                    <View
                                        key={alternative.id}
                                        style={[
                                            styles.substituteProductCard,
                                            isSelected && styles.substituteProductCardSelected
                                        ]}
                                    >
                                        <TouchableOpacity
                                            style={styles.substituteProductCardContent}
                                            onPress={() => handleToggleProduct(alternative)}
                                            activeOpacity={0.8}
                                        >
                                            <View style={styles.substituteProductImageContainer}>
                                                {productImageUri ? (
                                                    <Image 
                                                        source={productImageUri}
                                                        style={styles.substituteProductImage}
                                                        resizeMode="cover"
                                                        onError={() => console.log('Error loading substitute product image')}
                                                    />
                                                ) : (
                                                    <View style={[styles.substituteProductImage, styles.substitutePlaceholderContainer]}>
                                                        <Icon name="shopping-basket" size={24} color={colors.primary} />
                                                    </View>
                                                )}
                                                {isSelected && selectedQuantity > 0 && (
                                                    <View style={styles.substituteQuantityBadge}>
                                                        <Text style={styles.substituteQuantityBadgeText}>{selectedQuantity}</Text>
                                                    </View>
                                                )}
                                            </View>
                                            
                                            <View style={styles.substituteProductCardInfo}>
                                                <View style={styles.substituteProductCardTitleContainer}>
                                                    <Text style={styles.substituteProductCardTitle}>
                                                        {alternative.product?.name || alternative.description}
                                                    </Text>
                                                </View>
                                                
                                                <View style={styles.substituteProductPriceContainer}>
                                                    <Text style={styles.substituteProductPriceLabel}>
                                                        Цена за коробку:
                                                    </Text>
                                                    <Text style={styles.substituteProductPrice}>
                                                        {formatAmount(alternative.product?.price || 0)}
                                                    </Text>
                                                </View>
                                                
                                                {additionalCost && (
                                                    <View style={styles.substituteProductPriceContainer}>
                                                        <Text style={styles.substituteProductPriceLabel}>
                                                            Разница в цене:
                                                        </Text>
                                                        <Text style={[
                                                            styles.substituteProductPrice,
                                                            { color: priceDifference > 0 ? colors.error : colors.success }
                                                        ]}>
                                                            {additionalCost}
                                                        </Text>
                                                    </View>
                                                )}
                                                
                                                {isSelected && selectedQuantity > 0 && (
                                                    <View style={styles.substituteProductPriceContainer}>
                                                        <Text style={styles.substituteProductPriceLabel}>
                                                            Итого за {selectedQuantity} коробок:
                                                        </Text>
                                                        <Text style={[styles.substituteProductPrice, { color: colors.primary, fontWeight: '700' }]}>
                                                            {formatAmount((alternative.product?.price || 0) * selectedQuantity)}
                                                        </Text>
                                                    </View>
                                                )}
                                                
                                                {alternative.estimatedDate && (
                                                    <View style={styles.substituteProductDateContainer}>
                                                        <Icon name="access-time" size={14} color={colors.textSecondary} />
                                                        <Text style={styles.substituteProductDate}>
                                                            Готов к выдаче: {formatEstimatedDate(alternative.estimatedDate)}
                                                        </Text>
                                                    </View>
                                                )}
                                            </View>
                                            
                                            <View style={[
                                                styles.substituteProductRadioButton,
                                                isSelected && styles.substituteProductRadioButtonSelected
                                            ]}>
                                                {isSelected && (
                                                    <View style={styles.substituteProductRadioDot} />
                                                )}
                                            </View>
                                        </TouchableOpacity>
                                        
                                        {/* Селектор количества для товара */}
                                        <View style={styles.quantitySelector}>
                                            <Text style={styles.quantityLabel}>Количество коробок:</Text>
                                            <View style={styles.quantityControls}>
                                                <TouchableOpacity
                                                    style={[styles.quantityButton, !isSelected && styles.quantityButtonDisabled]}
                                                    onPress={() => {
                                                        if (isSelected) {
                                                            handleUpdateProductQuantity(alternative.id, Math.max(0, selectedQuantity - 1));
                                                        }
                                                    }}
                                                    disabled={!isSelected || selectedQuantity <= 0}
                                                >
                                                    <Icon 
                                                        name="remove" 
                                                        size={20} 
                                                        color={!isSelected || selectedQuantity <= 0 ? colors.textTertiary : colors.primary} 
                                                    />
                                                </TouchableOpacity>
                                                
                                                <Text style={[styles.quantityValue, !isSelected && styles.quantityValueDisabled]}>
                                                    {selectedQuantity}
                                                </Text>
                                                
                                                <TouchableOpacity
                                                    style={[styles.quantityButton, !isSelected && styles.quantityButtonDisabled]}
                                                    onPress={() => {
                                                        if (isSelected) {
                                                            handleUpdateProductQuantity(alternative.id, selectedQuantity + 1);
                                                        }
                                                    }}
                                                    disabled={!isSelected}
                                                >
                                                    <Icon 
                                                        name="add" 
                                                        size={20} 
                                                        color={!isSelected ? colors.textTertiary : colors.primary} 
                                                    />
                                                </TouchableOpacity>
                                            </View>
                                            
                                            <Text style={[styles.quantityPrice, !isSelected && styles.quantityPriceDisabled]}>
                                                Итого: {new Intl.NumberFormat('ru-RU', {
                                                    style: 'currency',
                                                    currency: 'RUB'
                                                }).format(alternative.product?.price * selectedQuantity || 0)}
                                            </Text>
                                        </View>
                                    </View>
                                );
                            })}
                        </ScrollView>

                        <View style={styles.productsModalActions}>
                            <TouchableOpacity
                                style={styles.productsModalCloseButton}
                                onPress={() => setShowProductsModal(false)}
                            >
                                <Text style={styles.productsModalCloseText}>Закрыть</Text>
                            </TouchableOpacity>
                            
                            {Object.keys(selectedProducts).length > 0 && (
                                <TouchableOpacity
                                    style={styles.productsModalConfirmButton}
                                    onPress={handleConfirmProductSelection}
                                >
                                    <Text style={styles.productsModalConfirmText}>
                                        Подтвердить выбор
                                    </Text>
                                    <Text style={styles.productsModalConfirmSubtext}>
                                        {Object.keys(selectedProducts).length} товар(ов) • {new Intl.NumberFormat('ru-RU', {
                                            style: 'currency',
                                            currency: 'RUB'
                                        }).format(Object.values(selectedProducts).reduce((total, item) => 
                                            total + (item.quantity * item.product.price), 0))}
                                    </Text>
                                </TouchableOpacity>
                            )}
                        </View>
                    </View>
                </View>
            </Modal>

        </SafeAreaView>
    );
};
