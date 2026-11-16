import { useCallback, useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';
import { CommonActions, useFocusEffect, useNavigation } from '@react-navigation/native';

const getRouteNames = (navigation) => {
    const routeNames = navigation?.getState?.()?.routeNames;
    return Array.isArray(routeNames) ? routeNames : [];
};

const findTabNavigator = (navigation) => {
    let nav = navigation;
    while (nav) {
        const routeNames = getRouteNames(nav);
        if (routeNames.includes('ChatList') && routeNames.includes('Cart')) {
            return nav;
        }
        nav = nav.getParent?.();
    }
    return null;
};

const isChatStack = (navigation) => getRouteNames(navigation).includes('ChatMain');

const goToChatList = (navigation) => {
    if (isChatStack(navigation)) {
        navigation.navigate('ChatMain');
        return;
    }

    const tabNav = findTabNavigator(navigation);
    if (tabNav) {
        tabNav.navigate('ChatList');
        return;
    }

    navigation.navigate('Main', { screen: 'ChatList' });
};

/**
 * Безопасный возврат с экрана ИИ-помощника: кнопка «Назад», swipe-back и hardware back.
 * Если в стеке нет предыдущего экрана — переход по fromScreen.
 */
export const useAssistantChatNavigation = (
    fromScreen,
    product,
    groupRoomId = null,
    stopId = null,
    warehouseId = null,
    returnOrderId = null,
) => {
    const navigation = useNavigation();
    const isNavigatingRef = useRef(false);
    const openedAtRef = useRef(Date.now());

    const handleGoBack = useCallback(() => {
        if (isNavigatingRef.current) return;
        isNavigatingRef.current = true;

        try {
            if (fromScreen === 'OrderDetails') {
                const openedInsideChatStack = isChatStack(navigation);

                // С заказа помощник пушится в AppStack поверх OrderDetails.
                // ChatMain там нет — обычный goBack возвращает на заказ.
                if (!openedInsideChatStack) {
                    if (navigation.canGoBack()) {
                        navigation.goBack();
                        return;
                    }

                    let nav = navigation;
                    for (let depth = 0; depth < 8 && nav; depth += 1) {
                        const parent = nav.getParent?.();
                        if (parent?.canGoBack?.()) {
                            parent.goBack();
                            return;
                        }
                        nav = parent;
                    }
                }

                const tabNav = findTabNavigator(navigation);
                const orderParams = returnOrderId
                    ? { screen: 'OrderDetails', params: { orderId: returnOrderId } }
                    : undefined;

                if (tabNav) {
                    tabNav.navigate('Cart', orderParams);
                } else {
                    navigation.navigate('Main', {
                        screen: 'Cart',
                        params: orderParams,
                    });
                }

                if (openedInsideChatStack) {
                    navigation.dispatch(
                        CommonActions.reset({
                            index: 0,
                            routes: [{ name: 'ChatMain' }],
                        })
                    );
                }
                return;
            }

            if (navigation.canGoBack()) {
                navigation.goBack();
                return;
            }

            let nav = navigation;
            for (let depth = 0; depth < 8 && nav; depth += 1) {
                const parent = nav.getParent?.();
                if (parent?.canGoBack?.()) {
                    parent.goBack();
                    return;
                }
                nav = parent;
            }

            switch (fromScreen) {
                case 'HelpCenter':
                    navigation.navigate('Main', {
                        screen: 'ProfileTab',
                        params: { screen: 'HelpCenter' },
                    });
                    break;
                case 'ProductDetail':
                    if (product?.id) {
                        navigation.navigate('ProductDetail', { productId: product.id, fromScreen: 'AssistantChat' });
                    } else {
                        navigation.navigate('Main');
                    }
                    break;
                case 'ChatRoom':
                    goToChatList(navigation);
                    break;
                case 'GroupInfo':
                    if (groupRoomId) {
                        navigation.navigate('GroupInfo', { roomId: groupRoomId, fromScreen: 'ChatRoom' });
                    } else if (navigation.canGoBack()) {
                        navigation.goBack();
                    }
                    break;
                case 'StopDetails':
                    if (stopId) {
                        navigation.navigate('StopDetails', { stopId });
                    } else if (navigation.canGoBack()) {
                        navigation.goBack();
                    }
                    break;
                case 'WarehouseDetails':
                    if (warehouseId) {
                        navigation.navigate('WarehouseDetails', { warehouseId });
                    } else if (navigation.canGoBack()) {
                        navigation.goBack();
                    }
                    break;
                case 'ChatList':
                    goToChatList(navigation);
                    break;
                default:
                    goToChatList(navigation);
                    break;
            }
        } finally {
            setTimeout(() => {
                isNavigatingRef.current = false;
            }, 200);
        }
    }, [navigation, fromScreen, product?.id, groupRoomId, stopId, warehouseId, returnOrderId]);

    useEffect(() => {
        const unsubscribe = navigation.addListener('beforeRemove', (e) => {
            if (isNavigatingRef.current) return;

            const actionType = e.data?.action?.type;
            if (actionType !== 'GO_BACK' && actionType !== 'POP') {
                return;
            }

            // Жест открытия не должен сразу выталкивать экран и сбрасывать стек.
            if (Date.now() - openedAtRef.current < 400) {
                e.preventDefault();
                return;
            }

            const shouldReturnToOrder = fromScreen === 'OrderDetails' && isChatStack(navigation);
            if (!shouldReturnToOrder && navigation.canGoBack()) {
                return;
            }

            e.preventDefault();
            handleGoBack();
        });

        return unsubscribe;
    }, [navigation, handleGoBack, fromScreen]);

    useFocusEffect(
        useCallback(() => {
            openedAtRef.current = Date.now();
            const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
                if (Date.now() - openedAtRef.current < 400) {
                    return true;
                }
                handleGoBack();
                return true;
            });
            return () => subscription.remove();
        }, [handleGoBack])
    );

    return { handleGoBack };
};
