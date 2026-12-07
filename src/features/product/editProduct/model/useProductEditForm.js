import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { updateProductWithImages, uploadProductWithImages } from '@entities/product/api/uploadHelpers';
import ProductsService from '@entities/product/api/productsApi';
import {
    createEmptyFormData,
    createEmptyErrors,
    buildFormData,
    loadProductStocks,
    applyFieldChange,
    validateProductForm,
    buildProductPayload,
    mergeSavedProduct,
    getSaveErrorMessage,
} from './productForm';

/**
 * Единая модель формы правки товара. Её используют и модальное окно
 * (EditProductModal), и админская страница товара.
 *
 * @param {Object} params
 * @param {Object|null} params.product - товар, который правим
 * @param {boolean} [params.active] - форма сейчас показана; данные заполняются при active && product
 * @param {Object|null} params.user - текущий пользователь, от него зависят права
 * @param {boolean} [params.allowPublish] - админ может сохранить и сразу опубликовать
 * @param {boolean} [params.withSku] - показывать и отправлять артикул
 * @param {boolean} [params.isLocked] - внешняя блокировка ввода (например, окно закрывается)
 */
export const useProductEditForm = ({
    product,
    active = true,
    user,
    allowPublish = true,
    withSku = false,
    isLocked = false,
}) => {
    const [formData, setFormData] = useState(createEmptyFormData);
    const [errors, setErrors] = useState(createEmptyErrors);
    const [removedImages, setRemovedImages] = useState([]);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitAction, setSubmitAction] = useState('save');

    const isMountedRef = useRef(true);
    const stocksRequestRef = useRef(0);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const userRole = user?.role;
    const isSuperAdmin = Boolean(user?.admin?.isSuperAdmin || user?.isSuperAdmin);

    // Поставщика и раскладку по складам меняют только админы и сотрудники
    const canChangeSupplier = Boolean(user && (userRole === 'ADMIN' || userRole === 'EMPLOYEE'));
    const canManageWarehouseLayout = canChangeSupplier;
    const canSetWarehousePrice = isSuperAdmin;
    const employeeWarehouseId = userRole === 'EMPLOYEE' ? user?.employee?.warehouseId : null;
    const allowedWarehouseIds = useMemo(
        () => (employeeWarehouseId ? [employeeWarehouseId] : null),
        [employeeWarehouseId]
    );
    const canPublish = allowPublish && userRole === 'ADMIN' && !!product?.id;
    const canChangeStorefrontVisibility = isSuperAdmin
        && !!product?.id
        && product?.moderationStatus === 'APPROVED'
        && product?.status !== 'ARCHIVED';

    const reset = useCallback(() => {
        stocksRequestRef.current += 1;
        setFormData(createEmptyFormData());
        setRemovedImages([]);
        setErrors(createEmptyErrors());
    }, []);

    // Заполняем форму, когда она показана и товар известен
    useEffect(() => {
        if (!product || !active) return;

        setFormData(buildFormData(product, { userRole }));

        if (product.id) {
            const requestId = ++stocksRequestRef.current;
            loadProductStocks(product.id).then((warehouseQuantities) => {
                if (!isMountedRef.current || stocksRequestRef.current !== requestId) return;
                setFormData(prev => ({
                    ...prev,
                    warehouseQuantities
                }));
            });
        }

        setRemovedImages([]);
        setErrors(createEmptyErrors());
    }, [product, active, userRole]);

    // Количество для каталога — остаток главного склада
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

    const handleChange = useCallback((field, value) => {
        if (isSubmitting || isLocked) {
            return;
        }

        setFormData(prev => applyFieldChange(prev, field, value));
        setErrors(prev => ({
            ...prev,
            [field]: ''
        }));
    }, [isSubmitting, isLocked]);

    const handleCategoriesChange = useCallback((categoryIds) => {
        setFormData(prev => ({
            ...prev,
            categories: Array.isArray(categoryIds) ? categoryIds : [categoryIds]
        }));
        setErrors(prev => ({ ...prev, categories: '' }));
    }, []);

    const handleSupplierChange = useCallback((supplierId) => {
        setFormData(prev => ({
            ...prev,
            supplierId
        }));
        setErrors(prev => ({ ...prev, supplierId: '' }));
    }, []);

    const handleWarehouseQuantitiesChange = useCallback((warehouseQuantities) => {
        setFormData(prev => ({
            ...prev,
            warehouseQuantities
        }));
        setErrors(prev => ({ ...prev, warehouseQuantities: '' }));
    }, []);

    const handleImagesChange = useCallback((newImages) => {
        setFormData(prev => {
            // Изображения, которые были у товара и пропали из списка, нужно удалить на сервере
            const deletedImages = prev.originalImages.filter(
                originalImg => !newImages.includes(originalImg)
            );
            setRemovedImages(oldRemoved => [...oldRemoved, ...deletedImages]);

            return {
                ...prev,
                images: newImages
            };
        });

        setErrors(prev => ({ ...prev, images: '' }));
    }, []);

    /** Перечитать остатки по складам, например после изменения складской цены. */
    const reloadWarehouseQuantities = useCallback(async () => {
        if (!product?.id) return;
        const warehouseQuantities = await loadProductStocks(product.id);
        if (!isMountedRef.current) return;
        setFormData((prev) => ({
            ...prev,
            warehouseQuantities,
        }));
    }, [product?.id]);

    /**
     * Проверить и сохранить форму.
     * @returns {Promise<{status: 'success', outcome: string, product: Object}
     *   | {status: 'error', message: string}
     *   | {status: 'invalid'} | {status: 'busy'}>}
     * outcome: 'moderation' | 'hidden' | 'published' | 'saved' (см. getSaveNotice).
     */
    const submit = useCallback(async (options = {}) => {
        const shouldPublish = options?.publish === true && canPublish;
        const validation = validateProductForm(formData, { canChangeSupplier, canManageWarehouseLayout });
        setErrors(validation.errors);

        if (!validation.isValid) {
            return { status: 'invalid' };
        }
        if (isSubmitting || isLocked) {
            return { status: 'busy' };
        }

        setSubmitAction(shouldPublish ? 'publish' : 'save');
        setIsSubmitting(true);

        try {
            const isExisting = Boolean(product && product.id);
            const productData = buildProductPayload(formData, {
                isExisting,
                withSku,
                canChangeSupplier,
                canChangeStorefrontVisibility,
                canManageWarehouseLayout,
                canSetWarehousePrice,
            });

            const result = isExisting
                ? await updateProductWithImages({
                    productId: product.id,
                    formData: productData,
                    images: formData.images || [],
                    removeImages: removedImages || []
                })
                : await uploadProductWithImages({
                    formData: productData,
                    images: formData.images || []
                });

            if (!(result && (result.status === 'success' || result.success))) {
                return { status: 'error', message: getSaveErrorMessage(result) };
            }

            const hideFromStorefront = canChangeStorefrontVisibility && formData.isActive === false;
            const publishRequested = shouldPublish && !hideFromStorefront;

            if (publishRequested && isExisting && userRole === 'ADMIN') {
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

            const savedProduct = mergeSavedProduct({
                product,
                apiUpdatedProduct,
                productData,
                formData,
                publishRequested,
                canChangeStorefrontVisibility,
            });

            let outcome = 'saved';
            if (userRole === 'SUPPLIER') outcome = 'moderation';
            else if (hideFromStorefront) outcome = 'hidden';
            else if (publishRequested && userRole === 'ADMIN') outcome = 'published';

            return { status: 'success', outcome, product: savedProduct };
        } catch (error) {
            return {
                status: 'error',
                message: error?.message || 'Произошла ошибка при сохранении данных',
            };
        } finally {
            if (isMountedRef.current) {
                setIsSubmitting(false);
                setSubmitAction('save');
            }
        }
    }, [
        formData,
        product,
        removedImages,
        isSubmitting,
        isLocked,
        userRole,
        withSku,
        canPublish,
        canChangeSupplier,
        canManageWarehouseLayout,
        canSetWarehousePrice,
        canChangeStorefrontVisibility,
    ]);

    return {
        product,
        user,
        formData,
        errors,
        isSubmitting,
        isLocked,
        submitAction,
        withSku,

        canChangeSupplier,
        canManageWarehouseLayout,
        canSetWarehousePrice,
        canPublish,
        canChangeStorefrontVisibility,
        allowedWarehouseIds,

        handleChange,
        handleCategoriesChange,
        handleSupplierChange,
        handleWarehouseQuantitiesChange,
        handleImagesChange,
        reloadWarehouseQuantities,
        submit,
        reset,
    };
};
