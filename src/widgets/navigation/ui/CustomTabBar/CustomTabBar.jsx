import React, { useEffect, useRef, useMemo, useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Dimensions, Keyboard, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSelector, useStore } from 'react-redux';
import { StackActions } from '@react-navigation/native';
import { BlurView } from 'expo-blur';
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
    useOrderCountsBackground,
} from '@entities/order';
import { selectRoomsList } from '@entities/chat/model/selectors';
// Важно: используем тот же экземпляр контекста, что и экраны (иначе hideTabBar() не влияет на CustomTabBar)
// Импортируем напрямую из контекста, чтобы избежать циклической зависимости
import { useTabBar } from '../../context';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';

const { width } = Dimensions.get('window');

// На Android скругление и overflow обрезают низ фона на несколько пикселей,
// и под баром проступает фон приложения. Запас уходит за край экрана.
const ANDROID_BOTTOM_BLEED = 8;

const TABS_HIDE_ON_KEYBOARD = new Set(['Search', 'ProfileTab']);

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

export const CustomTabBar = ({ state, descriptors, navigation }) => {
    const store = useStore();
    useChatRoomsBootstrap();
    useOrderCountsBackground();
    const insets = useSafeAreaInsets();
    const isAndroid = Platform.OS === 'android';
    const bottomBleed = isAndroid ? ANDROID_BOTTOM_BLEED : 0;
    const tabBarHeight = 80 + insets.bottom;
    const { isCartAvailable } = useCartAvailability();
    const { currentUser } = useAuth();
    const { setTabBarAutoHidden, isTabBarVisible, resetTabBarLocks } = useTabBar();
    const { colors, isDark } = useTheme();
    const isKeyboardVisible = useKeyboardVisibility();

    const styles = useMemo(() => createStyles(colors, isDark, isAndroid), [colors, isDark, isAndroid]);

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
    
    // Авто-скрытие (клавиатура, AssistantChat в табовом ChatStack).
    // Не вызываем showTabBar/hideTabBar — иначе перебиваем ручное скрытие с экранов AppStack (GroupInfo → AssistantChat).
    useEffect(() => {
        const currentTab = getCurrentTab();
        const nestedRoute = getActiveNestedRouteName();
        const shouldHideForAssistantChat =
            currentTab === 'ChatList' && nestedRoute === 'AssistantChat';
        const shouldHideForKeyboard =
            isKeyboardVisible && TABS_HIDE_ON_KEYBOARD.has(currentTab);

        setTabBarAutoHidden(shouldHideForAssistantChat || shouldHideForKeyboard);
    }, [getCurrentTab, getActiveNestedRouteName, isKeyboardVisible, setTabBarAutoHidden]);
    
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

    // Защита от множественных нажатий
    const isNavigating = useRef(false);
    const lastPressTime = useRef(0);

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
        return state.routes.filter(route => {
            if (route.name === 'Catalog') return false;
            if (route.name === 'Favourites') return false; // Скрываем вкладку "Избранное"
            if (route.name === 'Cart' && !isCartAvailable) return false;
            if (route.name === 'Orders' && !isOrdersAvailable) return false;
            if (route.name === 'ChatList' && (!currentUser || currentUser?.role === 'SUPPLIER')) return false;
            return true;
        });
    }, [state.routes, isCartAvailable, isOrdersAvailable, currentUser]);

    const handleTabPress = (route, visibleIndex, actualIndex) => {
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

    const activeColor = colors.primary;
    const inactiveColor = isDark ? colors.textTertiary : '#BEBEBE';
    const blurTint = isDark ? 'dark' : 'light';
    const blurIntensity = isDark ? 72 : 60;

    // Определение типа иконки по имени маршрута
    const getIconComponent = (routeName, isActive) => {
        const color = isActive ? activeColor : inactiveColor;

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

    // Если TabBar должен быть скрыт, не рендерим ничего
    if (!isTabBarVisible) {
        return null;
    }

    return (
        <View
            pointerEvents="auto"
            style={[
                styles.menuDoneWithBack,
                {
                    paddingBottom: insets.bottom + bottomBleed,
                    height: tabBarHeight + bottomBleed,
                    bottom: -bottomBleed,
                }
            ]}
        >
            {isAndroid ? null : (
                <>
                    <BlurView
                        intensity={blurIntensity}
                        tint={blurTint}
                        style={styles.blurFill}
                    />
                    <View pointerEvents="none" style={styles.glassOverlay} />
                </>
            )}
            <View style={styles.iconMenuHomeParent}>
                {visibleRoutes.map((route, visibleIndex) => {
                    const actualIndex = state.routes.findIndex(r => r.key === route.key);
                    const isActive = state.index === actualIndex;
                    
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
                            icon={getIconComponent(route.name, isActive)}
                            label={getTabLabel(route.name)}
                            isActive={isActive}
                            onPress={() => handleTabPress(route, visibleIndex, actualIndex)}
                            showBadge={showBadge}
                            badgeCount={displayBadgeCount}
                            styles={styles}
                        />
                    );
                })}
            </View>
        </View>
    );
};

const TabItem = ({ icon, label, isActive, onPress, showBadge, badgeCount, styles }) => {
    return (
        <Pressable
            onPress={onPress}
            style={styles.iconLayout}
            delayPressIn={0} // Убираем задержку нажатия
            delayPressOut={0} // Убираем задержку отпускания
        >
            <View style={styles.iconContainer}>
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
                <View style={styles.textContainer}>
                    <Text style={[
                        styles.tabText,
                        isActive ? styles.activeText : styles.inactiveText
                    ]}>
                        {label}
                    </Text>
                </View>
            </View>
        </Pressable>
    );
};

const createStyles = (colors, isDark, isAndroid) => StyleSheet.create({
    menuDoneWithBack: {
        borderTopLeftRadius: 10,
        borderTopRightRadius: 10,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        // Фон на самом контейнере: на Android 15/16 (Samsung) дочерний слой
        // с блюром или absoluteFill не рисуется, и бар просвечивает.
        backgroundColor: isAndroid ? colors.surface : 'transparent',
        // hidden обрезает низ фона на Android и оставляет щель с фоном приложения.
        overflow: isAndroid ? 'visible' : 'hidden',
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.55)',
        minHeight: 80,
        width: "100%",
        shadowOpacity: isDark ? 0.28 : 0.12,
        shadowRadius: 14,
        shadowColor: colors.shadowColor,
        shadowOffset: { width: 0, height: -6 },
        elevation: isDark ? 0 : 10,
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 999,
    },
    blurFill: {
        ...StyleSheet.absoluteFillObject,
        borderTopLeftRadius: 10,
        borderTopRightRadius: 10,
    },
    glassOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: isDark ? 'rgba(26, 28, 36, 0.62)' : 'rgba(255, 255, 255, 0.72)',
    },
    iconMenuHomeParent: {
        flexDirection: "row",
        justifyContent: "space-between",
        paddingHorizontal: 20,
        paddingTop: 15,
        width: "100%"
    },
    iconLayout: {
        alignItems: "center",
        width: 58,
        height: 55,
        justifyContent: 'center',
    },
    iconContainer: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    iconWrapper: {
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center',
    },
    textContainer: {
        marginTop: 5,
        alignItems: "center"
    },
    tabText: {
        fontSize: 10,
        fontWeight: "500",
        textAlign: "center"
    },
    activeText: {
        color: colors.primary,
    },
    inactiveText: {
        color: isDark ? colors.textTertiary : '#BEBEBE',
    },
    badge: {
        position: 'absolute',
        top: -6,
        right: -10,
        backgroundColor: colors.error,
        borderRadius: 10,
        minWidth: 18,
        height: 18,
        paddingHorizontal: 4,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 2,
        // Рамка бейджа должна совпадать с фоном таббара,
        // иначе бейдж будет выглядеть как приклеенный
        borderColor: colors.surface,
    },
    badgeText: {
        color: '#fff',
        fontSize: 10,
        fontWeight: '700',
        textAlign: 'center',
    }
});
