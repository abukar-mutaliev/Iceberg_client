import { useState, useEffect, useCallback, useMemo } from 'react';
import { Alert } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { logout } from '@entities/auth';
import {
    IconPersona,
    IconSettings,
    IconHelp,
    IconInfo,
} from '@shared/ui/Icon/Profile';
import IconAdmin from "@shared/ui/Icon/IconAdmin";
import Icon from 'react-native-vector-icons/MaterialIcons';
import { FavouritesIcon } from '@shared/ui/Icon/TabBarIcons';
import { getPermissionsByRole, hasPermission } from '@shared/config/permissions';
import { featureFlags } from '@shared/config/featureFlags';
import { selectActiveOrdersCount, selectSupplierWaitingStockCount } from '@entities/order';

export const useProfileInfo = (isAuthenticated, tokens, currentUser, navigation) => {
    const dispatch = useDispatch();
    const [retryCount, setRetryCount] = useState(0);
    const [activeItemId, setActiveItemId] = useState(null);
    const [isUploading, setIsUploading] = useState(false);
    const [isProfileLoaded, setIsProfileLoaded] = useState(false);

    // Проверка на администраторские права
    const userPermissions = currentUser?.role ? getPermissionsByRole(currentUser.role) : [];
    const isAdmin = currentUser?.role === 'ADMIN';
    const isEmployee = currentUser?.role === 'EMPLOYEE';
    const isSupplier = currentUser?.role === 'SUPPLIER';
    const hasAdminAccess = hasPermission(userPermissions, 'access:admin');
    
    // Получаем ID поставщика и роль сотрудника
    const supplierId = currentUser?.supplier?.id;
    const processingRole = currentUser?.employee?.processingRole;

    // Проверка доступа для ролей
    const restrictedRoles = ['PICKER', 'COURIER'];

    const activeOrdersCount = useSelector(selectActiveOrdersCount);
    const supplierWaitingStockCount = useSelector(state =>
        selectSupplierWaitingStockCount(state, supplierId)
    );

    // Количество заказов, ожидающих выполнения (бейдж на пункте "Заказы")
    const ordersBadgeCount = useMemo(() => {
        if ((isAdmin || isEmployee) && activeOrdersCount > 0) {
            return activeOrdersCount;
        }

        if (isSupplier && supplierWaitingStockCount > 0) {
            return supplierWaitingStockCount;
        }

        return 0;
    }, [isAdmin, isEmployee, isSupplier, activeOrdersCount, supplierWaitingStockCount]);

    useEffect(() => {
        setIsProfileLoaded(!!currentUser);
    }, [currentUser]);

    const baseMenuItems = [
        {
            id: 'profile',
            title: 'Мой профиль',
            icon: <IconPersona />,
            onPress: () => navigation.navigate('ProfileEdit'),
        },
        {
            id: 'favourites',
            title: 'Избранное',
            icon: <FavouritesIcon color="#666666" />,
            onPress: () => navigation.navigate('Favourites', {
                params: { fromScreen: 'Profile' }
            }),
        },
        {
            id: 'settings',
            title: 'Настройки',
            icon: <IconSettings />,
            onPress: () => {
                navigation.navigate('Settings');
            },
        },
        {
            id: 'help',
            title: 'Центр помощи',
            icon: <IconHelp />,
            onPress: () => navigation.navigate('HelpCenter'),
        },
        {
            id: 'wishes',
            title: 'Ваши пожелания',
            icon: <Icon name="lightbulb-outline" size={24} color="#666666" />,
            onPress: () => navigation.navigate('AppWishes'),
        },
        {
            id: 'about',
            title: 'О приложении',
            icon: <IconInfo />,
            onPress: () => navigation.navigate('AboutApp'),
        },
    ];

    // Проверка доступа к панели администратора
    // Сборщики (PICKER) и курьеры (COURIER) не имеют доступа
    const canAccessAdminPanel = (isAdmin || hasAdminAccess) ||
                                (isEmployee && !restrictedRoles.includes(processingRole));

    const canViewStaffOrders = isAdmin || isEmployee;
    const isClient = currentUser?.role === 'CLIENT';

    // Формируем пункты меню в зависимости от роли
    let menuItems = [...baseMenuItems];

    if (featureFlags.orders && isClient) {
        menuItems.splice(2, 0, {
            id: 'myOrders',
            title: 'Мои заказы',
            icon: <Icon name="shopping-bag" size={24} color="#666666" />,
            onPress: () => navigation.navigate('Cart', {
                screen: 'MyOrders',
                params: { fromScreen: 'Profile' },
            }),
        });
    }

    // Добавляем пункт "Заказы" для админов и сотрудников
    if (featureFlags.orders && canViewStaffOrders) {
        menuItems.push({
            id: 'orders',
            title: 'Заказы',
            icon: <Icon name="receipt-long" size={24} color="#666666" />,
            badgeCount: ordersBadgeCount,
            onPress: () => {
                // Для админов и сотрудников переходим к StaffOrders через AdminStack
                if (isAdmin || isEmployee) {
                    navigation.navigate('Admin', {
                        screen: 'StaffOrders',
                        params: { fromScreen: 'Profile' }
                    });
                } else {
                    // Для водителей пока тоже StaffOrders (можно изменить позже)
                    navigation.navigate('Admin', {
                        screen: 'StaffOrders',
                        params: { fromScreen: 'Profile' }
                    });
                }
            },
        });
    }

    // Добавляем пункт "Вознаграждения" для сотрудников
    if (isEmployee) {
        menuItems.push({
            id: 'rewards',
            title: 'Вознаграждения',
            icon: <Icon name="card-giftcard" size={24} color="#666666" />,
            onPress: () => {
                navigation.navigate('Admin', {
                    screen: 'EmployeeRewards',
                    params: { 
                        fromScreen: 'Profile',
                        viewMode: 'employee'
                        // Не передаем employeeId для сотрудников - они получат свои данные автоматически
                    }
                });
            },
        });
    }

    // Добавляем панель администратора если есть доступ
    if (canAccessAdminPanel) {
        menuItems.push({
            id: 'admin',
            title: 'Панель Администратора',
            icon: <IconAdmin />,
            onPress: () => navigation.navigate('Admin'),
        });
    }

    const handleGoBack = useCallback(() => {
        navigation.goBack();
    }, [navigation]);

    const handleLogout = useCallback(async () => {
        try {
            await dispatch(logout()).unwrap();
        } catch (error) {
            Alert.alert('Ошибка', `Logout error: ${error?.message || 'Произошла неизвестная ошибка'}`);
        }
    }, [dispatch]);

    const navigateToLogin = useCallback(() => {
        navigation.navigate('Auth', { activeTab: 'login' });
    }, [navigation]);

    const handleMenuItemPress = useCallback((itemId, callback) => {
        setActiveItemId(itemId);
        setTimeout(() => {
            setActiveItemId(null);
            callback();
        }, 150);
    }, []);

    const isPrivilegedUser = currentUser?.role && (
        currentUser.role === 'ADMIN' ||
        currentUser.role === 'SUPPLIER' ||
        currentUser.role === 'EMPLOYEE'
    );

    const handleAddProduct = useCallback(() => {
        navigation.navigate('AddProduct');
    }, [navigation]);

    const handleManageProducts = useCallback(() => {
        // Используем глобальную навигацию к MainStack
        navigation.navigate('MainTab', {
            screen: 'ProductManagement',
            params: { fromScreen: 'Profile' }
        });
    }, [navigation]);

    return {
        retryCount,
        setRetryCount,
        activeItemId,
        setActiveItemId,
        isUploading,
        setIsUploading,
        menuItems,
        isPrivilegedUser,
        isAdmin,
        isEmployee,
        hasAdminAccess,
        canAccessAdminPanel,
        isProfileLoaded,
        handleGoBack,
        handleLogout,
        navigateToLogin,
        handleMenuItemPress,
        handleAddProduct,
        handleManageProducts
    };
};