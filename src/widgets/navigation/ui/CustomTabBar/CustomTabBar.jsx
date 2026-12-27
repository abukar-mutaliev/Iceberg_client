import React, { useEffect, useRef, useMemo, useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Keyboard, Platform, Animated, Easing, PanResponder } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSelector, useStore } from 'react-redux';
import { StackActions } from '@react-navigation/native';
import { useChatRoomsBootstrap } from '@entities/chat/hooks/useChatRoomsBootstrap';
import {
    HomeIcon,
    SearchIcon,
    FavouritesIcon,
    CartIcon,
    ProfileIcon,
    ChatIcon,
} from '@shared/ui/Icon/TabBarIcons';
import { useCartAvailability } from '@entities/cart';
import { useAuth } from '@entities/auth/hooks/useAuth';
import {
    selectSupplierWaitingStockCount,
    selectPendingPaymentCount,
    selectActiveOrdersCount,
} from '@entities/order';
import { selectRoomsList } from '@entities/chat/model/selectors';
// Важно: используем тот же экземпляр контекста, что и экраны (иначе hideTabBar() не влияет на CustomTabBar)
// Импортируем напрямую из контекста, чтобы избежать циклической зависимости
import { useTabBar } from '@shared/lib/tabBar';
import { useTheme } from '@shared/theme/ThemeProvider';

// Плавающая «таблетка» как в новом таббаре Instagram.
const PILL_HEIGHT = 62;
const PILL_SIDE_INSET = 12;
const ACTIVE_BUBBLE = 48;
const ACTIVE_BUBBLE_TOP = (PILL_HEIGHT - ACTIVE_BUBBLE) / 2;

// Скрытие/появление таблетки: уезжает вниз за край экрана.
const PILL_SLIDE_DURATION = 240;
// Плавный переезд кружка выделения между вкладками.
const ACTIVE_BUBBLE_STRETCH_DURATION = 200;
const ACTIVE_BUBBLE_STRETCH_RATIO = 0.32;
const ACTIVE_BUBBLE_STRETCH_MAX = 14;
const ACTIVE_BUBBLE_SQUASH_Y = 0.93;
const ACTIVE_BUBBLE_HALF = ACTIVE_BUBBLE / 2;
const TAB_DRAG_ACTIVATION_DX = 8;
// Лёгкое увеличение всей таблетки, пока палец на таббаре.
const PILL_PRESS_SCALE = 1.05;
// Запас, чтобы за край ушла и тень.
const PILL_SHADOW_OVERHANG = 28;

const PILL_PALETTE = {
    dark: {
        background: '#1C1C1E',
        active: 'rgba(255,255,255,0.16)',
        icon: '#FFFFFF',
        border: 'rgba(255,255,255,0.08)',
        badgeBorder: '#1C1C1E',
        shadowOpacity: 0.28,
    },
    light: {
        background: '#FFFFFF',
        active: 'rgba(0,0,0,0.08)',
        icon: '#1C1C1E',
        border: 'rgba(0,0,0,0.06)',
        badgeBorder: '#FFFFFF',
        shadowOpacity: 0.14,
    },
};

const TABS_HIDE_ON_KEYBOARD = new Set(['Search', 'ProfileTab']);

const getPillBottomOffset = (bottomInset) => {
    // Таблетка ближе к краю экрана и к home indicator.
    if (Platform.OS === 'ios') {
        return Math.max(bottomInset - 20, 6);
    }
    return Math.max(bottomInset, 0) + 4;
};

const getNestedRouteName = (tabRoute) => {
    const nestedState = tabRoute?.state;
    if (!nestedState?.routes?.length) return null;
    const nestedIndex = nestedState.index ?? nestedState.routes.length - 1;
    return nestedState.routes[nestedIndex]?.name ?? null;
};

const useKeyboardVisibility = () => {
    const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);

    useEffect(() => {
        const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
        const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

        const keyboardWillShow = Keyboard.addListener(showEvent, () => {
            setIsKeyboardVisible(true);
        });

        const keyboardWillHide = Keyboard.addListener(hideEvent, () => {
            setIsKeyboardVisible(false);
        });

        return () => {
            keyboardWillShow.remove();
            keyboardWillHide.remove();
        };
    }, []);

    return isKeyboardVisible;
};

// Таббар таб-навигатора: решает, когда таблетка видна, и переключает вкладки.
// Сама таблетка (иконки, бейджи) — TabBarPill.
export const CustomTabBar = ({ state, navigation }) => {
    useChatRoomsBootstrap();
    const insets = useSafeAreaInsets();
    const bottomOffset = getPillBottomOffset(insets.bottom);
    const { setTabBarAutoHidden, isTabBarVisible, resetTabBarLocks } = useTabBar();
    const isKeyboardVisible = useKeyboardVisibility();

    // Защита от множественных нажатий
    const isNavigating = useRef(false);
    const lastPressTime = useRef(0);

    const getCurrentTab = useCallback(
        () => state.routes[state.index]?.name,
        [state.index, state.routes]
    );

    const getActiveNestedRouteName = useCallback(
        () => getNestedRouteName(state.routes[state.index]),
        [state.index, state.routes]
    );
    
    const prevIndexRef = useRef(state.index);
    useEffect(() => {
        if (prevIndexRef.current !== state.index) {
            const prevRoute = state.routes[prevIndexRef.current]?.name;
            const currentRoute = state.routes[state.index]?.name;

            // Комната чата держит hideTabBar через useFocusEffect; при смене вкладки
            // экран может остаться смонтированным (Android) и не отдать showTabBar.
            if (prevRoute === 'ChatList' && currentRoute !== 'ChatList') {
                resetTabBarLocks();
            }

            // Сбрасываем блокировку после реальной смены вкладки
            isNavigating.current = false;
            lastPressTime.current = 0;
            prevIndexRef.current = state.index;
        }
    }, [state.index, state.routes, resetTabBarLocks]);
    
    // true — ближайшее скрытие и парное ему появление проходят без анимации (кейс клавиатуры).
    const skipSlideRef = useRef(false);

    // Авто-скрытие (клавиатура, AssistantChat в табовом ChatStack).
    // Не вызываем showTabBar/hideTabBar — иначе перебиваем ручное скрытие с экранов AppStack (GroupInfo → AssistantChat).
    useEffect(() => {
        const currentTab = getCurrentTab();
        const nestedRoute = getActiveNestedRouteName();
        const shouldHideForAssistantChat =
            currentTab === 'ChatList' && nestedRoute === 'AssistantChat';
        const shouldHideForKeyboard =
            isKeyboardVisible && TABS_HIDE_ON_KEYBOARD.has(currentTab);

        // Над клавиатурой таблетка не должна съезжать — прячем и возвращаем её мгновенно.
        if (shouldHideForKeyboard) {
            skipSlideRef.current = true;
        }

        setTabBarAutoHidden(shouldHideForAssistantChat || shouldHideForKeyboard);
    }, [getCurrentTab, getActiveNestedRouteName, isKeyboardVisible, setTabBarAutoHidden]);

    // Плавное скрытие: таблетка уезжает вниз и только после этого снимается с экрана.
    // 0 — на месте, 1 — полностью за нижним краем.
    const [hideProgress] = useState(() => new Animated.Value(isTabBarVisible ? 0 : 1));
    const [isRendered, setIsRendered] = useState(isTabBarVisible);

    // Возвращаем таблетку в дерево в том же рендере, чтобы анимация появления стартовала с уже смонтированной View.
    if (isTabBarVisible && !isRendered) {
        setIsRendered(true);
    }

    useEffect(() => {
        const toValue = isTabBarVisible ? 0 : 1;
        const instant = skipSlideRef.current;
        if (isTabBarVisible) {
            skipSlideRef.current = false;
        }

        if (instant) {
            hideProgress.setValue(toValue);
            if (!isTabBarVisible) {
                setIsRendered(false);
            }
            return undefined;
        }

        const animation = Animated.timing(hideProgress, {
            toValue,
            duration: PILL_SLIDE_DURATION,
            easing: isTabBarVisible ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
            useNativeDriver: true,
        });
        animation.start(({ finished }) => {
            if (finished && !isTabBarVisible) {
                setIsRendered(false);
            }
        });

        return () => animation.stop();
    }, [isTabBarVisible, hideProgress]);

    const pillTranslateY = useMemo(
        () =>
            hideProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, PILL_HEIGHT + bottomOffset + PILL_SHADOW_OVERHANG],
            }),
        [hideProgress, bottomOffset]
    );

    const handleTabPress = (route, actualIndex) => {
        const now = Date.now();
        const isFocused = state.index === actualIndex;

        // Защита от множественных нажатий
        if (isNavigating.current || (now - lastPressTime.current < 300)) {
            return;
        }

        if (isFocused) {

            const nestedState = state.routes[actualIndex]?.state;
            if (nestedState?.routes?.length > 1) {
                isNavigating.current = true;
                lastPressTime.current = now;
                navigation.dispatch({
                    ...StackActions.popToTop(),
                    target: nestedState.key,
                });
                setTimeout(() => {
                    isNavigating.current = false;
                }, 300);
            }
            return;
        }

        const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
        });

        if (!event.defaultPrevented) {
            isNavigating.current = true;
            lastPressTime.current = now;

            navigation.navigate(route.name);

            // Сбрасываем флаг через небольшую задержку
            setTimeout(() => {
                isNavigating.current = false;
            }, 300);
        }
    };

    // Не рендерим только когда TabBar скрыт и анимация ухода уже завершилась
    if (!isTabBarVisible && !isRendered) {
        return null;
    }

    return (
        <TabBarPill
            tabState={state}
            onTabPress={handleTabPress}
            pointerEvents={isTabBarVisible ? 'box-none' : 'none'}
            bottom={bottomOffset}
            translateY={pillTranslateY}
        />
    );
};

// Плавающая таблетка с вкладками и бейджами. Положение (bottom, translateY) задаёт родитель.
// onTabPress(route, actualIndex) — actualIndex считается по полному списку tabState.routes.
const TabBarPill = ({
    tabState,
    onTabPress,
    pointerEvents = 'box-none',
    bottom,
    translateY,
}) => {
    const store = useStore();
    const { isCartAvailable } = useCartAvailability();
    const { currentUser } = useAuth();
    const { colors, isDark } = useTheme();
    const pill = isDark ? PILL_PALETTE.dark : PILL_PALETTE.light;

    const styles = useMemo(() => createStyles(colors, pill), [colors, pill]);

    // Получаем ID поставщика, если пользователь является поставщиком
    const supplierId = currentUser?.supplier?.id;
    
    // Активные заказы — тот же счётчик, что бейдж «Заказы» в профиле
    const activeOrdersCount = useSelector(selectActiveOrdersCount);
    const pendingPaymentCount = useSelector(selectPendingPaymentCount);
    
    // Получаем количество заказов, ожидающих товары от конкретного поставщика
    const supplierWaitingStockCount = useSelector(state => 
        selectSupplierWaitingStockCount(state, supplierId)
    );

    // Общее количество непрочитанных сообщений для бейджа на вкладке чатов
    const rooms = useSelector(selectRoomsList);

    const totalUnreadChats = useMemo(() => {
        if (!rooms?.length) return 0;

        return rooms.reduce((total, room) => {
            if (!room?.unread) return total;

            if (room.type === 'PRODUCT') return total;

            if (room.type === 'DIRECT' && Array.isArray(room.participants)) {
                const hasSupplier = room.participants.some((p) => {
                    const user = p?.user || p;
                    return user?.role === 'SUPPLIER';
                });
                if (hasSupplier) return total;
            }

            return total + room.unread;
        }, 0);
    }, [rooms]);

    useEffect(() => {
        if (!__DEV__) return;
        if (totalUnreadChats <= 0) return;
        const st = store.getState();
        const rawMap = st.chat?.unreadByRoomId || {};
        const rows = rooms
            ?.filter((r) => (r?.unread || 0) > 0)
            .map((r) => {
                const id = r.id;
                const bucketLen = st.chat?.messages?.[id]?.ids?.length ?? 0;
                const raw = rawMap[id];
                return {
                    id,
                    title: r.title,
                    type: r.type,
                    unreadShownInList: r.unread,
                    rawUnreadByRoomId: raw,
                    selectorDiffersFromRaw: raw !== undefined && r.unread !== raw,
                    bucketMessageCount: bucketLen,
                    lastMessage: r.lastMessage
                        ? { id: r.lastMessage.id, type: r.lastMessage.type, status: r.lastMessage.status }
                        : null,
                    serverLastMessage: r.serverLastMessage
                        ? { id: r.serverLastMessage.id, type: r.serverLastMessage.type }
                        : null,
                };
            });
     
    }, [rooms, totalUnreadChats, store]);

    // Проверяем доступность вкладки заказов
    const isOrdersAvailable = useMemo(() => {
        return currentUser?.role === 'CLIENT';
    }, [currentUser?.role]);
    
    // Бейдж на «Кабинет»: активные заказы у админов и менеджеров,
    // у курьера — заказы в доставке (IN_DELIVERY). Сборщикам бейдж не показываем.
    const { shouldShowBadge, badgeCount } = useMemo(() => {
        const role = currentUser?.role;
        const processingRole = currentUser?.employee?.processingRole;
        const managerRoles = ['MANAGER', 'SUPERVISOR'];
        const isAdmin = role === 'ADMIN';
        const isManager = role === 'EMPLOYEE' && (
            managerRoles.includes(processingRole) || !processingRole
        );
        const isCourier = role === 'EMPLOYEE' && processingRole === 'COURIER';

        if ((isAdmin || isManager || isCourier) && activeOrdersCount > 0) {
            return {
                shouldShowBadge: true,
                badgeCount: activeOrdersCount
            };
        }

        if (role === 'SUPPLIER' && supplierWaitingStockCount > 0) {
            return {
                shouldShowBadge: true,
                badgeCount: supplierWaitingStockCount
            };
        }

        return {
            shouldShowBadge: false,
            badgeCount: 0
        };
    }, [currentUser?.role, currentUser?.employee?.processingRole, activeOrdersCount, supplierWaitingStockCount]);

    // Фильтруем скрытые вкладки
    const visibleRoutes = useMemo(() => {
        return tabState.routes.filter(route => {
            if (route.name === 'Catalog') return false;
            if (route.name === 'Favourites') return false; // Скрываем вкладку "Избранное"
            if (route.name === 'Cart' && !isCartAvailable) return false;
            if (route.name === 'Orders' && !isOrdersAvailable) return false;
            if (route.name === 'ChatList' && (!currentUser || currentUser?.role === 'SUPPLIER')) return false;
            return true;
        });
    }, [tabState.routes, isCartAvailable, isOrdersAvailable, currentUser]);

    const activeVisibleIndex = useMemo(() => {
        return visibleRoutes.findIndex((route) => {
            const actualIndex = tabState.routes.findIndex((r) => r.key === route.key);
            return tabState.index === actualIndex;
        });
    }, [visibleRoutes, tabState.routes, tabState.index]);

    const tabOffsetsRef = useRef([]);
    const hasPositionedBubbleRef = useRef(false);
    const bubbleAnimationRef = useRef(null);
    const lastBubbleTargetXRef = useRef(null);
    const prevVisibleCountRef = useRef(visibleRoutes.length);
    const [layoutTick, setLayoutTick] = useState(0);
    const [bubbleLeft] = useState(() => new Animated.Value(0));
    const [bubbleScaleX] = useState(() => new Animated.Value(1));
    const [bubbleScaleY] = useState(() => new Animated.Value(1));
    const [bubbleOpacity] = useState(() => new Animated.Value(0));
    const bubbleLeftValueRef = useRef(0);
    const menuRef = useRef(null);
    const menuPageXRef = useRef(0);
    const isDraggingRef = useRef(false);
    const activeTouchesRef = useRef(0);
    const pillScaleAnimationRef = useRef(null);
    const [pillScale] = useState(() => new Animated.Value(1));
    const visibleRoutesRef = useRef(visibleRoutes);
    const tabStateRef = useRef(tabState);
    const onTabPressRef = useRef(onTabPress);
    const activeVisibleIndexRef = useRef(activeVisibleIndex);

    visibleRoutesRef.current = visibleRoutes;
    tabStateRef.current = tabState;
    onTabPressRef.current = onTabPress;
    activeVisibleIndexRef.current = activeVisibleIndex;

    // scaleX растёт от центра, поэтому сдвигаем круг так, чтобы визуально тянулся только ведущий край.
    const bubbleTranslateX = useMemo(
        () => Animated.add(
            bubbleLeft,
            Animated.multiply(
                Animated.subtract(bubbleScaleX, 1),
                ACTIVE_BUBBLE_HALF
            )
        ),
        [bubbleLeft, bubbleScaleX]
    );

    useEffect(() => {
        const listenerId = bubbleLeft.addListener(({ value }) => {
            bubbleLeftValueRef.current = value;
        });
        return () => bubbleLeft.removeListener(listenerId);
    }, [bubbleLeft]);

    const stopBubbleAnimation = useCallback(() => {
        bubbleLeft.stopAnimation();
        bubbleScaleX.stopAnimation();
        bubbleScaleY.stopAnimation();
        bubbleAnimationRef.current = null;
    }, [bubbleLeft, bubbleScaleX, bubbleScaleY]);

    const settleBubbleCircle = useCallback((x) => {
        bubbleAnimationRef.current = Animated.parallel([
            Animated.spring(bubbleLeft, {
                toValue: x,
                tension: 170,
                friction: 12,
                useNativeDriver: true,
            }),
            Animated.spring(bubbleScaleX, {
                toValue: 1,
                tension: 190,
                friction: 11,
                useNativeDriver: true,
            }),
            Animated.spring(bubbleScaleY, {
                toValue: 1,
                tension: 190,
                friction: 11,
                useNativeDriver: true,
            }),
        ]);
        bubbleAnimationRef.current.start();
    }, [bubbleLeft, bubbleScaleX, bubbleScaleY]);

    const moveBubbleTo = useCallback((x, animated) => {
        stopBubbleAnimation();

        if (!animated) {
            bubbleLeft.setValue(x);
            bubbleLeftValueRef.current = x;
            bubbleScaleX.setValue(1);
            bubbleScaleY.setValue(1);
            bubbleOpacity.setValue(1);
            hasPositionedBubbleRef.current = true;
            return;
        }

        bubbleOpacity.setValue(1);
        const fromLeft = bubbleLeftValueRef.current;
        const delta = x - fromLeft;
        if (Math.abs(delta) < 0.5) {
            settleBubbleCircle(x);
            return;
        }

        const stretchPx = Math.min(
            Math.abs(delta) * ACTIVE_BUBBLE_STRETCH_RATIO,
            ACTIVE_BUBBLE_STRETCH_MAX
        );
        const scaleStretch = 1 + stretchPx / ACTIVE_BUBBLE;
        // Ведущий край доезжает до цели, задний чуть отстаёт — кружок «прилипает».
        const stretchedLeft = delta > 0 ? x - stretchPx : x;

        bubbleAnimationRef.current = Animated.parallel([
            Animated.timing(bubbleLeft, {
                toValue: stretchedLeft,
                duration: ACTIVE_BUBBLE_STRETCH_DURATION,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }),
            Animated.timing(bubbleScaleX, {
                toValue: scaleStretch,
                duration: ACTIVE_BUBBLE_STRETCH_DURATION,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }),
            Animated.timing(bubbleScaleY, {
                toValue: ACTIVE_BUBBLE_SQUASH_Y,
                duration: ACTIVE_BUBBLE_STRETCH_DURATION,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: true,
            }),
        ]);
        bubbleAnimationRef.current.start(({ finished }) => {
            if (!finished) {
                return;
            }
            settleBubbleCircle(x);
        });
    }, [bubbleLeft, bubbleOpacity, bubbleScaleX, bubbleScaleY, settleBubbleCircle, stopBubbleAnimation]);

    // Если набор видимых вкладок меняется (логин, корзина), кружок заново встаёт на место без слайда.
    useEffect(() => {
        if (prevVisibleCountRef.current === visibleRoutes.length) {
            return;
        }
        prevVisibleCountRef.current = visibleRoutes.length;
        tabOffsetsRef.current = [];
        hasPositionedBubbleRef.current = false;
        lastBubbleTargetXRef.current = null;
        bubbleScaleX.setValue(1);
        bubbleScaleY.setValue(1);
        bubbleOpacity.setValue(0);
    }, [visibleRoutes.length, bubbleOpacity, bubbleScaleX, bubbleScaleY]);

    const handleTabLayout = useCallback((index, event) => {
        const nextX = event.nativeEvent.layout.x;
        if (tabOffsetsRef.current[index] === nextX) {
            return;
        }
        tabOffsetsRef.current[index] = nextX;
        setLayoutTick((tick) => tick + 1);
    }, []);

    useEffect(() => {
        return () => stopBubbleAnimation();
    }, [stopBubbleAnimation]);

    useEffect(() => {
        if (activeVisibleIndex < 0) {
            bubbleOpacity.setValue(0);
            return;
        }

        // Пока палец ведёт кружок, не перебиваем его позицией активной вкладки.
        if (isDraggingRef.current) {
            return;
        }

        const targetX = tabOffsetsRef.current[activeVisibleIndex];
        if (targetX == null) {
            return;
        }

        // Повторный layout соседней вкладки не должен обрывать уже идущий слайд.
        if (hasPositionedBubbleRef.current && lastBubbleTargetXRef.current === targetX) {
            return;
        }

        lastBubbleTargetXRef.current = targetX;
        moveBubbleTo(targetX, hasPositionedBubbleRef.current);
    }, [activeVisibleIndex, layoutTick, moveBubbleTo, bubbleOpacity]);

    const measureMenuPageX = useCallback((onMeasured) => {
        menuRef.current?.measureInWindow((x) => {
            menuPageXRef.current = x;
            onMeasured?.(x);
        });
    }, []);

    const clampBubbleLeft = useCallback((left) => {
        const offsets = tabOffsetsRef.current;
        const minX = offsets[0];
        const maxX = offsets[offsets.length - 1];
        if (minX == null || maxX == null) {
            return left;
        }
        return Math.max(minX, Math.min(maxX, left));
    }, []);

    const followFinger = useCallback((pageX) => {
        const nextLeft = clampBubbleLeft(pageX - menuPageXRef.current - ACTIVE_BUBBLE_HALF);
        stopBubbleAnimation();
        bubbleScaleX.setValue(1);
        bubbleScaleY.setValue(1);
        bubbleLeft.setValue(nextLeft);
        bubbleLeftValueRef.current = nextLeft;
    }, [bubbleLeft, bubbleScaleX, bubbleScaleY, clampBubbleLeft, stopBubbleAnimation]);

    const findTabIndexAtPageX = useCallback((pageX) => {
        const localX = pageX - menuPageXRef.current;
        const offsets = tabOffsetsRef.current;
        let nearestIndex = 0;
        let nearestDistance = Number.POSITIVE_INFINITY;

        offsets.forEach((offsetX, index) => {
            if (offsetX == null) {
                return;
            }
            const distance = Math.abs(localX - (offsetX + ACTIVE_BUBBLE_HALF));
            if (distance < nearestDistance) {
                nearestDistance = distance;
                nearestIndex = index;
            }
        });

        return nearestIndex;
    }, []);

    const snapBubbleToActiveTab = useCallback(() => {
        const activeIndex = activeVisibleIndexRef.current;
        const targetX = tabOffsetsRef.current[activeIndex];
        if (targetX == null) {
            return;
        }
        lastBubbleTargetXRef.current = targetX;
        moveBubbleTo(targetX, true);
    }, [moveBubbleTo]);

    const animatePillScale = useCallback((toValue) => {
        pillScaleAnimationRef.current?.stop();
        pillScaleAnimationRef.current = Animated.spring(pillScale, {
            toValue,
            tension: 220,
            friction: 14,
            useNativeDriver: true,
        });
        pillScaleAnimationRef.current.start();
    }, [pillScale]);

    const handlePillTouchStart = useCallback(() => {
        activeTouchesRef.current += 1;
        if (activeTouchesRef.current === 1) {
            animatePillScale(PILL_PRESS_SCALE);
        }
    }, [animatePillScale]);

    const handlePillTouchEnd = useCallback(() => {
        activeTouchesRef.current = Math.max(0, activeTouchesRef.current - 1);
        if (activeTouchesRef.current === 0) {
            animatePillScale(1);
        }
    }, [animatePillScale]);

    const handlePillTouchCancel = useCallback(() => {
        // При старте слайда система может прислать cancel, хотя палец ещё на таббаре.
        if (isDraggingRef.current) {
            return;
        }
        handlePillTouchEnd();
    }, [handlePillTouchEnd]);

    const releasePillPress = useCallback(() => {
        activeTouchesRef.current = 0;
        animatePillScale(1);
    }, [animatePillScale]);

    useEffect(() => {
        return () => pillScaleAnimationRef.current?.stop();
    }, []);

    const dragHandlersRef = useRef({});
    dragHandlersRef.current = {
        measureMenuPageX,
        followFinger,
        findTabIndexAtPageX,
        snapBubbleToActiveTab,
        moveBubbleTo,
        animatePillScale,
        releasePillPress,
    };

    const panResponder = useMemo(() => PanResponder.create({
        onMoveShouldSetPanResponder: (_, gestureState) => (
            Math.abs(gestureState.dx) > TAB_DRAG_ACTIVATION_DX
            && Math.abs(gestureState.dx) > Math.abs(gestureState.dy)
        ),
        onMoveShouldSetPanResponderCapture: (_, gestureState) => (
            Math.abs(gestureState.dx) > TAB_DRAG_ACTIVATION_DX
            && Math.abs(gestureState.dx) > Math.abs(gestureState.dy)
        ),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (_, gestureState) => {
            isDraggingRef.current = true;
            dragHandlersRef.current.animatePillScale(PILL_PRESS_SCALE);
            const pageX = gestureState.moveX || gestureState.x0;
            dragHandlersRef.current.followFinger(pageX);
            dragHandlersRef.current.measureMenuPageX(() => {
                dragHandlersRef.current.followFinger(pageX);
            });
        },
        onPanResponderMove: (_, gestureState) => {
            dragHandlersRef.current.followFinger(gestureState.moveX);
        },
        onPanResponderRelease: (_, gestureState) => {
            const pageX = gestureState.moveX || gestureState.x0;
            const visibleIndex = dragHandlersRef.current.findTabIndexAtPageX(pageX);
            const routes = visibleRoutesRef.current;
            const route = routes[visibleIndex];
            const currentTabState = tabStateRef.current;
            isDraggingRef.current = false;

            dragHandlersRef.current.releasePillPress();

            if (!route) {
                dragHandlersRef.current.snapBubbleToActiveTab();
                return;
            }

            const actualIndex = currentTabState.routes.findIndex((item) => item.key === route.key);
            const targetX = tabOffsetsRef.current[visibleIndex];

            if (actualIndex === currentTabState.index) {
                dragHandlersRef.current.snapBubbleToActiveTab();
                onTabPressRef.current(route, actualIndex);
                return;
            }

            if (targetX != null) {
                lastBubbleTargetXRef.current = targetX;
                dragHandlersRef.current.moveBubbleTo(targetX, true);
            }

            onTabPressRef.current(route, actualIndex);
        },
        onPanResponderTerminate: () => {
            isDraggingRef.current = false;
            dragHandlersRef.current.releasePillPress();
            dragHandlersRef.current.snapBubbleToActiveTab();
        },
    }), []);

    const getIconComponent = (routeName) => {
        const color = pill.icon;

        switch (routeName) {
            case 'MainTab':
                return <HomeIcon color={color} />;
            case 'Search':
                return <SearchIcon color={color} />;
            case 'Favourites':
                return <FavouritesIcon color={color} />;
            case 'Cart':
                return <CartIcon color={color} />;
            case 'ProfileTab':
                return <ProfileIcon color={color} />;
            case 'ChatList':
                return <ChatIcon color={color} />;
            default:
                return <HomeIcon color={color} />;
        }
    };

    // Получение названия вкладки
    const getTabLabel = (routeName) => {
        switch (routeName) {
            case 'MainTab':
                return 'Главная';
            case 'Search':
                return 'Поиск';
            case 'Favourites':
                return 'Избранное';
            case 'Cart':
                return 'Корзина';
            case 'ProfileTab':
                return 'Кабинет';
            case 'ChatList':
                return 'Чаты';
            default:
                return routeName;
        }
    };

    return (
        <Animated.View
            pointerEvents={pointerEvents}
            onTouchStart={handlePillTouchStart}
            onTouchEnd={handlePillTouchEnd}
            onTouchCancel={handlePillTouchCancel}
            style={[
                styles.pill,
                {
                    bottom,
                    transform: [
                        { translateY },
                        { scale: pillScale },
                    ],
                },
            ]}
        >
            <View style={styles.pillClip}>
            <View
                ref={menuRef}
                collapsable={false}
                style={styles.iconMenuHomeParent}
                onLayout={() => measureMenuPageX()}
                {...panResponder.panHandlers}
            >
                <Animated.View
                    pointerEvents="none"
                    collapsable={false}
                    renderToHardwareTextureAndroid
                    style={[
                        styles.activeBubble,
                        {
                            opacity: bubbleOpacity,
                            transform: [
                                { translateX: bubbleTranslateX },
                                { scaleX: bubbleScaleX },
                                { scaleY: bubbleScaleY },
                            ],
                        },
                    ]}
                />
                {visibleRoutes.map((route, visibleIndex) => {
                    const actualIndex = tabState.routes.findIndex(r => r.key === route.key);
                    const isActive = tabState.index === actualIndex;
                    
                    // Бейдж на ProfileTab — активные заказы (админ / менеджер) или ожидание товара у поставщика
                    const showProfileBadge = route.name === 'ProfileTab' && shouldShowBadge;
                    // Бейдж на ChatList — непрочитанные сообщения
                    const showChatBadge = route.name === 'ChatList' && totalUnreadChats > 0;
                    // Бейдж на Cart — заказы клиента «Ожидает оплату»
                    const showCartBadge = route.name === 'Cart'
                        && currentUser?.role === 'CLIENT'
                        && pendingPaymentCount > 0;
                    const showBadge = showProfileBadge || showChatBadge || showCartBadge;
                    const displayBadgeCount = showProfileBadge
                        ? badgeCount
                        : showChatBadge
                            ? totalUnreadChats
                            : showCartBadge
                                ? pendingPaymentCount
                                : 0;

                    return (
                        <TabItem
                            key={route.key}
                            icon={getIconComponent(route.name)}
                            label={getTabLabel(route.name)}
                            isActive={isActive}
                            onPress={() => onTabPress(route, actualIndex)}
                            onLayout={(event) => handleTabLayout(visibleIndex, event)}
                            showBadge={showBadge}
                            badgeCount={displayBadgeCount}
                            styles={styles}
                        />
                    );
                })}
            </View>
            </View>
        </Animated.View>
    );
};

const TabItem = ({ icon, label, isActive, onPress, onLayout, showBadge, badgeCount, styles }) => {
    return (
        <Pressable
            onPress={onPress}
            onLayout={onLayout}
            style={styles.iconLayout}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected: isActive }}
            hitSlop={{ top: 6, bottom: 6, left: 10, right: 10 }}
            delayPressIn={0}
            delayPressOut={0}
        >
            <View style={styles.iconWrapper}>
                {icon}
                {showBadge && (
                    <View style={styles.badge}>
                        <Text style={styles.badgeText}>
                            {badgeCount > 99 ? '99+' : badgeCount}
                        </Text>
                    </View>
                )}
            </View>
        </Pressable>
    );
};

const createStyles = (colors, pill) => StyleSheet.create({
    pill: {
        position: 'absolute',
        left: PILL_SIDE_INSET,
        right: PILL_SIDE_INSET,
        height: PILL_HEIGHT,
        borderRadius: PILL_HEIGHT / 2,
        backgroundColor: pill.background,
        zIndex: 999,
        shadowColor: '#000',
        shadowOpacity: pill.shadowOpacity,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
        elevation: pill.shadowOpacity > 0.2 ? 16 : 8,
    },
    pillClip: {
        flex: 1,
        borderRadius: PILL_HEIGHT / 2,
        overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: pill.border,
    },
    iconMenuHomeParent: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 7,
    },
    iconLayout: {
        width: ACTIVE_BUBBLE,
        height: ACTIVE_BUBBLE,
        alignItems: 'center',
        justifyContent: 'center',
    },
    iconWrapper: {
        width: ACTIVE_BUBBLE,
        height: ACTIVE_BUBBLE,
        alignItems: 'center',
        justifyContent: 'center',
    },
    activeBubble: {
        position: 'absolute',
        top: ACTIVE_BUBBLE_TOP,
        left: 0,
        width: ACTIVE_BUBBLE,
        height: ACTIVE_BUBBLE,
        borderRadius: ACTIVE_BUBBLE / 2,
        backgroundColor: pill.active,
    },
    badge: {
        position: 'absolute',
        top: 0,
        right: -2,
        backgroundColor: colors.error,
        borderRadius: 10,
        minWidth: 18,
        height: 18,
        paddingHorizontal: 4,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 2,
        borderColor: pill.badgeBorder,
    },
    badgeText: {
        color: '#fff',
        fontSize: 10,
        fontWeight: '700',
        textAlign: 'center',
    }
});
