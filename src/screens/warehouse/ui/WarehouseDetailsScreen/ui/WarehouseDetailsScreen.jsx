import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, useFocusEffect } from '@react-navigation/native';
import { useSelector, useDispatch } from 'react-redux';
import { useWarehouseDetail } from '@entities/warehouse/hooks/useWarehouseDetail';
import { WarehouseDetailsContent } from './WarehouseDetailsContent';
import { LoadingState } from '@shared/ui/states/LoadingState';
import { ErrorState } from '@shared/ui/states/ErrorState';
import { fetchWarehouses } from '@entities/warehouse/model/slice';
import { useTheme } from '@shared/theme/ThemeProvider';
import { ThemedStatusBar } from '@shared/ui/ThemedStatusBar/ThemedStatusBar';

export const WarehouseDetailsScreen = ({ navigation }) => {
    const route = useRoute();
    const dispatch = useDispatch();
    const { warehouseId } = route.params || {};
    const { colors } = useTheme();
    const styles = useMemo(() => createStyles(colors), [colors]);

    const [isLoadingWarehouses, setIsLoadingWarehouses] = useState(false);
    const [retryCount, setRetryCount] = useState(0);

    // Используем хук для получения данных склада
    const {
        warehouse,
        warehouseProducts,
        loading: warehouseLoading,
        productsLoading,
        productsLoadingMore,
        productsHasMore,
        error: warehouseError,
        productsError,
        loadWarehouse,
        loadWarehouseProducts,
        loadMoreProducts,
        refreshWarehouse
    } = useWarehouseDetail(warehouseId, {
        autoLoad: true,
        loadProducts: true
    });

    // Функция для ручной загрузки данных
    const loadWarehousesData = React.useCallback(async () => {
        setIsLoadingWarehouses(true);
        try {
            await dispatch(fetchWarehouses(true)).unwrap();
            setRetryCount(0);
        } catch (error) {
            setRetryCount(prev => prev + 1);
        } finally {
            setIsLoadingWarehouses(false);
        }
    }, [dispatch]);

    // Загрузка данных при монтировании только если склада нет
    useEffect(() => {
        const loadWarehousesImmediately = async () => {
            if (!warehouseId) {
                return;
            }

            if (warehouse) {
                return;
            }
            await loadWarehousesData();
        };

        loadWarehousesImmediately();
    }, [warehouseId, warehouse, loadWarehousesData]);

    // Фокус на экране - дополнительная проверка и перезагрузка
    useFocusEffect(
        React.useCallback(() => {
            // Загружаем данные только если склад не найден и данных нет
            if (!warehouse && warehouseId && !isLoadingWarehouses) {
                loadWarehousesData();
            }
        }, [warehouseId, warehouse, isLoadingWarehouses, loadWarehousesData])
    );

    const handleRetry = () => {
        setRetryCount(0);
        loadWarehousesData();
        if (warehouseId) {
            refreshWarehouse();
        }
    };

    const handleGoBack = () => {
        navigation.goBack();
    };

    // Показываем загрузку если данные загружаются
    if (warehouseLoading || isLoadingWarehouses) {
        return <LoadingState />;
    }

    // Если нет warehouseId в параметрах
    if (!warehouseId) {
        return (
            <ErrorState
                title="Склад не найден"
                message="Не указан идентификатор склада"
                onRetry={handleGoBack}
                buttonText="Вернуться назад"
            />
        );
    }

    // Если склад все еще не найден после загрузки
    if (!warehouse && warehouseId) {
        const errorMessage = "Не удалось загрузить данные склада";

        return (
            <ErrorState
                title="Не удалось загрузить склад"
                message={errorMessage}
                onRetry={handleRetry}
                onSecondary={handleGoBack}
                secondaryButtonText="Вернуться назад"
            />
        );
    }

    // Если есть общая ошибка
    if (warehouseError) {
        return (
            <ErrorState
                title="Не удалось загрузить склад"
                error={warehouseError}
                onRetry={handleRetry}
                onSecondary={handleGoBack}
                secondaryButtonText="Вернуться назад"
            />
        );
    }

    // Показываем контент склада
    return (
        <SafeAreaView style={styles.container} edges={['left', 'right']}>
            <ThemedStatusBar />
            <WarehouseDetailsContent 
                warehouse={warehouse} 
                warehouseProducts={warehouseProducts}
                productsLoading={productsLoading}
                productsLoadingMore={productsLoadingMore}
                productsHasMore={productsHasMore}
                onLoadMoreProducts={loadMoreProducts}
                navigation={navigation}
                onRefresh={refreshWarehouse}
            />
        </SafeAreaView>
    );
};

const createStyles = (colors) => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.background,
    },
});
