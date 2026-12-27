import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    View,
    StyleSheet,
    ScrollView,
    Alert,
    Text,
    TouchableOpacity,
} from 'react-native';
import { runAfterInteractions } from '@shared/lib/runAfterInteractions';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useSelector, useDispatch } from 'react-redux';

import { Color } from '@shared/styles/GlobalStyles';
import { LoadingState } from "@shared/ui/states/LoadingState";
import { ErrorState } from "@shared/ui/states/ErrorState";

import { useAuth } from "@entities/auth/hooks/useAuth";
import { ProductImageGallery } from '@entities/product/ui/ProductImageGallery';
import { useProductDetail } from '@entities/product/hooks/useProductDetail';
import { useProductStock } from '@entities/warehouse/hooks/useProductStock';
import { selectCategories, selectCategoriesLoading, fetchCategories } from '@entities/category';
import ProductsService from '@entities/product/api/productsApi';

import {
    ProductEditForm,
    AdminWarehouseInfo,
    useAdminPermissions,
    useProductEditForm,
    getSaveNotice,
} from "@features/product/editProduct";
import { ProductWarehouseInfo, fetchProducts } from "@entities/product";
import { AdminProductBasicInfo } from "./AdminProductBasicInfo";
import { AdminProductHeader } from "./AdminProductHeader";
import { StagnantProductWarning } from "./StagnantProductWarning";
import { useTheme } from "@shared/theme/ThemeProvider";

export const AdminProductDetailScreen = () => {
    const navigation = useNavigation();
    const route = useRoute();
    const dispatch = useDispatch();
    const { currentUser } = useAuth();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

    // Получаем ID продукта из параметров навигации
    const productId = route.params?.productId;
    const fromScreen = route.params?.fromScreen || 'ProductManagement';
    const warehousesData = route.params?.warehousesData; // Данные о залежавшихся товарах на складах

    const [isInitialized, setIsInitialized] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isModerating, setIsModerating] = useState(false);

    const isMountedRef = useRef(true);

    // Снимок товара на момент входа в режим правки: фоновое обновление данных
    // не должно сбрасывать уже введённые значения
    const [editingProduct, setEditingProduct] = useState(null);
    const isEditMode = Boolean(editingProduct);

    const {
        product: displayProduct,
        supplier,
        isLoading: productLoading,
        error: productError,
        refreshData
    } = useProductDetail(productId);

    // Хук для проверки прав доступа
    const { canEdit, canDelete } = useAdminPermissions(currentUser, displayProduct?.supplierId);
    const canManageWarehousePrices = Boolean(
        currentUser?.admin?.isSuperAdmin || currentUser?.isSuperAdmin
    );

    const {
        productStocks,
        totalStock,
        availableStock,
        warehousesWithStock,
        nearestWarehouses,
        loading: stockLoading,
        error: stockError,
        loadProductStock,
        findWarehousesWithProductStock,
        refreshProductStock,
        hasStock,
        isAvailable: stockAvailable,
        isLowStock,
        stats: stockStats
    } = useProductStock(productId, {
        autoLoad: true,
        findWarehouses: true,
        includeInactiveWarehouses: canEdit
    });

    // Та же форма и та же логика, что в модальном окне правки товара.
    // Публикация на этой странице делается отдельными кнопками модерации.
    const editForm = useProductEditForm({
        product: editingProduct,
        active: isEditMode,
        user: currentUser,
        allowPublish: false,
        withSku: true,
    });
    const {
        isSubmitting: isSaving,
        submit: submitEditForm,
        reset: resetEditForm,
    } = editForm;


    const categories = useSelector(selectCategories);

    useEffect(() => {
        if (!categories || categories.length === 0) {
            dispatch(fetchCategories());
        }
    }, [dispatch, categories]);

    const getBoxesText = useCallback((count) => {
        if (count % 10 === 1 && count % 100 !== 11) {
            return 'коробка';
        } else if ([2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100)) {
            return 'коробки';
        } else {
            return 'коробок';
        }
    }, []);

    // Мемоизированные данные для отображения
    const displayData = useMemo(() => {
        if (!displayProduct) return null;

        const itemsPerBox = displayProduct.itemsPerBox || 1;
        const isPendingLike = displayProduct.moderationStatus === 'PENDING' || displayProduct.moderationStatus === 'REJECTED';
        const effectivePrice = isPendingLike && displayProduct.supplierProposedPrice !== null && displayProduct.supplierProposedPrice !== undefined
            ? displayProduct.supplierProposedPrice
            : displayProduct.price;
        const effectiveBoxPrice = isPendingLike && displayProduct.supplierProposedBoxPrice !== null && displayProduct.supplierProposedBoxPrice !== undefined
            ? displayProduct.supplierProposedBoxPrice
            : displayProduct.boxPrice;
        const boxPrice = effectiveBoxPrice || ((effectivePrice || 0) * itemsPerBox);
        const pricePerItem = effectivePrice || (boxPrice / itemsPerBox);
        const stockBoxes = displayProduct.stockQuantity || 0;
        const totalItems = stockBoxes * itemsPerBox;

        return {
            // Коробочная информация
            boxPrice: boxPrice ? `${parseFloat(boxPrice).toFixed(0)} ₽` : 'Не указана',
            pricePerItem: pricePerItem ? `${parseFloat(pricePerItem).toFixed(0)} ₽` : 'Не указана',
            stockBoxes: stockBoxes ? `${stockBoxes} ${getBoxesText(stockBoxes)}` : '0 коробок',
            totalItems: totalItems ? `${totalItems} шт.` : '0 шт.',
            itemsPerBox: itemsPerBox,
            
            // Остальная информация
            weight: displayProduct.weight ? `${displayProduct.weight} г` : 'Не указан',
            discount: displayProduct.discount ? `${displayProduct.discount}%` : 'Нет скидки',
            categoryNames: (() => {
                // Поддерживаем как новый формат (categories массив), так и старый (category)
                let productCategories = [];
                if (displayProduct.categories && Array.isArray(displayProduct.categories)) {
                    productCategories = displayProduct.categories;
                } else if (displayProduct.category) {
                    productCategories = [displayProduct.category];
                }
                
                if (!productCategories || productCategories.length === 0) return 'Без категорий';
                
                const categoryNames = productCategories.map(category => {
                    // Если category - это объект с именем
                    if (typeof category === 'object' && category.name) {
                        return category.name;
                    }
                    
                    // Если category - это ID, ищем в загруженных категориях
                    if (typeof category === 'number' || typeof category === 'string') {
                        const categoryId = parseInt(category);
                        const foundCategory = categories?.find(cat => cat.id === categoryId);
                        if (foundCategory) {
                            return foundCategory.name;
                        }
                        // Если не нашли, возвращаем ID как строку
                        return `Категория ${category}`;
                    }
                    
                    return 'Неизвестная категория';
                }).filter(Boolean);
                
                return categoryNames.length > 0 ? categoryNames.join(', ') : 'Без категорий';
            })(),
            supplierName: (() => {
                if (supplier) {
                    return supplier.companyName || supplier.name || 'Не указан';
                }
                const productSupplier = displayProduct.supplier;
                if (!productSupplier) return 'Не указан';
                if (typeof productSupplier === 'string') return productSupplier;
                if (typeof productSupplier === 'object') {
                    return productSupplier.companyName || productSupplier.name || 'Не указан';
                }
                return 'Не указан';
            })()
        };
    }, [displayProduct, supplier, getBoxesText, categories]);

    // Отложенная инициализация
    useEffect(() => {
        const task = runAfterInteractions(() => {
            if (isMountedRef.current) {
                setIsInitialized(true);
            }
        });

        return () => task.cancel();
    }, []);

    // Обработка размонтирования компонента
    useEffect(() => {
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    // === Обработчики событий ===

    const handleGoBack = useCallback(() => {
        if (!isMountedRef.current) return;

        console.log('AdminProductDetailScreen: Going back, fromScreen:', fromScreen);

        // Простая навигация без InteractionManager
        try {
            if (navigation.canGoBack()) {
                navigation.goBack();
            } else {
                navigation.navigate('ProductManagement', {
                    fromScreen: 'AdminProductDetail'
                });
            }
        } catch (error) {
            console.error('Ошибка навигации:', error);
            // Fallback навигация
            navigation.navigate('ProductManagement');
        }
    }, [navigation, fromScreen]);

    const handleDeletePress = useCallback(async () => {
        if (!isMountedRef.current || isDeleting) return;

        const productName = displayProduct?.name || 'этот товар';

        Alert.alert(
            'Подтверждение удаления',
            `Вы уверены, что хотите удалить товар "${productName}"?\n\nЭто действие нельзя отменить.`,
            [
                { text: 'Отмена', style: 'cancel' },
                {
                    text: 'Удалить',
                    style: 'destructive',
                    onPress: async () => {
                        if (!isMountedRef.current) return;

                        try {
                            setIsDeleting(true);
                            console.log('Удаление товара с ID:', productId);

                            const response = await ProductsService.deleteProduct(productId);
                            console.log('Ответ сервера на удаление:', response);
                            
                            if (response.status === 'success') {
                                const { action, hasOrders, hasSupplies } = response.data || {};
                                
                                let title = 'Готово';
                                let message = response.message;
                                
                                // Дополняем сообщение в зависимости от типа операции
                                if (action === 'archived') {
                                    title = 'Товар архивирован';
                                    if (hasOrders && hasSupplies) {
                                        message += '\n\nТовар связан с заказами и поставками, поэтому был архивирован вместо удаления.';
                                    } else if (hasOrders) {
                                        message += '\n\nТовар есть в заказах, поэтому был архивирован вместо удаления.';
                                    } else if (hasSupplies) {
                                        message += '\n\nТовар связан с поставками, поэтому был архивирован вместо удаления.';
                                    }
                                } else if (action === 'deleted') {
                                    title = 'Товар удален';
                                    message = message || 'Товар был полностью удален из системы.';
                                }
                                
                                Alert.alert(
                                    title,
                                    message,
                                    [
                                        {
                                            text: 'OK',
                                            onPress: () => {
                                                console.log('AdminProductDetailScreen: Навигация к ProductManagement с refresh: true');
                                                // Возвращаемся к списку товаров с автообновлением
                                                navigation.navigate('ProductManagement', {
                                                    fromScreen: 'AdminProductDetail',
                                                    refresh: true
                                                });
                                            }
                                        }
                                    ]
                                );
                            } else {
                                throw new Error(response.message || 'Не удалось удалить товар');
                            }
                        } catch (error) {
                            console.error('Ошибка удаления товара:', error);
                            
                            const errorMessage = error.response?.data?.message || 
                                               error.message || 
                                               'Произошла ошибка при удалении товара';
                            
                            Alert.alert('Ошибка', errorMessage);
                        } finally {
                            if (isMountedRef.current) {
                                setIsDeleting(false);
                            }
                        }
                    }
                }
            ]
        );
    }, [displayProduct, productId, isDeleting, navigation]);

    const handleRefreshData = useCallback(async () => {
        try {
            await Promise.all([
                refreshData(true),           // Обновляем данные продукта
                refreshProductStock()        // Обновляем данные складов
            ]);
        } catch (error) {
            console.error('Ошибка обновления данных:', error);
        }
    }, [refreshData, refreshProductStock]);

    // Новая функция для принудительного обновления продукта после редактирования
    const handleForceRefreshProduct = useCallback(async () => {
        try {
            console.log('[AdminProductDetailScreen] Принудительное обновление продукта:', productId);
            
            // Используем правильный механизм обновления через useProductDetail
            // refreshData(true) сбросит shouldReload и принудительно перезагрузит данные
            await refreshData(true);
            
            // Также обновляем данные складов
            await refreshProductStock();
            
            console.log('[AdminProductDetailScreen] Продукт успешно обновлен в UI');
        } catch (error) {
            console.error('Ошибка принудительного обновления продукта:', error);
        }
    }, [refreshData, refreshProductStock]);

    // === Правка товара ===

    const handleEditPress = useCallback(() => {
        if (!isMountedRef.current || !displayProduct || isEditMode || isSaving) return;

        runAfterInteractions(() => {
            if (isMountedRef.current) {
                setEditingProduct(displayProduct);
            }
        });
    }, [displayProduct, isEditMode, isSaving]);

    const handleCancelEdit = useCallback(() => {
        if (!isMountedRef.current) return;

        runAfterInteractions(() => {
            if (isMountedRef.current) {
                setEditingProduct(null);
                resetEditForm();
            }
        });
    }, [resetEditForm]);

    const handleSaveEdit = useCallback(async () => {
        const result = await submitEditForm({ publish: false });
        if (!isMountedRef.current) return;

        if (result.status === 'success') {
            // Обновляем список товаров в store
            dispatch(fetchProducts(true));

            const notice = getSaveNotice(result.outcome);
            Alert.alert(notice?.title || 'Успешно', notice?.message || 'Изменения сохранены');

            setEditingProduct(null);
            resetEditForm();
            handleForceRefreshProduct();
        } else if (result.status === 'error') {
            Alert.alert('Ошибка', result.message);
        } else if (result.status === 'invalid') {
            Alert.alert('Проверьте форму', 'Заполните обязательные поля, отмеченные в форме.');
        }
    }, [submitEditForm, resetEditForm, dispatch, handleForceRefreshProduct]);

    const handleApproveProduct = useCallback(async () => {
        if (!displayProduct?.id || isModerating) return;
        try {
            setIsModerating(true);
            const payload = {
                action: 'approve',
                price: displayProduct.price,
                boxPrice: displayProduct.boxPrice
            };
            const response = await ProductsService.moderateProduct(displayProduct.id, payload);

            if (response?.status === 'success') {
                Alert.alert('Успешно', 'Товар одобрен и опубликован');
                await handleForceRefreshProduct();
            } else {
                Alert.alert('Ошибка', response?.message || 'Не удалось одобрить товар');
            }
        } catch (error) {
            const message = error?.response?.data?.message || error?.message || 'Ошибка модерации';
            Alert.alert('Ошибка', message);
        } finally {
            setIsModerating(false);
        }
    }, [displayProduct, isModerating, handleForceRefreshProduct]);

    const handleRejectProduct = useCallback(async () => {
        if (!displayProduct?.id || isModerating) return;
        Alert.alert(
            'Отклонить товар',
            'Товар будет отклонен и скрыт из витрины. Продолжить?',
            [
                { text: 'Отмена', style: 'cancel' },
                {
                    text: 'Отклонить',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            setIsModerating(true);
                            const response = await ProductsService.moderateProduct(displayProduct.id, {
                                action: 'reject',
                                reason: 'Отклонено администратором. Требуется доработка карточки товара.'
                            });

                            if (response?.status === 'success') {
                                Alert.alert('Готово', 'Товар отклонен');
                                await handleForceRefreshProduct();
                            } else {
                                Alert.alert('Ошибка', response?.message || 'Не удалось отклонить товар');
                            }
                        } catch (error) {
                            const message = error?.response?.data?.message || error?.message || 'Ошибка модерации';
                            Alert.alert('Ошибка', message);
                        } finally {
                            setIsModerating(false);
                        }
                    }
                }
            ]
        );
    }, [displayProduct, isModerating, handleForceRefreshProduct]);

    // === Рендеринг состояний ===

    if (!isInitialized || productLoading) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right']}>
                <LoadingState
                    message={!isInitialized ? 'Инициализация...' : 'Загрузка продукта...'}
                />
            </SafeAreaView>
        );
    }

    if (productError || (!displayProduct && !productLoading)) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right']}>
                <ErrorState
                    title="Не удалось загрузить продукт"
                    message={productError || "Продукт не найден"}
                    description="Возможно, продукт был удален или у вас нет прав доступа"
                    buttonText="Повторить попытку"
                    onRetry={handleRefreshData}
                    onSecondary={handleGoBack}
                    secondaryButtonText="Вернуться назад"
                />
            </SafeAreaView>
        );
    }

    if (!displayProduct || !displayData) {
        return (
            <SafeAreaView style={styles.container} edges={['left', 'right']}>
                <ErrorState
                    title="Не удалось загрузить продукт"
                    message="Не удалось получить информацию о продукте"
                    onRetry={handleGoBack}
                    buttonText="Вернуться назад"
                />
            </SafeAreaView>
        );
    }



    // === Основной рендер ===

    return (
        <SafeAreaView style={styles.container} edges={['left', 'right']}>
            {/* Заголовок с админскими действиями */}
            <AdminProductHeader
                title={displayProduct.name}
                onBack={handleGoBack}
                canEdit={canEdit}
                canDelete={canDelete}
                isEditMode={isEditMode}
                isSaving={isSaving}
                isDeleting={isDeleting}
                onEdit={handleEditPress}
                onSave={handleSaveEdit}
                onCancel={handleCancelEdit}
                onDelete={handleDeletePress}
            />

            <ScrollView style={styles.scrollView} showsVerticalScrollIndicator={false}>
                {/* Галерея изображений */}
                <ProductImageGallery
                    images={displayProduct?.images || [displayProduct?.image].filter(Boolean) || []}
                />

                {/* Основная информация или форма редактирования */}
                {isEditMode ? (
                    <ProductEditForm
                        form={editForm}
                        onSubmit={handleSaveEdit}
                    />
                ) : (
                    <AdminProductBasicInfo
                        product={displayProduct}
                        displayData={displayData}
                        showAdditionalInfo={true}
                        supplier={supplier}
                    />
                )}

                {currentUser?.role === 'ADMIN' && displayProduct?.moderationStatus === 'PENDING' && !isEditMode && (
                    <View style={styles.moderationActionsContainer}>
                        <Text style={styles.moderationTitle}>Действия модерации</Text>
                        <Text style={styles.moderationHint}>
                            При одобрении будет использована текущая цена товара. При необходимости сначала отредактируйте цену.
                        </Text>
                        <View style={styles.moderationButtonsRow}>
                            <TouchableOpacity
                                style={[styles.moderationButton, styles.rejectButton, isModerating && styles.disabledModerationButton]}
                                onPress={handleRejectProduct}
                                disabled={isModerating}
                            >
                                <Text style={styles.moderationButtonText}>Отклонить</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.moderationButton, styles.approveButton, isModerating && styles.disabledModerationButton]}
                                onPress={handleApproveProduct}
                                disabled={isModerating}
                            >
                                <Text style={styles.moderationButtonText}>
                                    {isModerating ? 'Обработка...' : 'Одобрить'}
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                )}

                {/* Предупреждение о залежавшемся товаре */}
                {warehousesData && warehousesData.length > 0 && (
                    <StagnantProductWarning warehousesData={warehousesData} />
                )}

                {/* Информация о складах с возможностью редактирования цен (только для админов) */}
                {canEdit ? (
                    <AdminWarehouseInfo
                        warehousesWithStock={warehousesWithStock}
                        totalStock={totalStock}
                        availableStock={availableStock}
                        loading={stockLoading}
                        error={stockError}
                        onRetry={refreshProductStock}
                        productId={productId}
                        productBasePrice={displayData?.boxPrice ? parseFloat(displayData.boxPrice) : (displayProduct?.boxPrice || (displayProduct?.price * (displayProduct?.itemsPerBox || 1)))}
                        canManagePrices={canManageWarehousePrices}
                        onPriceUpdated={() => {
                            // Обновляем данные складов после изменения цены
                            refreshProductStock();
                        }}
                    />
                ) : (
                    <ProductWarehouseInfo
                        warehousesWithStock={warehousesWithStock}
                        totalStock={totalStock}
                        availableStock={availableStock}
                        loading={stockLoading}
                        error={stockError}
                        onRetry={refreshProductStock}
                    />
                )}
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: isDark ? colors.background : Color.colorLightMode,
    },
    scrollView: {
        flex: 1,
    },
    moderationActionsContainer: {
        marginHorizontal: 16,
        marginBottom: 12,
        padding: 14,
        borderRadius: 12,
        backgroundColor: isDark ? colors.surface : '#FFFFFF',
        borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
        borderColor: isDark ? colors.border : 'transparent',
    },
    moderationTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: colors.textPrimary,
        marginBottom: 6,
    },
    moderationHint: {
        fontSize: 12,
        color: colors.textSecondary,
        marginBottom: 12,
    },
    moderationButtonsRow: {
        flexDirection: 'row',
        gap: 10,
    },
    moderationButton: {
        flex: 1,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 12,
    },
    approveButton: {
        backgroundColor: colors.success || '#16A34A',
    },
    rejectButton: {
        backgroundColor: colors.error || '#DC2626',
    },
    disabledModerationButton: {
        opacity: 0.6,
    },
    moderationButtonText: {
        color: '#FFFFFF',
        fontWeight: '700',
    },
});

export default AdminProductDetailScreen;