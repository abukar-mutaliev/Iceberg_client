import WarehouseService from '@entities/warehouse/api/warehouseApi';

/**
 * Чистая логика формы правки товара: сборка данных из товара, валидация,
 * сборка запроса. Используется и модальным окном, и админской страницей.
 */

export const createEmptyFormData = () => ({
    name: '',
    categories: [],
    weight: '',
    price: '',
    itemsPerBox: '',
    boxPrice: '',
    discount: '',
    stockQuantity: '',
    description: '',
    sku: '',
    images: [],
    originalImages: [],
    supplierId: '',
    warehouseQuantities: [], // [{ warehouseId, quantity, reserved, isMain, warehousePrice }]
});

export const createEmptyErrors = () => ({
    name: '',
    categories: '',
    weight: '',
    price: '',
    itemsPerBox: '',
    boxPrice: '',
    discount: '',
    stockQuantity: '',
    description: '',
    sku: '',
    images: '',
    supplierId: '',
    warehouseQuantities: '',
});

export const extractCategoryId = (categoryValue) => {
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

const extractCategoryIds = (product) => {
    if (product.categories && Array.isArray(product.categories)) {
        return product.categories.map(cat => {
            if (typeof cat === 'object' && cat.id) {
                return cat.id;
            } else if (typeof cat === 'number') {
                return cat;
            } else if (typeof cat === 'string' && !isNaN(cat)) {
                return parseInt(cat, 10);
            }
            return null;
        }).filter(Boolean);
    }

    if (product.category) {
        const categoryId = extractCategoryId(product.category);
        if (categoryId) return [categoryId];
    }

    return [];
};

const extractImages = (product) => {
    if (product.images && Array.isArray(product.images) && product.images.length > 0) {
        return product.images.map(img =>
            typeof img === 'string' ? img : (img.uri || '')
        ).filter(Boolean);
    }

    if (product.image) {
        const imgUri = typeof product.image === 'string'
            ? product.image
            : (product.image.uri || '');

        if (imgUri) {
            return [imgUri];
        }
    }

    return [];
};

const extractSupplierId = (product) => {
    if (product.supplierId) {
        return product.supplierId.toString();
    }

    const supplier = product.supplier;
    if (!supplier) return '';
    if (typeof supplier === 'object' && supplier.id) return supplier.id.toString();
    if (typeof supplier === 'string') return supplier;
    if (typeof supplier === 'number') return supplier.toString();
    return '';
};

/**
 * Начальные данные формы из товара.
 * Для поставщика при PENDING/REJECTED показываем предложенные им цены,
 * иначе кажется, что изменения «не сохранились»: утверждённые цены до модерации прежние.
 */
export const buildFormData = (product, { userRole } = {}) => {
    const imagesList = extractImages(product);

    const useProposedPrices = userRole === 'SUPPLIER' && product?.moderationStatus !== 'APPROVED';
    const hasValue = (value) => value !== undefined && value !== null;
    const initialPrice = useProposedPrices && hasValue(product?.supplierProposedPrice)
        ? product.supplierProposedPrice
        : product.price;
    const initialBoxPrice = (useProposedPrices && hasValue(product?.supplierProposedBoxPrice)
        ? product.supplierProposedBoxPrice
        : product.boxPrice) || product.boxInfo?.boxPrice;
    const itemsPerBox =
        parseInt(product.itemsPerBox, 10) ||
        parseInt(product.boxInfo?.itemsPerBox, 10) ||
        1;

    return {
        name: product.name || '',
        categories: extractCategoryIds(product),
        weight: product.weight ? product.weight.toString() : '',
        price: initialPrice ? initialPrice.toString() : '',
        itemsPerBox: itemsPerBox.toString(),
        boxPrice: initialBoxPrice ? initialBoxPrice.toString() : '',
        discount: product.discount ? product.discount.toString() : '',
        stockQuantity: product.stockQuantity ? product.stockQuantity.toString() : '',
        description: product.description || '',
        sku: product.sku || '',
        images: imagesList,
        originalImages: [...imagesList], // копия, чтобы отслеживать удалённые
        supplierId: extractSupplierId(product),
        warehouseQuantities: [], // подгружаются отдельно
        isActive: product.isActive !== false,
    };
};

/** Остатки товара по складам в формате формы. */
export const loadProductStocks = async (productId) => {
    try {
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
    }
};

/** Цена коробки, от которой считаются складские цены; null, если посчитать нельзя. */
export const getProductBasePrice = (formData) => {
    const basePrice = formData.boxPrice
        ? parseFloat(String(formData.boxPrice).replace(',', '.'))
        : (formData.price && formData.itemsPerBox
            ? parseFloat(String(formData.price).replace(',', '.')) * parseInt(formData.itemsPerBox, 10)
            : null);

    return basePrice && !Number.isNaN(basePrice) ? basePrice : null;
};

/**
 * Применяет изменение поля. При смене цены за штуку или числа штук в коробке
 * пересчитывает цену коробки.
 */
export const applyFieldChange = (prev, field, value) => {
    const newData = {
        ...prev,
        [field]: value
    };

    if (field === 'price' || field === 'itemsPerBox') {
        const priceStr = field === 'price' ? value : prev.price;
        const itemsStr = field === 'itemsPerBox' ? value : prev.itemsPerBox;

        const price = parseFloat(priceStr.toString().replace(/[^0-9.,]/g, '').replace(',', '.'));
        const itemsPerBox = parseInt(itemsStr.toString().replace(/[^0-9]/g, ''));

        if (!isNaN(price) && !isNaN(itemsPerBox) && itemsPerBox > 0 && price > 0) {
            newData.boxPrice = (price * itemsPerBox).toFixed(2);
        }
    }

    return newData;
};

export const validateProductForm = (formData, { canChangeSupplier, canManageWarehouseLayout }) => {
    let isValid = true;
    const errors = {};

    if (!formData.name || !formData.name.trim()) {
        errors.name = 'Введите название товара';
        isValid = false;
    }

    if (!formData.categories || formData.categories.length === 0) {
        errors.categories = 'Выберите хотя бы одну категорию товара';
        isValid = false;
    }

    if (!formData.price) {
        errors.price = 'Введите цену за штуку';
        isValid = false;
    } else if (typeof formData.price === 'string') {
        if (!formData.price.trim()) {
            errors.price = 'Введите цену за штуку';
            isValid = false;
        } else if (isNaN(parseFloat(formData.price.replace(/[^0-9,.]/g, '')))) {
            errors.price = 'Цена должна быть числом';
            isValid = false;
        }
    } else if (typeof formData.price !== 'number') {
        errors.price = 'Некорректный формат цены';
        isValid = false;
    }

    if (!formData.itemsPerBox) {
        errors.itemsPerBox = 'Введите количество штук в коробке';
        isValid = false;
    } else if (typeof formData.itemsPerBox === 'string') {
        if (!formData.itemsPerBox.trim()) {
            errors.itemsPerBox = 'Введите количество штук в коробке';
            isValid = false;
        } else {
            const itemsPerBox = parseInt(formData.itemsPerBox);
            if (isNaN(itemsPerBox) || itemsPerBox < 1) {
                errors.itemsPerBox = 'Количество штук должно быть больше 0';
                isValid = false;
            }
        }
    } else if (typeof formData.itemsPerBox !== 'number') {
        errors.itemsPerBox = 'Некорректный формат количества штук';
        isValid = false;
    }

    if (formData.boxPrice) {
        if (typeof formData.boxPrice === 'string') {
            if (formData.boxPrice.trim() && isNaN(parseFloat(formData.boxPrice.replace(/[^0-9,.]/g, '')))) {
                errors.boxPrice = 'Цена за коробку должна быть числом';
                isValid = false;
            }
        } else if (typeof formData.boxPrice !== 'number' && formData.boxPrice !== null) {
            errors.boxPrice = 'Некорректный формат цены за коробку';
            isValid = false;
        }
    }

    if (formData.weight) {
        if (typeof formData.weight === 'string') {
            if (formData.weight.trim() && isNaN(parseFloat(formData.weight.replace(/[^0-9,.]/g, '')))) {
                errors.weight = 'Вес должен быть числом';
                isValid = false;
            }
        } else if (typeof formData.weight !== 'number' && formData.weight !== null) {
            errors.weight = 'Некорректный формат веса';
            isValid = false;
        }
    }

    if (canManageWarehouseLayout) {
        const items = formData.warehouseQuantities || [];
        if (items.length === 0) {
            errors.warehouseQuantities = 'Выберите склады и укажите количество коробок';
            isValid = false;
        }
    }

    if (formData.discount) {
        if (typeof formData.discount === 'string') {
            if (formData.discount.trim() && isNaN(parseFloat(formData.discount.replace(/[^0-9,.]/g, '')))) {
                errors.discount = 'Скидка должна быть числом';
                isValid = false;
            }
        } else if (typeof formData.discount !== 'number' && formData.discount !== null) {
            errors.discount = 'Некорректный формат скидки';
            isValid = false;
        }
    }

    if (!formData.images || formData.images.length === 0) {
        errors.images = 'Добавьте хотя бы одно изображение товара';
        isValid = false;
    }

    // Поставщика выбирают только админы и сотрудники
    if (canChangeSupplier && !formData.supplierId) {
        errors.supplierId = 'Выберите поставщика';
        isValid = false;
    }

    return { isValid, errors };
};

/** Тело запроса на сохранение товара. */
export const buildProductPayload = (formData, {
    isExisting,
    withSku,
    canChangeSupplier,
    canChangeStorefrontVisibility,
    canManageWarehouseLayout,
    canSetWarehousePrice,
}) => {
    const productData = {
        name: formData.name,
        categories: formData.categories,
        price: formData.price,
        itemsPerBox: formData.itemsPerBox,
        boxPrice: formData.boxPrice || null,
        stockQuantity: formData.stockQuantity,
        weight: formData.weight || null,
        discount: formData.discount || null,
        description: formData.description || '',
        supplierId: canChangeSupplier ? formData.supplierId : undefined,
    };

    if (withSku) {
        productData.sku = formData.sku?.trim() || null;
    }

    if (canChangeStorefrontVisibility) {
        productData.isActive = formData.isActive !== false;
    }

    if (canManageWarehouseLayout && formData.warehouseQuantities.length > 0) {
        const payload = formData.warehouseQuantities.map((item) => ({
            warehouseId: item.warehouseId,
            quantity: item.quantity,
            ...(canSetWarehousePrice && item.warehousePrice != null
                ? { warehousePrice: item.warehousePrice }
                : {})
        }));
        productData.warehouses = JSON.stringify(payload);
        if (isExisting) {
            productData.warehouseStocks = payload;
        }
    }

    return productData;
};

const remoteImageUrls = (images) => (
    Array.isArray(images)
        ? images.filter((img) => typeof img === 'string' && /^https?:\/\//i.test(img.trim()))
        : []
);

/** На карточке товара показываем адреса с сервера, а не локальный file:// из формы. */
const savedProductImages = (apiUpdatedProduct, formData, product) => {
    const apiImages = remoteImageUrls(apiUpdatedProduct?.images);
    if (apiImages.length) return apiImages;
    const formImages = remoteImageUrls(formData?.images);
    if (formImages.length) return formImages;
    return remoteImageUrls(product?.images);
};

/** Товар после сохранения: прежние данные, ответ сервера и значения формы. */
export const mergeSavedProduct = ({
    product,
    apiUpdatedProduct,
    productData,
    formData,
    publishRequested,
    canChangeStorefrontVisibility,
}) => {
    const updatedProductData = {
        ...product,
        ...(apiUpdatedProduct || {}), // приоритет у реального ответа API
        ...productData,
        price: parseFloat(productData.price) || product?.price || 0,
        itemsPerBox: parseInt(productData.itemsPerBox, 10) || product?.itemsPerBox || 1,
        boxPrice: productData.boxPrice ? parseFloat(productData.boxPrice) : (product?.boxPrice || null),
        weight: productData.weight ? parseFloat(productData.weight) : (product?.weight || null),
        discount: productData.discount ? parseFloat(productData.discount) : (product?.discount || null),
        stockQuantity: parseInt(productData.stockQuantity, 10) || product?.stockQuantity || 0,
        images: savedProductImages(apiUpdatedProduct, formData, product),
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

    return updatedProductData;
};

export const getSaveErrorMessage = (result) => {
    if (result && result.networkError) {
        return 'Не удалось подключиться к серверу. Проверьте соединение с интернетом.';
    }
    if (result && result.message) return result.message;
    if (result && result.error) return result.error;
    return 'Произошла ошибка при сохранении товара';
};

/** Сообщение пользователю по итогу сохранения; null — отдельного сообщения нет. */
export const getSaveNotice = (outcome) => {
    switch (outcome) {
        case 'moderation':
            return {
                type: 'info',
                title: 'Изменения отправлены на модерацию',
                message: 'Товар будет опубликован после повторного одобрения администратором.',
            };
        case 'hidden':
            return {
                type: 'success',
                title: 'Товар скрыт с витрины',
                message: 'Покупатели больше не увидят этот товар. Вернуть его можно тем же переключателем.',
            };
        case 'published':
            return {
                type: 'success',
                title: 'Товар опубликован',
                message: 'Изменения сохранены, товар опубликован в витрине.',
            };
        default:
            return null;
    }
};
