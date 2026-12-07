import React, { useEffect, useState, useCallback, useRef } from 'react';
import { View, ScrollView, RefreshControl, Animated, StatusBar, TouchableOpacity, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRoute, useNavigation, useFocusEffect } from '@react-navigation/native';
import { useDispatch } from 'react-redux';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { OrderApi } from '@entities/order';
import { useAuth } from '@entities/auth/hooks/useAuth';
import { clearLocalOrderAction } from '@entities/order/model/slice';
import { ToastSimple } from '@shared/ui/Toast/ui/ToastSimple';
import { GlobalAlert } from '@shared/ui/CustomAlert';

// Импорты общих компонентов и утилит
import { useOrderDetails } from '@entities/order/hooks/useOrderDetails';
import { canCancelOrder, wasOrderPaid } from '@shared/lib/orderUtils';
import { useOrderDetailsStyles, OrderDetailsScreenThemeProvider, ORDER_DETAILS_CLIENT_DARK_BACKGROUND } from '@entities/order/ui/OrderDetailsStyles';
import { useTheme } from '@shared/theme/ThemeProvider';
import { navigateToOrderDetailsInCart } from '@entities/order/lib/orderDetailsNavigation';
import { OrderHeader } from '@entities/order/ui/OrderHeader/ui/OrderHeader';
import { OrderDetailsBackButton } from '@entities/order/ui/OrderDetailsBackButton/ui/OrderDetailsBackButton';
import { DeliveryInfo } from '@entities/order/ui/DeliveryInfo/ui/DeliveryInfo';
import { OrderItems } from '@entities/order/ui/OrderItems/ui/OrderItems';
import { OrderLoadingState, OrderErrorState } from '@entities/order/ui/OrderLoadingState/ui/OrderLoadingState';
import { WaitingStockIndicator, SplitOrderInfo, useSplitOrders } from '@entities/order';
import { PaymentInfoCard } from '@entities/payment/ui/PaymentInfoCard/ui/PaymentInfoCard';
import { formatAmount } from '@shared/lib/orderUtils';
import { CancelOrderReasonModal } from '@features/order/cancelOrder/ui/CancelOrderReasonModal';
import { CancelReasonInfo } from '@features/order/cancelOrder/ui/CancelReasonInfo';
import { OrderHelpCard } from '@features/help/ui/OrderHelpCard';

export const OrderDetailsClientScreen = () => {
    return (
        <OrderDetailsScreenThemeProvider darkScreenBackground={ORDER_DETAILS_CLIENT_DARK_BACKGROUND}>
            <OrderDetailsClientScreenContent />
        </OrderDetailsScreenThemeProvider>
    );
};

const OrderDetailsClientScreenContent = () => {
    const route = useRoute();
    const navigation = useNavigation();
    const { colors } = useTheme();
    const styles = useOrderDetailsStyles();
    const insets = useSafeAreaInsets();
    const scrollContentStyle = [
        styles.scrollContent,
        { paddingBottom: 80 + insets.bottom + 24 },
    ];
    const { orderId, showSplitInfo, originalOrderNumber } = route.params || {};
    
    // Отладочная информация
    console.log('OrderDetailsClientScreen - orderId:', orderId);
    console.log('OrderDetailsClientScreen - showSplitInfo:', showSplitInfo);
    console.log('OrderDetailsClientScreen - originalOrderNumber:', originalOrderNumber);

    // Хуки
    const { currentUser: user } = useAuth();
    const dispatch = useDispatch();
    
    // Хук для разделенных заказов
    const { isSplitOrder, getOriginalOrderNumber } = useSplitOrders();

    // Состояние компонента
    const [cancelling, setCancelling] = useState(false);
    const [cancelModalVisible, setCancelModalVisible] = useState(false);
    const [toastConfig, setToastConfig] = useState(null);

    // Анимации
    const fadeAnim = React.useRef(new Animated.Value(0)).current;
    const slideAnim = React.useRef(new Animated.Value(30)).current;

    // Используем общий хук для работы с деталями заказа
    const {
        order,
        loading,
        refreshing,
        error,
        loadOrderDetails,
        refreshOrderDetails,
        setOrder
    } = useOrderDetails(orderId);
    
    // Отладочная информация о заказе
    console.log('OrderDetailsClientScreen - order:', order);
    console.log('OrderDetailsClientScreen - loading:', loading);
    console.log('OrderDetailsClientScreen - error:', error);

    // Ref для отслеживания предыдущего orderId
    const previousOrderIdRef = useRef(null);

    // Очистка состояния при смене orderId
    useEffect(() => {
        // Если orderId изменился, очищаем старое состояние заказа
        if (previousOrderIdRef.current && previousOrderIdRef.current !== orderId) {
            console.log('OrderDetailsClientScreen - orderId changed, clearing state');
            setOrder(null);
        }
    }, [orderId, setOrder]);

    // Загрузка при фокусе экрана
    
    useFocusEffect(
        useCallback(() => {
            // Загружаем если:
            // 1. Заказ еще не загружен (!order)
            // 2. Или это другой заказ (orderId !== previousOrderIdRef.current)
            // 3. Или произошла ошибка (error)
            const isDifferentOrder = orderId !== previousOrderIdRef.current;
            const shouldLoad = !order || isDifferentOrder || error;
            
            if (shouldLoad) {
                console.log('OrderDetailsClientScreen - loading order:', orderId, {
                    isDifferentOrder,
                    hasOrder: !!order,
                    hasError: !!error
                });
                previousOrderIdRef.current = orderId;
                loadOrderDetails();
            }
        }, [orderId, order, error, loadOrderDetails])
    );

    // Запуск анимации при загрузке заказа
    useEffect(() => {
        if (order && !loading) {
            Animated.parallel([
                Animated.timing(fadeAnim, {
                    toValue: 1,
                    duration: 500,
                    useNativeDriver: true,
                }),
                Animated.timing(slideAnim, {
                    toValue: 0,
                    duration: 500,
                    useNativeDriver: true,
                })
            ]).start();
        }
    }, [order, loading, fadeAnim, slideAnim]);

    const handleOpenCancelModal = useCallback(() => {
        if (!order || !canCancelOrder(order.status, user?.role || 'CLIENT')) {
            GlobalAlert.showError('Ошибка', 'Этот заказ нельзя отменить');
            return;
        }
        setCancelModalVisible(true);
    }, [order, user?.role]);

    const handleConfirmCancelOrder = useCallback(async (reason) => {
        try {
            setCancelling(true);
            await OrderApi.cancelMyOrder(orderId, reason);
            setCancelModalVisible(false);

            await loadOrderDetails();

            const updatedOrderResponse = await OrderApi.getOrderById(orderId);
            const updatedOrder = updatedOrderResponse?.data;

            setToastConfig({
                message: 'Заказ успешно отменен',
                type: 'success',
                duration: 3000
            });

            if (wasOrderPaid(updatedOrder?.payment) && updatedOrder?.payment?.status === 'REFUNDED') {
                setTimeout(() => {
                    GlobalAlert.showSuccess(
                        'Деньги возвращены',
                        `Средства в размере ${order.totalAmount}₽ возвращены на ваш счет. Они поступят в течение 3-5 рабочих дней.`
                    );
                }, 500);
            } else if (wasOrderPaid(updatedOrder?.payment) && updatedOrder?.payment?.status === 'COMPLETED') {
                setTimeout(() => {
                    GlobalAlert.showInfo(
                        'Возврат средств',
                        `Возврат средств в размере ${order.totalAmount}₽ обрабатывается. Деньги поступят в течение 3-5 рабочих дней.`
                    );
                }, 500);
            }

            dispatch(clearLocalOrderAction({ orderId }));
        } catch (err) {
            GlobalAlert.showError('Ошибка', err.message || 'Не удалось отменить заказ');
        } finally {
            setCancelling(false);
        }
    }, [order, orderId, loadOrderDetails, dispatch]);

    // Обработчик для нажатия на разделенные заказы
    const handleSplitOrderPress = useCallback((splitOrder) => {
        navigateToOrderDetailsInCart(navigation, splitOrder.id, {
            showSplitInfo: true,
            originalOrderNumber: originalOrderNumber || getOriginalOrderNumber(order),
        });
    }, [navigation, originalOrderNumber, getOriginalOrderNumber, order]);

    // Обработчик для нажатия на товар
    const handleProductPress = useCallback((productId) => {
        if (!productId) return;
        
        navigation.navigate('ProductDetail', {
            productId,
            fromScreen: 'OrderDetails'
        });
    }, [navigation]);

    const handlePayOrder = useCallback(() => {
        if (!order) return;
        navigation.navigate('PaymentScreen', {
            orderId: order.id,
            orderNumber: order.orderNumber,
            totalAmount: order.totalAmount,
            returnScreen: 'MyOrders',
            skipOrderCancelOnExit: true
        });
    }, [navigation, order]);

    // Рендер кнопки отмены заказа
    const renderCancelButton = () => {
        if (!order) return null;

        const showCancelButton = canCancelOrder(order.status, user?.role || 'CLIENT');

        if (!showCancelButton) return null;

        return (
            <View style={styles.actionsContainer}>
                <Animated.View
                    style={[
                        styles.cancelButton,
                        {
                            opacity: fadeAnim,
                            transform: [{ translateY: slideAnim }]
                        }
                    ]}
                >
                    <TouchableOpacity
                        style={styles.buttonContent}
                        onPress={handleOpenCancelModal}
                        disabled={cancelling}
                        activeOpacity={0.8}
                    >
                        {cancelling ? (
                            <View style={styles.buttonLoader}>
                                <View style={[styles.buttonLoaderDot, { backgroundColor: '#fff' }]} />
                                <View style={[styles.buttonLoaderDot, { backgroundColor: '#fff' }]} />
                                <View style={[styles.buttonLoaderDot, { backgroundColor: '#fff' }]} />
                            </View>
                        ) : (
                            <>
                                <Icon name="cancel" size={20} color="#FFFFFF" />
                                <Text style={styles.cancelButtonText}>Отменить заказ</Text>
                            </>
                        )}
                    </TouchableOpacity>
                </Animated.View>
            </View>
        );
    };

    // Рендер скелетона загрузки
    if (loading && !refreshing) {
        return (
            <>
                <OrderDetailsBackButton fallbackScreen="MyOrders" />
                <OrderLoadingState />
            </>
        );
    }

    // Рендер ошибки
    if (error && !loading) {
        return (
            <>
                <OrderDetailsBackButton fallbackScreen="MyOrders" />
                <OrderErrorState
                    error={error}
                    onRetry={() => loadOrderDetails()}
                />
            </>
        );
    }

    // Основной рендер
    return (
        <View style={styles.container}>
            <StatusBar barStyle={colors.statusBarStyle} />
            <OrderDetailsBackButton fallbackScreen="MyOrders" />

            <Animated.View
                style={[
                    styles.animatedContainer,
                    {
                        opacity: fadeAnim,
                        transform: [{ translateY: slideAnim }]
                    }
                ]}
            >
                <ScrollView
                    style={styles.scrollContainer}
                    contentContainerStyle={scrollContentStyle}
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={refreshOrderDetails}
                            colors={[colors.primary]}
                            tintColor={colors.primary}
                            progressBackgroundColor={colors.surface}
                        />
                    }
                >
                    {order && (
                        <>
                            <OrderHeader order={order} />
                            {order.status === 'CANCELLED' && (
                                <CancelReasonInfo reason={order.cancelReason} />
                            )}
                            <WaitingStockIndicator order={order} />
                            
                            {/* Информация о разделенных заказах */}
                            {(showSplitInfo || isSplitOrder(order)) && (
                                <SplitOrderInfo
                                    originalOrderNumber={originalOrderNumber || getOriginalOrderNumber(order)}
                                    onOrderPress={handleSplitOrderPress}
                                />
                            )}
                            
                            <DeliveryInfo
                                order={order}
                                userRole={user?.role}
                                assignedTo={order.assignedTo}
                            />
                            <OrderItems 
                                order={order}
                                onProductPress={handleProductPress}
                            />
                            {(order.canPay || (order.status === 'PENDING_PAYMENT' && order.priceConfirmedAt)) && (
                                <View style={styles.actionsContainer}>
                                    <View style={[styles.cancelButton, { backgroundColor: colors.primary }]}>
                                        <TouchableOpacity
                                            style={styles.buttonContent}
                                            onPress={handlePayOrder}
                                            activeOpacity={0.8}
                                        >
                                            <Icon name="payment" size={20} color="#FFFFFF" />
                                            <Text style={styles.cancelButtonText}>
                                                Оплатить {formatAmount(order.totalAmount)}
                                            </Text>
                                        </TouchableOpacity>
                                    </View>
                                </View>
                            )}
                            {(order.payment || order.status === 'PENDING_PAYMENT' || order.status === 'PICKING' || order.status === 'IN_DELIVERY' || order.status === 'DELIVERED') && (
                                <PaymentInfoCard order={order} />
                            )}
                            {renderCancelButton()}
                            <OrderHelpCard
                                orders={[{
                                    id: order.id,
                                    orderNumber: order.orderNumber,
                                    totalAmount: order.totalAmount,
                                    status: order.status,
                                }]}
                                fromScreen="OrderDetails"
                            />
                        </>
                    )}
                </ScrollView>
            </Animated.View>

            {/* Toast уведомление */}
            <CancelOrderReasonModal
                visible={cancelModalVisible}
                orderNumber={order?.orderNumber}
                submitting={cancelling}
                onClose={() => !cancelling && setCancelModalVisible(false)}
                onConfirm={handleConfirmCancelOrder}
            />

            {toastConfig && (
                <ToastSimple
                    message={toastConfig.message}
                    type={toastConfig.type}
                    duration={toastConfig.duration}
                    onHide={() => setToastConfig(null)}
                />
            )}
        </View>
    );
};