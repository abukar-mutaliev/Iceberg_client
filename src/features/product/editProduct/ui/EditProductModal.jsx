import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ActivityIndicator,
    ScrollView,
    Platform,
} from 'react-native';
import { useSelector } from 'react-redux';
import { FontFamily } from '@shared/styles/GlobalStyles';
import { runAfterInteractions } from '@shared/lib/runAfterInteractions';
import { ReusableModal } from "@shared/ui/Modal/ui/ReusableModal";
import { CustomAlert } from '@shared/ui/CustomAlert/CustomAlert';
import { useTheme } from '@shared/theme/ThemeProvider';
import { selectUser } from '@entities/auth/model/selectors';
import { useProductStock } from '@entities/warehouse';
import { useProductEditForm } from '../model/useProductEditForm';
import { getProductBasePrice, getSaveNotice } from '../model/productForm';
import { ProductEditForm } from './ProductEditForm';
import { AdminWarehouseInfo } from './AdminWarehouseInfo';

/**
 * Правка товара в модальном окне. Сама форма и её логика общие с админской
 * страницей товара: ProductEditForm + useProductEditForm.
 */
export const EditProductModal = React.memo(({ visible, onClose, product, onSave }) => {
    const user = useSelector(selectUser);
    const { colors } = useTheme();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const [isModalMounted, setIsModalMounted] = useState(false);
    const [isModalReady, setIsModalReady] = useState(false);
    const [contentReady, setContentReady] = useState(false);
    const [isInteracting, setIsInteracting] = useState(false);
    const closeRequestedRef = useRef(false);
    const [alertConfig, setAlertConfig] = useState({
        visible: false,
        type: 'info',
        title: '',
        message: '',
        buttons: [],
        showCloseButton: true,
    });

    const form = useProductEditForm({
        product,
        active: visible,
        user,
        allowPublish: true,
        isLocked: isInteracting,
    });
    const { isSubmitting, submit, reset, reloadWarehouseQuantities, formData } = form;

    const {
        warehousesWithStock,
        totalStock,
        availableStock,
        loading: stockLoading,
        error: stockError,
        refreshProductStock,
    } = useProductStock(product?.id, {
        autoLoad: Boolean(visible && product?.id),
        findWarehouses: true,
        includeInactiveWarehouses: true,
    });

    const hideCustomAlert = useCallback(() => {
        setAlertConfig((prev) => ({ ...prev, visible: false }));
    }, []);

    const showCustomAlert = useCallback((config) => {
        setAlertConfig({
            visible: true,
            type: config?.type || 'info',
            title: config?.title || '',
            message: config?.message || '',
            buttons: config?.buttons || [],
            showCloseButton: config?.showCloseButton ?? true,
        });
    }, []);

    // Поэтапное монтирование окна защищает от конфликтов ViewState
    useEffect(() => {
        if (visible && !isModalMounted) {
            const mountTask = runAfterInteractions(() => {
                setIsModalMounted(true);

                // Даём ViewState стабилизироваться, затем показываем содержимое
                setTimeout(() => {
                    setIsModalReady(true);

                    setTimeout(() => {
                        setContentReady(true);
                    }, Platform.OS === 'android' ? 150 : 100);
                }, Platform.OS === 'android' ? 200 : 100);
            });

            return () => mountTask.cancel();
        } else if (!visible && isModalMounted) {
            // При закрытии сначала скрываем содержимое, потом размонтируем окно
            setContentReady(false);
            setIsInteracting(false);

            const unmountTask = runAfterInteractions(() => {
                setTimeout(() => {
                    setIsModalReady(false);
                    setTimeout(() => {
                        setIsModalMounted(false);
                        closeRequestedRef.current = false;
                    }, 100);
                }, 100);
            });

            return () => unmountTask.cancel();
        }
    }, [visible, isModalMounted]);

    // Очищаем форму после закрытия окна
    useEffect(() => {
        if (!visible) {
            const timer = setTimeout(reset, 300);
            return () => clearTimeout(timer);
        }
    }, [visible, reset]);

    const closeModal = useCallback(() => {
        if (closeRequestedRef.current) {
            return;
        }

        closeRequestedRef.current = true;
        setIsInteracting(true);

        runAfterInteractions(() => {
            setTimeout(() => {
                if (onClose && typeof onClose === 'function') {
                    onClose();
                }
            }, 100);
        });
    }, [onClose]);

    // Закрытие по действию пользователя: пока идёт сохранение, окно не закрываем
    const handleClose = useCallback(() => {
        if (isSubmitting) {
            return;
        }
        closeModal();
    }, [isSubmitting, closeModal]);

    const finalizeSave = useCallback((savedProduct) => {
        closeModal();
        setTimeout(() => {
            if (onSave && typeof onSave === 'function') {
                onSave(savedProduct);
            }
        }, 100);
    }, [closeModal, onSave]);

    const handleSubmit = useCallback(async (options) => {
        const result = await submit(options);

        if (result.status === 'success') {
            const notice = getSaveNotice(result.outcome);
            if (notice) {
                showCustomAlert({
                    ...notice,
                    buttons: [{
                        text: 'OK',
                        style: 'primary',
                        onPress: () => finalizeSave(result.product),
                    }],
                    showCloseButton: false,
                });
            } else {
                finalizeSave(result.product);
            }
        } else if (result.status === 'error') {
            showCustomAlert({
                type: 'error',
                title: 'Ошибка',
                message: result.message,
                buttons: [{ text: 'OK', style: 'primary' }],
            });
        }
    }, [submit, finalizeSave, showCustomAlert]);

    const handleWarehousePriceUpdated = useCallback(async () => {
        refreshProductStock();
        await reloadWarehouseQuantities();
    }, [refreshProductStock, reloadWarehouseQuantities]);

    // Не рендерим ничего, пока окно не видно или не готово
    if (!visible || !isModalReady) {
        return null;
    }

    const warehousePricesSlot = product?.id && form.canManageWarehouseLayout ? (
        <AdminWarehouseInfo
            warehousesWithStock={warehousesWithStock}
            totalStock={totalStock}
            availableStock={availableStock}
            loading={stockLoading}
            error={stockError}
            productId={product.id}
            productBasePrice={getProductBasePrice(formData)}
            canManagePrices={form.canSetWarehousePrice}
            onPriceUpdated={handleWarehousePriceUpdated}
            compact
        />
    ) : null;

    return (
        <>
        <ReusableModal
            visible={visible && isModalReady && isModalMounted}
            onClose={handleClose}
            title={product && product.id ? "Внести изменения товара" : "Добавить товар"}
            height={90}
            // Пока окно закрывается или идёт сохранение, свайп отключён
            disableSwipe={isInteracting || isSubmitting}
            fullScreenOnKeyboard={Platform.OS === 'android'}
        >
            {contentReady ? (
                <ScrollView
                    style={{flex: 1}}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{paddingBottom: 20}}
                    removeClippedSubviews={false}
                    keyboardDismissMode="interactive"
                    showsVerticalScrollIndicator={false}
                    nestedScrollEnabled={true}
                >
                    <ProductEditForm
                        form={form}
                        onSubmit={handleSubmit}
                        warehousePricesSlot={warehousePricesSlot}
                    />
                </ScrollView>
            ) : (
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color={colors.primary} />
                    <Text style={styles.loadingText}>Загрузка формы...</Text>
                </View>
            )}
        </ReusableModal>
        <CustomAlert
            visible={alertConfig.visible}
            type={alertConfig.type}
            title={alertConfig.title}
            message={alertConfig.message}
            buttons={alertConfig.buttons}
            showCloseButton={alertConfig.showCloseButton}
            onClose={hideCustomAlert}
        />
        </>
    );
});

const createStyles = (colors) => StyleSheet.create({
    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 30,
        minHeight: 200,
    },
    loadingText: {
        marginTop: 12,
        fontSize: 14,
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
    }
});

export default EditProductModal;
