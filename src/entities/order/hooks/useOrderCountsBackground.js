import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { fetchOrderCounts, fetchPendingPaymentCount } from '../model/slice';
import { isAppActive, subscribeAppActivity } from '@app/bootstrap/appActivity';

/**
 * Хук для фоновой загрузки счетчиков заказов
 * Используется на уровне приложения для отображения бейджей
 * независимо от того, на каком экране находится пользователь
 */
export const useOrderCountsBackground = () => {
    const dispatch = useDispatch();
    // Читаем напрямую из Redux state для надёжности
    const currentUser = useSelector(state => state.auth?.user);
    const tokens = useSelector(state => state.auth?.tokens);
    const intervalRef = useRef(null);
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        
        // Проверяем наличие токенов перед загрузкой
        if (!tokens || !tokens.accessToken || !tokens.refreshToken) {
            return;
        }
        
        // Загружаем счетчики для сотрудников и админов
        // Для сотрудников сервер вернёт только заказы их склада
        // Для админов сервер вернёт все заказы
        const isEmployee = currentUser?.role === 'EMPLOYEE';
        const isAdmin = currentUser?.role === 'ADMIN';
        // Для EMPLOYEE проверяем только наличие employeeId (warehouseId может быть null для SUPERVISOR)
        const hasEmployeeData = currentUser?.employee?.id;
        
        // Для ADMIN загружаем сразу, для EMPLOYEE загружаем если есть employee данные
        const shouldLoad = isAdmin || (isEmployee && hasEmployeeData);
        const isClient = currentUser?.role === 'CLIENT';
        
        const refreshNow = () => {
            if (!isMountedRef.current) return;
            if (shouldLoad) {
                dispatch(fetchOrderCounts());
            } else if (isClient) {
                dispatch(fetchPendingPaymentCount());
            }
        };

        const startInterval = () => {
            if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
            if (!isAppActive() || (!shouldLoad && !isClient)) return;

            const period = shouldLoad ? 2 * 60 * 1000 : 60 * 1000;
            intervalRef.current = setInterval(() => {
                if (!isMountedRef.current || !isAppActive()) return;
                refreshNow();
            }, period);
        };

        if (shouldLoad || isClient) {
            refreshNow();
            startInterval();
        }

        const unsubscribe = subscribeAppActivity({
            onBackground: () => {
                if (intervalRef.current) {
                    clearInterval(intervalRef.current);
                    intervalRef.current = null;
                }
            },
            onForeground: () => {
                refreshNow();
                startInterval();
            },
        });

        return () => {
            isMountedRef.current = false;
            unsubscribe();

            if (intervalRef.current) {
                clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
        };
    }, [currentUser?.role, currentUser?.id, currentUser?.employee?.id, currentUser?.employee?.warehouseId, tokens, dispatch]);
};

