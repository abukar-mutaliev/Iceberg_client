import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ActivityIndicator,
    TouchableOpacity,
    TextInput,
    ScrollView,
    Switch,
    InteractionManager,
    Platform,
} from 'react-native';
import { FontFamily } from '@app/styles/GlobalStyles';
import { useSelector } from 'react-redux';
import { MultipleImageUpload } from '@entities/product/ui/MultipleImageUpload';
import { CategoryPicker } from "@shared/ui/Pickers/CategoryPicker/ui/CategoryPicker";
import { SupplierPicker } from '@shared/ui/Pickers/SupplierPicker';
import { WarehouseSelectionInline } from '@screens/warehouse/ui/WarehouseSelectionScreen';
import { selectUser } from '@entities/auth/model/selectors';
import { updateProductWithImages, uploadProductWithImages } from '@shared/api/uploadHelpers';
import ProductsService from '@entities/product/api/productsApi';
import { ReusableModal } from "@shared/ui/Modal/ui/ReusableModal";
import WarehouseService from '@entities/warehouse/api/warehouseApi';
import { useProductStock } from '@entities/warehouse';
import { AdminWarehouseInfo } from '@widgets/warehouse/AdminWarehouseInfo';
import { CustomAlert } from '@shared/ui/CustomAlert/CustomAlert';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';

const extractCategoryId = (categoryValue) => {
    if (typeof categoryValue === 'number') {
        return categoryValue;
    }

    if (typeof categoryValue === 'string') {
        if (!isNaN(categoryValue)) {
            const numValue = parseInt(categoryValue, 10);
            return numValue;
        }
        return categoryValue;
    }

    if (categoryValue && typeof categoryValue === 'object') {
        if ('id' in categoryValue) {
            return categoryValue.id;
        }
    }

    if (Array.isArray(categoryValue) && categoryValue.length > 0) {
        const firstCategory = categoryValue[0];
        if (firstCategory && typeof firstCategory === 'object' && 'id' in firstCategory) {
            return firstCategory.id;
        } else if (typeof firstCategory === 'number' || typeof firstCategory === 'string') {
            return firstCategory;
        }
    }

    return categoryValue;
};

// Выносим компонент формы в отдельную функцию
const ProductFormContent = React.memo(({
    formData,
    errors,
    isSubmitting,
    isInteracting,
    product,
    canChangeSupplier,
    handleChange,
    handleCategoriesChange,
    handleSupplierChange,
    handleWarehouseQuantitiesChange,
    handleImagesChange,
    handleSubmit,
    handlePublish,
    canPublish,
    submitAction,
    user,
    canManageWarehouseLayout,
    canSetWarehousePrice,
    canChangeStorefrontVisibility,
    allowedWarehouseIds,
    warehousesWithStock,
    totalStock,
    availableStock,
    stockLoading,
    stockError,
    onWarehousePriceUpdated,
    styles,
    colors,
    isDark
}) => {
    const isFormEditable = !isSubmitting && !isInteracting;
    const productId = product?.id;
    const productBasePrice = formData.boxPrice
        ? parseFloat(String(formData.boxPrice).replace(',', '.'))
        : (formData.price && formData.itemsPerBox
            ? parseFloat(String(formData.price).replace(',', '.')) * parseInt(formData.itemsPerBox, 10)
            : null);

    const renderSection = (title, children, zIndex = 1) => (
        <View style={[styles.section, { zIndex }]}>
            <Text style={styles.sectionTitle}>{title}</Text>
            <View style={styles.sectionContent}>
                {children}
            </View>
        </View>
    );

    const renderInputCard = (label, value, onChangeText, placeholder, options = {}) => {
        const {
            keyboardType = 'default',
            multiline = false,
            error = null,
            required = false,
            editable = true
        } = options;

        return (
            <View style={styles.inputCard}>
                <Text style={styles.inputLabel}>
                    {label} {required && <Text style={styles.requiredStar}>*</Text>}
                </Text>
                <TextInput
                    style={[
                        styles.cardInput,
                        multiline && styles.cardInputMultiline,
                        error && styles.cardInputError,
                        !editable && styles.cardInputDisabled
                    ]}
                    value={value}
                    onChangeText={onChangeText}
                    placeholder={placeholder}
                    placeholderTextColor={isDark ? colors.textTertiary : '#999'}
                    keyboardType={keyboardType}
                    multiline={multiline}
                    editable={editable}
                />
                {error ? <Text style={styles.cardErrorText}>{error}</Text> : null}
            </View>
        );
    };

    return (
        <View style={styles.formContainer}>
            {renderSection("📸 Фотографии товара", (
                <View style={styles.photoSection}>
                    <MultipleImageUpload
                        photos={formData.images}
                        setPhotos={handleImagesChange}
                        error={errors.images}
                        maxImages={10}
                    />
                    {errors.images ? (
                        <Text style={styles.sectionError}>{errors.images}</Text>
                    ) : null}
                </View>
            ), 100)}

            {renderSection("ℹ️ Основная информация", (
                <>
                    {renderInputCard(
                        "Название товара",
                        String(formData.name || ''),
                        (text) => handleChange('name', text),
                        "Введите название товара",
                        { multiline: true, error: errors.name, required: true, editable: isFormEditable }
                    )}

                    <View style={styles.pickerCardCategory}>
                        <CategoryPicker
                            selectedCategories={formData.categories || []}
                            onSelectCategories={handleCategoriesChange}
                            error={errors.categories}
                            allowMultiple={true}
                        />
                    </View>

                    {canChangeSupplier && (
                        <View style={styles.pickerCard}>
                            <SupplierPicker
                                selectedSupplier={formData.supplierId}
                                onSelectSupplier={handleSupplierChange}
                                error={errors.supplierId}
                            />
                        </View>
                    )}

                    {renderInputCard(
                        "Описание товара",
                        String(formData.description || ''),
                        (text) => handleChange('description', text),
                        "Добавьте описание (опционально)",
                        { multiline: true, error: errors.description, editable: isFormEditable }
                    )}
                </>
            ), 99)}

            {renderSection("📏 Характеристики", (
                <>
                    {renderInputCard(
                        "Вес",
                        String(formData.weight || ''),
                        (text) => handleChange('weight', text),
                        "Вес в граммах",
                        { keyboardType: "numeric", error: errors.weight, required: true, editable: isFormEditable }
                    )}

                    {renderInputCard(
                        "Количество штук в коробке",
                        String(formData.itemsPerBox || ''),
                        (text) => handleChange('itemsPerBox', text),
                        "Штук в одной коробке",
                        { keyboardType: "numeric", error: errors.itemsPerBox, required: true, editable: isFormEditable }
                    )}
                </>
            ), 98)}

            {renderSection("💰 Ценообразование", (
                <>
                    <View style={styles.priceRow}>
                        <View style={styles.priceColumn}>
                            {renderInputCard(
                                "Цена за штуку",
                                String(formData.price || ''),
                                (text) => handleChange('price', text),
                                "₽",
                                { keyboardType: "numeric", error: errors.price, required: true, editable: isFormEditable }
                            )}
                        </View>
                        <View style={styles.priceColumn}>
                            {renderInputCard(
                                "Цена за коробку",
                                String(formData.boxPrice || ''),
                                (text) => handleChange('boxPrice', text),
                                "Авто",
                                { keyboardType: "numeric", error: errors.boxPrice, editable: isFormEditable }
                            )}
                        </View>
                    </View>
                    {renderInputCard(
                        "Скидка (%)",
                        String(formData.discount || ''),
                        (text) => handleChange('discount', text),
                        "Скидка",
                        { keyboardType: "numeric", error: errors.discount, editable: isFormEditable }
                    )}
                    <View style={styles.additionalPriceInfo}>
                        <Text style={styles.additionalPriceNote}>
                            {productId
                                ? '💡 Закупочные цены складов редактируются в блоке «Управление ценами на складах» ниже'
                                : '💡 Цены для складов указываются при выборе складов'}
                        </Text>
                    </View>
                </>
            ), 97)}

            {canManageWarehouseLayout ? renderSection("📦 Складские запасы", (
                <>
                    <View style={styles.pickerCard}>
                        <WarehouseSelectionInline
                            selectedWarehouseQuantities={formData.warehouseQuantities}
                            onSelectWarehouseQuantities={handleWarehouseQuantitiesChange}
                            basePrice={productBasePrice && !Number.isNaN(productBasePrice) ? productBasePrice : null}
                            isAdmin={user?.role === 'ADMIN'}
                            canSetWarehousePrice={canSetWarehousePrice && !productId}
                            allowedWarehouseIds={allowedWarehouseIds}
                        />
                        {errors.warehouseQuantities ? (
                            <Text style={styles.sectionError}>{errors.warehouseQuantities}</Text>
                        ) : null}
                    </View>

                    {formData.warehouseQuantities?.length > 0 ? (
                        <View style={styles.stockSummaryCard}>
                            <View style={styles.stockSummaryRow}>
                                <Text style={styles.stockSummaryLabel}>Доступно к заказу (главный склад):</Text>
                                <Text style={styles.stockSummaryValue}>
                                    {formData.warehouseQuantities.find((item) => item.isMain)?.quantity || 0} кор.
                                </Text>
                            </View>
                            <View style={styles.stockSummaryRow}>
                                <Text style={styles.stockSummaryLabel}>Всего на складах:</Text>
                                <Text style={styles.stockSummaryValue}>
                                    {formData.warehouseQuantities.reduce((sum, item) => sum + (item.quantity || 0), 0)} кор.
                                </Text>
                            </View>
                        </View>
                    ) : null}
                </>
            ), 96) : null}

            {productId && canManageWarehouseLayout ? (
                <View style={styles.warehousePricesSection}>
                    <AdminWarehouseInfo
                        warehousesWithStock={warehousesWithStock}
                        totalStock={totalStock}
                        availableStock={availableStock}
                        loading={stockLoading}
                        error={stockError}
                        productId={productId}
                        productBasePrice={productBasePrice && !Number.isNaN(productBasePrice) ? productBasePrice : null}
                        canManagePrices={canSetWarehousePrice}
                        onPriceUpdated={onWarehousePriceUpdated}
                        compact
                    />
                </View>
            ) : null}

            {canChangeStorefrontVisibility ? (
                <View style={styles.visibilityCard}>
                    <View style={styles.visibilityText}>
                        <Text style={styles.visibilityTitle}>Показывать на витрине</Text>
                        <Text style={styles.visibilityHint}>
                            {formData.isActive === false
                                ? 'Товар скрыт: покупатели его не увидят. В списке управления он останется.'
                                : 'Товар виден покупателям. Выключите, чтобы снять его с витрины.'}
                        </Text>
                    </View>
                    <Switch
                        value={formData.isActive !== false}
                        onValueChange={(value) => handleChange('isActive', value)}
                        disabled={!isFormEditable}
                        trackColor={{
                            false: isDark ? colors.surfaceElevated : '#767577',
                            true: colors.primary
                        }}
                        thumbColor={
                            Platform.OS === 'android'
                                ? (formData.isActive !== false ? '#FFFFFF' : (isDark ? colors.textSecondary : '#f4f3f4'))
                                : undefined
                        }
                        ios_backgroundColor={isDark ? colors.surfaceElevated : '#3e3e3e'}
                    />
                </View>
            ) : null}

            {canChangeStorefrontVisibility && formData.isActive === false ? (
                <TouchableOpacity
                    style={[styles.submitButton, styles.hideButton, !isFormEditable && styles.disabledButton]}
                    onPress={handleSubmit}
                    activeOpacity={0.7}
                    disabled={!isFormEditable}
                >
                    {isSubmitting && submitAction === 'save' ? (
                        <View style={styles.submitButtonContent}>
                            <ActivityIndicator size="small" color="#FFFFFF" style={styles.submitButtonLoader} />
                            <Text style={styles.submitButtonText}>Сохранение...</Text>
                        </View>
                    ) : (
                        <Text style={styles.submitButtonText}>Сохранить и скрыть с витрины</Text>
                    )}
                </TouchableOpacity>
            ) : canPublish ? (
                <TouchableOpacity
                    style={[styles.submitButton, styles.publishButton, !isFormEditable && styles.disabledButton]}
                    onPress={handlePublish}
                    activeOpacity={0.7}
                    disabled={!isFormEditable}
                >
                    {isSubmitting && submitAction === 'publish' ? (
                        <View style={styles.submitButtonContent}>
                            <ActivityIndicator size="small" color="#FFFFFF" style={styles.submitButtonLoader} />
                            <Text style={styles.submitButtonText}>Сохранение и публикация...</Text>
                        </View>
                    ) : (
                        <Text style={styles.submitButtonText}>Сохранить и опубликовать</Text>
                    )}
                </TouchableOpacity>
            ) : (
                <TouchableOpacity
                    style={[styles.submitButton, !isFormEditable && styles.disabledButton]}
                    onPress={handleSubmit}
                    activeOpacity={0.7}
                    disabled={!isFormEditable}
                >
                    {isSubmitting ? (
                        <View style={styles.submitButtonContent}>
                            <ActivityIndicator size="small" color="#FFFFFF" style={styles.submitButtonLoader} />
                            <Text style={styles.submitButtonText}>Сохранение...</Text>
                        </View>
                    ) : (
                        <Text style={styles.submitButtonText}>
                            {product && product.id ? "Сохранить изменения" : "Добавить товар"}
                        </Text>
                    )}
                </TouchableOpacity>
            )}
        </View>
    );
});

export const EditProductModal = React.memo(({ visible, onClose, product, onSave }) => {
    // Получаем текущего пользователя из редакса авторизации
    const user = useSelector(selectUser);
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const [isModalMounted, setIsModalMounted] = useState(false);
    const [isModalReady, setIsModalReady] = useState(false);
    const [contentReady, setContentReady] = useState(false);
    const [isInteracting, setIsInteracting] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitAction, setSubmitAction] = useState('save');
    const [closeRequestPending, setCloseRequestPending] = useState(false);
    const [alertConfig, setAlertConfig] = useState({
        visible: false,
        type: 'info',
        title: '',
        message: '',
        buttons: [],
        showCloseButton: true,
    });

    // Определяем, может ли пользователь менять поставщика
    const canChangeSupplier = useMemo(() =>
            user && (user.role === 'ADMIN' || user.role === 'EMPLOYEE'),
        [user?.role]
    );
    const canManageWarehouseLayout = canChangeSupplier;
    const canSetWarehousePrice = Boolean(user?.admin?.isSuperAdmin || user?.isSuperAdmin);
    const allowedWarehouseIds = user?.role === 'EMPLOYEE' && user?.employee?.warehouseId
        ? [user.employee.warehouseId]
        : null;
    const canPublishProduct = useMemo(() =>
            user?.role === 'ADMIN' && !!product?.id,
        [user?.role, product?.id]
    );
    const canChangeStorefrontVisibility = useMemo(() => (
        Boolean(user?.admin?.isSuperAdmin || user?.isSuperAdmin)
        && !!product?.id
        && product?.moderationStatus === 'APPROVED'
        && product?.status !== 'ARCHIVED'
    ), [user?.admin?.isSuperAdmin, user?.isSuperAdmin, product?.id, product?.moderationStatus, product?.status]);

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

    const [formData, setFormData] = useState({
        name: '',
        categories: [], // изменено с category на categories для множественного выбора
        weight: '',
        price: '',
        itemsPerBox: '',
        boxPrice: '',
        discount: '',
        stockQuantity: '',
        description: '',
        images: [],
        supplierId: '',
        warehouseQuantities: [], // массив [{warehouseId, quantity}, ...]
        originalImages: []
    });

    const [errors, setErrors] = useState({
        name: '',
        categories: '', // изменено с category на categories
        weight: '',
        price: '',
        itemsPerBox: '',
        boxPrice: '',
        discount: '',
        stockQuantity: '',
        description: '',
        images: '',
        supplierId: '',
        warehouseQuantities: '' // Ошибки для складов с количествами
    });

    const [removedImages, setRemovedImages] = useState([]);
    const [loadingWarehouses, setLoadingWarehouses] = useState(false);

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

    // Инициализация модального окна с защитой от ViewState конфликтов
    useEffect(() => {
        if (visible && !isModalMounted) {
            // Используем InteractionManager для безопасного монтирования
            const mountTask = InteractionManager.runAfterInteractions(() => {
                setIsModalMounted(true);
                
                // Добавляем дополнительную задержку для стабилизации ViewState
                setTimeout(() => {
                    setIsModalReady(true);
                    
                    // И еще одну задержку для контента
                    setTimeout(() => {
                        setContentReady(true);
                    }, Platform.OS === 'android' ? 150 : 100);
                }, Platform.OS === 'android' ? 200 : 100);
            });

            return () => mountTask.cancel();
        } else if (!visible && isModalMounted) {
            // При закрытии сначала скрываем контент
            setContentReady(false);
            setIsInteracting(false);
            
            // Затем с задержкой размонтируем модальное окно
            const unmountTask = InteractionManager.runAfterInteractions(() => {
                setTimeout(() => {
                    setIsModalReady(false);
                    setTimeout(() => {
                        setIsModalMounted(false);
                        setCloseRequestPending(false);
                    }, 100);
                }, 100);
            });

            return () => unmountTask.cancel();
        }
    }, [visible, isModalMounted]);

    // Очищаем данные формы при закрытии модального окна
    useEffect(() => {
        if (!visible) {
            const timer = setTimeout(() => {
                            setFormData({
                name: '',
                categories: [],
                weight: '',
                price: '',
                itemsPerBox: '',
                boxPrice: '',
                discount: '',
                stockQuantity: '',
                description: '',
                images: [],
                originalImages: [],
                supplierId: '',
                warehouseQuantities: []
            });
                setRemovedImages([]);
                setErrors({
                    name: '',
                    categories: '',
                    weight: '',
                    price: '',
                    itemsPerBox: '',
                    boxPrice: '',
                    discount: '',
                    stockQuantity: '',
                    description: '',
                    images: '',
                    supplierId: '',
                    warehouseQuantities: ''
                });
            }, 300);

            return () => clearTimeout(timer);
        }
    }, [visible]);

    // Функция для загрузки складов продукта с количествами
    const loadProductWarehouses = useCallback(async (productId) => {
        try {
            setLoadingWarehouses(true);
            const response = await WarehouseService.getProductStock(productId, { includeInactive: true });
            const stocks = response?.data?.stocks;
            if (Array.isArray(stocks) && stocks.length > 0) {
                return stocks.map((stock) => ({
                    warehouseId: stock.warehouseId,
                    quantity: stock.quantity || 0,
                    reserved: stock.reserved || 0,
                    isMain: Boolean(stock.isMain),
                    warehousePrice: stock.priceInfo?.warehousePrice ?? null
                }));
            }
            return [];
        } catch {
            return [];
        } finally {
            setLoadingWarehouses(false);
        }
    }, []);

    // Инициализируем данные формы при изменении product или visible
    useEffect(() => {
        if (product && visible) {
            // Извлекаем категории из продукта
            let categoryIds = [];
            if (product.categories && Array.isArray(product.categories)) {
                categoryIds = product.categories.map(cat => {
                    if (typeof cat === 'object' && cat.id) {
                        return cat.id;
                    } else if (typeof cat === 'number') {
                        return cat;
                    } else if (typeof cat === 'string' && !isNaN(cat)) {
                        return parseInt(cat, 10);
                    }
                    return null;
                }).filter(Boolean);
            } else if (product.category) {
                const categoryId = extractCategoryId(product.category);
                if (categoryId) categoryIds = [categoryId];
            }

            // Подготавливаем массив изображений
            let imagesList = [];
            if (product.images && Array.isArray(product.images) && product.images.length > 0) {
                imagesList = product.images.map(img =>
                    typeof img === 'string' ? img : (img.uri || '')
                ).filter(Boolean);
            } else if (product.image) {
                const imgUri = typeof product.image === 'string'
                    ? product.image
                    : (product.image.uri || '');

                if (imgUri) {
                    imagesList = [imgUri];
                }
            }

            // Правильное получение ID поставщика из объекта product
            let supplierId = '';
            if (product.supplierId) {
                // Если это прямое значение supplierId
                supplierId = product.supplierId.toString();
            } else if (product.supplier && product.supplier.id) {
                // Если поставщик представлен как объект
                supplierId = product.supplier.id.toString();
            }

            // Для поставщика при PENDING/REJECTED показываем предложенные цены,
            // иначе кажется, что изменения "не сохранились" (так как approved-цены остаются прежними до модерации).
            const shouldUseSupplierProposedPrices =
                user?.role === 'SUPPLIER' && product?.moderationStatus !== 'APPROVED';
            const initialPrice = shouldUseSupplierProposedPrices && product?.supplierProposedPrice !== undefined && product?.supplierProposedPrice !== null
                ? product.supplierProposedPrice
                : product.price;
            const initialBoxPrice = shouldUseSupplierProposedPrices && product?.supplierProposedBoxPrice !== undefined && product?.supplierProposedBoxPrice !== null
                ? product.supplierProposedBoxPrice
                : product.boxPrice;

            // Инициализируем базовые данные формы
            const baseFormData = {
                name: product.name || '',
                categories: categoryIds,
                weight: product.weight ? product.weight.toString() : '',
                price: initialPrice ? initialPrice.toString() : '',
                itemsPerBox: product.itemsPerBox ? product.itemsPerBox.toString() : '1',
                boxPrice: initialBoxPrice ? initialBoxPrice.toString() : '',
                discount: product.discount ? product.discount.toString() : '',
                stockQuantity: product.stockQuantity ? product.stockQuantity.toString() : '',
                description: product.description || '',
                images: imagesList,
                originalImages: [...imagesList], // Сохраняем копию для отслеживания удаленных
                supplierId: supplierId,
                warehouseQuantities: [], // Будем загружать асинхронно
                isActive: product.isActive !== false
            };

            setFormData(baseFormData);

            // Загружаем склады продукта с количествами асинхронно
            if (product.id) {
                loadProductWarehouses(product.id).then(warehouseQuantities => {
                    setFormData(prev => ({
                        ...prev,
                        warehouseQuantities: warehouseQuantities
                    }));
                });
            }

            // Сбрасываем список удаленных изображений и ошибки
            setRemovedImages([]);
            setErrors({
                name: '',
                categories: '',
                weight: '',
                price: '',
                discount: '',
                stockQuantity: '',
                description: '',
                images: '',
                supplierId: ''
            });
        }
    }, [product, visible, loadProductWarehouses, user?.role]);

    // Улучшенный handleClose с защитой от повторных вызовов
    const handleClose = useCallback(() => {
        if (closeRequestPending || isSubmitting) {
            return;
        }

        setCloseRequestPending(true);
        setIsInteracting(true);

        // Используем InteractionManager для безопасного закрытия
        InteractionManager.runAfterInteractions(() => {
            setTimeout(() => {
                if (onClose && typeof onClose === 'function') {
                    onClose();
                }
            }, 100);
        });
    }, [onClose, closeRequestPending, isSubmitting]);

    const finalizeSave = useCallback((updatedProductData) => {
        handleClose();
        setTimeout(() => {
            if (onSave && typeof onSave === 'function') {
                onSave(updatedProductData);
            }
        }, 100);
    }, [handleClose, onSave]);

    // Защищенный handleChange с блокировкой взаимодействий
    const handleChange = useCallback((field, value) => {
        if (isSubmitting || isInteracting) {
            return;
        }

        setFormData(prev => {
            const newData = {
                ...prev,
                [field]: value
            };

            // Автоматически рассчитываем рекомендуемую цену за коробку
            if (field === 'price' || field === 'itemsPerBox') {
                const priceStr = field === 'price' ? value : prev.price;
                const itemsStr = field === 'itemsPerBox' ? value : prev.itemsPerBox;

                // Очищаем строки от нечисловых символов
                const price = parseFloat(priceStr.toString().replace(/[^0-9.,]/g, '').replace(',', '.'));
                const itemsPerBox = parseInt(itemsStr.toString().replace(/[^0-9]/g, ''));

                if (!isNaN(price) && !isNaN(itemsPerBox) && itemsPerBox > 0 && price > 0) {
                    // Расчетная цена за коробку = цена за штуку * количество штук
                    const calculatedBoxPrice = price * itemsPerBox;

                    // Устанавливаем полную стоимость (100%) при изменении price или itemsPerBox
                    newData.boxPrice = calculatedBoxPrice.toFixed(2);
                }
            }

            return newData;
        });

        // Сбрасываем ошибку поля при изменении
        setErrors(prev => ({
            ...prev,
            [field]: ''
        }));
    }, [isSubmitting, isInteracting]);

    // Обработчик изменения категорий
    const handleCategoriesChange = useCallback((categoryIds) => {
        setFormData(prev => {
            const newCategories = Array.isArray(categoryIds) ? categoryIds : [categoryIds];
            return {
                ...prev,
                categories: newCategories
            };
        });

        // Сбрасываем ошибку
        setErrors(prev => ({ ...prev, categories: '' }));
    }, []);

    // Обработчик изменения поставщика
    const handleSupplierChange = useCallback((supplierId) => {
        setFormData(prev => ({
            ...prev,
            supplierId: supplierId
        }));
        setErrors(prev => ({ ...prev, supplierId: '' }));
    }, []);

    // Обработчик изменения складов с количествами
    const handleWarehouseQuantitiesChange = useCallback((warehouseQuantities) => {
        setFormData(prev => ({
            ...prev,
            warehouseQuantities: warehouseQuantities
        }));
        setErrors(prev => ({ ...prev, warehouseQuantities: '' }));
    }, []);

    const handleWarehousePriceUpdated = useCallback(async () => {
        refreshProductStock();
        if (!product?.id) return;
        const warehouseQuantities = await loadProductWarehouses(product.id);
        setFormData((prev) => ({
            ...prev,
            warehouseQuantities,
        }));
    }, [product?.id, refreshProductStock, loadProductWarehouses]);

    useEffect(() => {
        if (formData.warehouseQuantities && formData.warehouseQuantities.length > 0) {
            const catalogBoxes = formData.warehouseQuantities.find((item) => item.isMain)?.quantity ?? 0;
            const nextValue = String(catalogBoxes);
            if (formData.stockQuantity !== nextValue) {
                setFormData(prev => ({
                    ...prev,
                    stockQuantity: nextValue
                }));
            }
        }
    }, [formData.warehouseQuantities]);

    // Обработчик изменения изображений
    const handleImagesChange = useCallback((newImages) => {
        setFormData(prev => {
            // Определяем, какие изображения были удалены
            const deletedImages = prev.originalImages.filter(
                originalImg => !newImages.includes(originalImg)
            );

            // Добавляем удаленные изображения в список для отправки на сервер
            setRemovedImages(oldRemoved => [...oldRemoved, ...deletedImages]);

            return {
                ...prev,
                images: newImages
            };
        });

        setErrors(prev => ({ ...prev, images: '' }));
    }, []);

    // Валидация формы
    const validateForm = useCallback(() => {
        let isValid = true;
        const newErrors = {};

        if (!formData.name || !formData.name.trim()) {
            newErrors.name = 'Введите название товара';
            isValid = false;
        }

        if (!formData.categories || formData.categories.length === 0) {
            newErrors.categories = 'Выберите хотя бы одну категорию товара';
            isValid = false;
        }

        if (!formData.price) {
            newErrors.price = 'Введите цену за штуку';
            isValid = false;
        } else if (typeof formData.price === 'string') {
            if (!formData.price.trim()) {
                newErrors.price = 'Введите цену за штуку';
                isValid = false;
            } else if (isNaN(parseFloat(formData.price.replace(/[^0-9,.]/g, '')))) {
                newErrors.price = 'Цена должна быть числом';
                isValid = false;
            }
        } else if (typeof formData.price !== 'number') {
            newErrors.price = 'Некорректный формат цены';
            isValid = false;
        }

        if (!formData.itemsPerBox) {
            newErrors.itemsPerBox = 'Введите количество штук в коробке';
            isValid = false;
        } else if (typeof formData.itemsPerBox === 'string') {
            if (!formData.itemsPerBox.trim()) {
                newErrors.itemsPerBox = 'Введите количество штук в коробке';
                isValid = false;
            } else {
                const itemsPerBox = parseInt(formData.itemsPerBox);
                if (isNaN(itemsPerBox) || itemsPerBox < 1) {
                    newErrors.itemsPerBox = 'Количество штук должно быть больше 0';
                    isValid = false;
                }
            }
        } else if (typeof formData.itemsPerBox !== 'number') {
            newErrors.itemsPerBox = 'Некорректный формат количества штук';
            isValid = false;
        }

        if (formData.boxPrice) {
            if (typeof formData.boxPrice === 'string') {
                if (formData.boxPrice.trim() && isNaN(parseFloat(formData.boxPrice.replace(/[^0-9,.]/g, '')))) {
                    newErrors.boxPrice = 'Цена за коробку должна быть числом';
                    isValid = false;
                }
            } else if (typeof formData.boxPrice !== 'number' && formData.boxPrice !== null) {
                newErrors.boxPrice = 'Некорректный формат цены за коробку';
                isValid = false;
            }
        }

        if (formData.weight) {
            if (typeof formData.weight === 'string') {
                if (formData.weight.trim() && isNaN(parseFloat(formData.weight.replace(/[^0-9,.]/g, '')))) {
                    newErrors.weight = 'Вес должен быть числом';
                    isValid = false;
                }
            } else if (typeof formData.weight !== 'number' && formData.weight !== null) {
                newErrors.weight = 'Некорректный формат веса';
                isValid = false;
            }
        }

        if (canManageWarehouseLayout) {
            const items = formData.warehouseQuantities || [];
            if (items.length === 0) {
                newErrors.warehouseQuantities = "Выберите склады и укажите количество коробок";
                isValid = false;
            }
        }

        if (formData.discount) {
            if (typeof formData.discount === 'string') {
                if (formData.discount.trim() && isNaN(parseFloat(formData.discount.replace(/[^0-9,.]/g, '')))) {
                    newErrors.discount = 'Скидка должна быть числом';
                    isValid = false;
                }
            } else if (typeof formData.discount !== 'number' && formData.discount !== null) {
                newErrors.discount = 'Некорректный формат скидки';
                isValid = false;
            }
        }

        if (!formData.images || formData.images.length === 0) {
            newErrors.images = 'Добавьте хотя бы одно изображение товара';
            isValid = false;
        }

        // Валидация поставщика только для админов и сотрудников
        if (canChangeSupplier && !formData.supplierId) {
            newErrors.supplierId = 'Выберите поставщика';
            isValid = false;
        }

        setErrors(newErrors);
        return isValid;
    }, [formData, canChangeSupplier, canManageWarehouseLayout]);

    // ИСПРАВЛЕННЫЙ обработчик отправки формы
    const handleSubmit = useCallback(async (options = {}) => {
        const shouldPublish = options?.publish === true;
        const isValid = validateForm();

        if (!isValid || isSubmitting || isInteracting) {
            return;
        }

        setSubmitAction(shouldPublish ? 'publish' : 'save');
        setIsSubmitting(true);
        setIsInteracting(true);

        try {
            // Готовим данные для отправки
            const hasWarehouseQuantities = formData.warehouseQuantities.length > 0;
            const productData = {
                name: formData.name,
                categories: formData.categories, // отправляем массив категорий
                price: formData.price,
                itemsPerBox: formData.itemsPerBox,
                boxPrice: formData.boxPrice || null,
                stockQuantity: formData.stockQuantity,
                weight: formData.weight || null,
                discount: formData.discount || null,
                description: formData.description || '',
                supplierId: canChangeSupplier ? formData.supplierId : undefined,
            };

            if (canChangeStorefrontVisibility) {
                productData.isActive = formData.isActive !== false;
            }

            if (canManageWarehouseLayout && hasWarehouseQuantities) {
                const payload = formData.warehouseQuantities.map((item) => ({
                    warehouseId: item.warehouseId,
                    quantity: item.quantity,
                    ...(canSetWarehousePrice && item.warehousePrice != null
                        ? { warehousePrice: item.warehousePrice }
                        : {})
                }));
                productData.warehouses = JSON.stringify(payload);
                if (product && product.id) {
                    productData.warehouseStocks = payload;
                }
            }

            let result;

            if (product && product.id) {
                result = await updateProductWithImages({
                    productId: product.id,
                    formData: productData,
                    images: formData.images || [],
                    removeImages: removedImages || []
                });
            } else {
                result = await uploadProductWithImages({
                    formData: productData,
                    images: formData.images || []
                });
            }

            // Проверяем результат
            if (result && (result.status === 'success' || result.success)) {
                const hideFromStorefront = canChangeStorefrontVisibility && formData.isActive === false;
                const publishRequested = shouldPublish && !hideFromStorefront;

                if (publishRequested && product?.id && user?.role === 'ADMIN') {
                    const publishPrice = parseFloat(productData.price);
                    const publishItemsPerBox = parseInt(productData.itemsPerBox, 10) || 1;
                    const publishBoxPrice = productData.boxPrice
                        ? parseFloat(productData.boxPrice)
                        : publishPrice * publishItemsPerBox;

                    await ProductsService.moderateProduct(product.id, {
                        action: 'approve',
                        price: publishPrice,
                        boxPrice: publishBoxPrice
                    });
                }

                const apiUpdatedProduct =
                    result?.data?.product ||
                    result?.product ||
                    result?.data?.data?.product ||
                    null;

                // Готовим финальные данные продукта для передачи в родительский компонент
                const updatedProductData = {
                    ...product, // Сохраняем все существующие данные
                    ...(apiUpdatedProduct || {}), // Приоритет отдаем реальному ответу API
                    ...productData, // Перезаписываем обновленными данными
                    // Обновляем специфичные поля с правильными типами
                    price: parseFloat(productData.price) || product?.price || 0,
                    itemsPerBox: parseInt(productData.itemsPerBox, 10) || product?.itemsPerBox || 1,
                    boxPrice: productData.boxPrice ? parseFloat(productData.boxPrice) : (product?.boxPrice || null),
                    weight: productData.weight ? parseFloat(productData.weight) : (product?.weight || null),
                    discount: productData.discount ? parseFloat(productData.discount) : (product?.discount || null),
                    stockQuantity: parseInt(productData.stockQuantity, 10) || product?.stockQuantity || 0,
                    images: formData.images, // Обновленные изображения
                    isActive: publishRequested
                        ? true
                        : (canChangeStorefrontVisibility ? formData.isActive !== false : product?.isActive),
                    moderationStatus: publishRequested ? 'APPROVED' : product?.moderationStatus,
                };

                if (apiUpdatedProduct?.supplierProposedPrice !== undefined) {
                    updatedProductData.supplierProposedPrice = apiUpdatedProduct.supplierProposedPrice;
                }
                if (apiUpdatedProduct?.supplierProposedBoxPrice !== undefined) {
                    updatedProductData.supplierProposedBoxPrice = apiUpdatedProduct.supplierProposedBoxPrice;
                }

                if (user?.role === 'SUPPLIER') {
                    showCustomAlert({
                        type: 'info',
                        title: 'Изменения отправлены на модерацию',
                        message: 'Товар будет опубликован после повторного одобрения администратором.',
                        buttons: [{
                            text: 'OK',
                            style: 'primary',
                            onPress: () => finalizeSave(updatedProductData),
                        }],
                        showCloseButton: false,
                    });
                } else if (hideFromStorefront) {
                    showCustomAlert({
                        type: 'success',
                        title: 'Товар скрыт с витрины',
                        message: 'Покупатели больше не увидят этот товар. Вернуть его можно тем же переключателем.',
                        buttons: [{
                            text: 'OK',
                            style: 'primary',
                            onPress: () => finalizeSave(updatedProductData),
                        }],
                        showCloseButton: false,
                    });
                } else if (publishRequested && user?.role === 'ADMIN') {
                    showCustomAlert({
                        type: 'success',
                        title: 'Товар опубликован',
                        message: 'Изменения сохранены, товар опубликован в витрине.',
                        buttons: [{
                            text: 'OK',
                            style: 'primary',
                            onPress: () => finalizeSave(updatedProductData),
                        }],
                        showCloseButton: false,
                    });
                } else {
                    finalizeSave(updatedProductData);
                }

            } else {
                // Обработка ошибки
                let errorMessage = "Произошла ошибка при сохранении товара";

                if (result && result.message) {
                    errorMessage = result.message;
                } else if (result && result.error) {
                    errorMessage = result.error;
                }

                if (result && result.networkError) {
                    errorMessage = "Не удалось подключиться к серверу. Проверьте соединение с интернетом.";
                }

                showCustomAlert({
                    type: 'error',
                    title: 'Ошибка',
                    message: errorMessage,
                    buttons: [{ text: 'OK', style: 'primary' }],
                });
            }
        } catch (error) {
            const errorMessage = error?.message || "Произошла ошибка при сохранении данных";
            showCustomAlert({
                type: 'error',
                title: 'Ошибка',
                message: errorMessage,
                buttons: [{ text: 'OK', style: 'primary' }],
            });
        } finally {
            setIsSubmitting(false);
            setIsInteracting(false);
            setSubmitAction('save');
        }
    }, [formData, product, removedImages, validateForm, isSubmitting, isInteracting, user?.role, canChangeSupplier, canManageWarehouseLayout, canSetWarehousePrice, canChangeStorefrontVisibility, finalizeSave, showCustomAlert]);

    // Не рендерим ничего, если модальное окно не видимо или не готово
    if (!visible || !isModalReady) {
        return null;
    }

    return (
        <>
        <ReusableModal
            visible={visible && isModalReady && isModalMounted}
            onClose={handleClose}
            title={product && product.id ? "Внести изменения товара" : "Добавить товар"}
            height={90}
            // Добавляем специальные настройки для предотвращения ViewState конфликтов
            disableSwipe={isInteracting || isSubmitting}
            fullScreenOnKeyboard={Platform.OS === 'android'}
        >
            {contentReady ? (
                <ScrollView
                    style={{flex: 1}}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{paddingBottom: 20}}
                    // Добавляем дополнительные настройки для стабильности
                    removeClippedSubviews={false}
                    keyboardDismissMode="interactive"
                    showsVerticalScrollIndicator={false}
                    nestedScrollEnabled={true}
                >
                    <ProductFormContent
                        formData={formData}
                        errors={errors}
                        isSubmitting={isSubmitting}
                        isInteracting={isInteracting}
                        product={product}
                        canChangeSupplier={canChangeSupplier}
                        handleChange={handleChange}
                        handleCategoriesChange={handleCategoriesChange}
                        handleSupplierChange={handleSupplierChange}
                        handleWarehouseQuantitiesChange={handleWarehouseQuantitiesChange}
                        handleImagesChange={handleImagesChange}
                        handleSubmit={() => handleSubmit({ publish: false })}
                        handlePublish={() => handleSubmit({ publish: true })}
                        canPublish={canPublishProduct}
                        submitAction={submitAction}
                        user={user}
                        canManageWarehouseLayout={canManageWarehouseLayout}
                        canSetWarehousePrice={canSetWarehousePrice}
                        canChangeStorefrontVisibility={canChangeStorefrontVisibility}
                        allowedWarehouseIds={allowedWarehouseIds}
                        warehousesWithStock={warehousesWithStock}
                        totalStock={totalStock}
                        availableStock={availableStock}
                        stockLoading={stockLoading}
                        stockError={stockError}
                        onWarehousePriceUpdated={handleWarehousePriceUpdated}
                        styles={styles}
                        colors={colors}
                        isDark={isDark}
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

const createStyles = (colors, isDark) => StyleSheet.create({
    formContainer: {
        padding: 16,
    },

    // Section Styles
    section: {
        marginBottom: 24,
    },
    sectionTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProDisplay,
        marginBottom: 12,
        paddingLeft: 4,
    },
    sectionContent: {
        gap: 12,
    },
    sectionError: {
        color: colors.error,
        fontSize: 13,
        marginTop: 8,
        paddingLeft: 4,
        fontFamily: FontFamily.sFProText,
    },

    // Photo Section
    photoSection: {
        backgroundColor: isDark ? colors.surface : '#FFFFFF',
        borderRadius: 16,
        padding: 8,
        maxHeight: 200,
        borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
        borderColor: isDark ? colors.border : 'transparent',
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: isDark ? 0 : 0.06,
                shadowRadius: 12,
            },
            android: {
                elevation: isDark ? 0 : 2,
            },
        }),
    },

    // Input Card Styles
    inputCard: {
        backgroundColor: isDark ? colors.surface : '#FFFFFF',
        borderRadius: 12,
        padding: 16,
        borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
        borderColor: isDark ? colors.border : 'transparent',
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: isDark ? 0 : 0.05,
                shadowRadius: 8,
            },
            android: {
                elevation: isDark ? 0 : 1,
            },
        }),
    },
    inputLabel: {
        fontSize: 13,
        fontWeight: '600',
        color: colors.textSecondary,
        marginBottom: 8,
        fontFamily: FontFamily.sFProText,
    },
    requiredStar: {
        color: colors.error,
    },
    cardInput: {
        fontSize: 16,
        color: colors.textPrimary,
        paddingVertical: 8,
        paddingHorizontal: 12,
        backgroundColor: isDark ? colors.surfaceElevated : '#F5F7FA',
        borderRadius: 8,
        borderWidth: 1,
        borderColor: isDark ? colors.border : '#E8ECF1',
        fontFamily: FontFamily.sFProText,
        minHeight: 44,
    },
    cardInputMultiline: {
        minHeight: 80,
        textAlignVertical: 'top',
        paddingTop: 12,
    },
    cardInputError: {
        borderColor: colors.error,
        backgroundColor: isDark ? (colors.errorSubtle || 'rgba(255, 59, 48, 0.12)') : '#FFF5F5',
    },
    cardInputDisabled: {
        backgroundColor: isDark ? colors.surfaceSecondary || colors.surfaceElevated : '#F5F7FA',
        color: colors.textTertiary,
    },
    cardErrorText: {
        color: colors.error,
        fontSize: 12,
        marginTop: 6,
        paddingLeft: 4,
        fontFamily: FontFamily.sFProText,
    },

    // Picker Card
    pickerCard: {
        backgroundColor: isDark ? colors.surface : '#FFFFFF',
        borderRadius: 12,
        padding: 16,
        borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
        borderColor: isDark ? colors.border : 'transparent',
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: isDark ? 0 : 0.05,
                shadowRadius: 8,
            },
            android: {
                elevation: isDark ? 0 : 1,
            },
        }),
    },
    pickerCardCategory: {
        backgroundColor: isDark ? colors.surface : '#FFFFFF',
        borderRadius: 12,
        padding: 16,
        zIndex: 1000,
        borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
        borderColor: isDark ? colors.border : 'transparent',
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: isDark ? 0 : 0.05,
                shadowRadius: 8,
            },
            android: {
                elevation: isDark ? 0 : 10,
            },
        }),
    },

    // Price Row
    priceRow: {
        flexDirection: 'row',
        gap: 12,
    },
    priceColumn: {
        flex: 1,
    },
    additionalPriceInfo: {
        backgroundColor: isDark ? 'rgba(255, 210, 74, 0.12)' : '#FFF9E6',
        borderRadius: 12,
        padding: 12,
        borderWidth: 1,
        borderColor: isDark ? 'rgba(255, 210, 74, 0.35)' : '#FFE08A',
        marginTop: 8,
    },
    additionalPriceNote: {
        fontSize: 13,
        color: isDark ? '#FFD24A' : '#856404',
        fontFamily: FontFamily.sFProText,
        lineHeight: 18,
    },

    warehousePricesSection: {
        marginTop: 8,
        marginBottom: 8,
    },

    // Stock Summary
    stockSummaryCard: {
        backgroundColor: isDark ? 'rgba(56, 189, 248, 0.12)' : '#F0F9FF',
        borderRadius: 12,
        padding: 16,
        borderWidth: 1,
        borderColor: isDark ? 'rgba(56, 189, 248, 0.35)' : '#BAE6FD',
    },
    stockSummaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    stockSummaryLabel: {
        fontSize: 14,
        color: isDark ? '#7DD3FC' : '#0369A1',
        fontWeight: '600',
        fontFamily: FontFamily.sFProText,
    },
    stockSummaryValue: {
        fontSize: 18,
        color: isDark ? '#7DD3FC' : '#0369A1',
        fontWeight: '700',
        fontFamily: FontFamily.sFProDisplay,
    },

    // Submit Button
    submitButton: {
        backgroundColor: colors.primary,
        height: 56,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 24,
        marginBottom: 16,
        ...Platform.select({
            ios: {
                shadowColor: colors.primary,
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: isDark ? 0 : 0.3,
                shadowRadius: 12,
            },
            android: {
                elevation: isDark ? 0 : 6,
            },
        }),
    },
    visibilityCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: isDark ? colors.surface : '#FFFFFF',
        borderRadius: 12,
        padding: 16,
        marginBottom: 8,
        borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
        borderColor: isDark ? colors.border : 'transparent',
        gap: 12,
    },
    visibilityText: {
        flex: 1,
    },
    visibilityTitle: {
        fontSize: 16,
        fontWeight: '700',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProDisplay,
        marginBottom: 4,
    },
    visibilityHint: {
        fontSize: 13,
        lineHeight: 18,
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
    },
    hideButton: {
        backgroundColor: colors.warning || '#F59E0B',
        ...Platform.select({
            ios: {
                shadowColor: colors.warning || '#F59E0B',
            },
            android: {},
        }),
    },
    publishButton: {
        flex: 1,
        marginTop: 0,
        marginBottom: 0,
        backgroundColor: colors.success || '#16A34A',
        ...Platform.select({
            ios: {
                shadowColor: colors.success || '#16A34A',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: isDark ? 0 : 0.25,
                shadowRadius: 12,
            },
            android: {
                elevation: isDark ? 0 : 6,
            },
        }),
    },
    disabledButton: {
        backgroundColor: isDark ? colors.surfaceElevated : '#C7C7CC',
        ...Platform.select({
            ios: {
                shadowOpacity: isDark ? 0 : 0.1,
            },
            android: {
                elevation: isDark ? 0 : 2,
            },
        }),
    },
    submitButtonContent: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    submitButtonLoader: {
        marginRight: 10,
    },
    submitButtonText: {
        color: '#FFFFFF',
        fontSize: 17,
        fontWeight: '600',
        fontFamily: FontFamily.sFProDisplay,
    },

    // Loading State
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

export default React.memo(EditProductModal);