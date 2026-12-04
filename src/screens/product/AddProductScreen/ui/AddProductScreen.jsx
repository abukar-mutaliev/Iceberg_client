import React, {useEffect, useState, useRef, useCallback, useMemo} from "react";
import {useDispatch, useSelector} from "react-redux";
import {useNavigation, useRoute} from "@react-navigation/native";
import {
    ActivityIndicator,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
    ScrollView,
    KeyboardAvoidingView,
    Platform,
    Animated} from "react-native";
import { SafeAreaView } from 'react-native-safe-area-context';
import {Color, FontFamily} from "@app/styles/GlobalStyles";
import {MultipleImageUpload} from "@entities/product/ui/MultipleImageUpload";
import {CategoryPicker} from "@shared/ui/Pickers/CategoryPicker/ui/CategoryPicker";
import {SupplierPicker} from "@shared/ui/Pickers/SupplierPicker";
import { WarehouseSelectionInline } from "@screens/warehouse/ui/WarehouseSelectionScreen";
import {selectIsAuthenticated, selectUser} from "@entities/auth/model/selectors";
import {createProductChunked, clearProductsCache} from '@entities/product';
import {fetchProfile} from "@entities/profile";
import ProductsService from "@shared/services/ProductsService";
import {CustomAlert} from "@shared/ui/CustomAlert/CustomAlert";
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';

export const AddProductScreen = () => {
    const navigation = useNavigation();
    const route = useRoute();
    const dispatch = useDispatch();
    const user = useSelector(selectUser);
    const isAuthenticated = useSelector(selectIsAuthenticated);
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

    const { onSuccess } = route.params || {};

    const isSupplier = user?.role === 'SUPPLIER';
    const isAdminOrEmployee = user?.role === 'ADMIN' || user?.role === 'EMPLOYEE';
    const canSetWarehousePrice = Boolean(user?.admin?.isSuperAdmin || user?.isSuperAdmin);
    const employeeWarehouseId = user?.employee?.warehouseId || null;
    const allowedWarehouseIds = user?.role === 'EMPLOYEE' && employeeWarehouseId
        ? [employeeWarehouseId]
        : null;
    const [textAreaHeight, setTextAreaHeight] = useState(30);
    const [nameInputHeight, setNameInputHeight] = useState(30);

    // Ref для отслеживания инициализации формы
    const isInitialized = useRef(false);

    // Состояния для отслеживания загрузки
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [isUploading, setIsUploading] = useState(false);
    const [currentStage, setCurrentStage] = useState('');
    const [uploadedImages, setUploadedImages] = useState(0);
    const [imageUploadState, setImageUploadState] = useState({});
    const [pendingSubmit, setPendingSubmit] = useState(false);
    const [isPreuploading, setIsPreuploading] = useState(false);
    const uploadQueueRef = useRef([]);
    const activeUploadsRef = useRef(0);
    const maxConcurrentPreuploads = 2;

    // Состояния для формы
    const [formData, setFormData] = useState({
        name: "",
        categories: [],
        weight: "",
        price: "",
        itemsPerBox: "1",
        boxPrice: "",
        discount: "",
        stockQuantity: "",
        description: "",
        images: [],
        supplierId: "",
        warehouseQuantities: [],
    });

    // Состояние для ошибок валидации
    const [errors, setErrors] = useState({
        name: "",
        categories: "",
        weight: "",
        price: "",
        itemsPerBox: "",
        boxPrice: "",
        discount: "",
        stockQuantity: "",
        description: "",
        images: "",
        supplierId: "",
        warehouseQuantities: "",
    });
    const [alertConfig, setAlertConfig] = useState({
        visible: false,
        type: "info",
        title: "",
        message: "",
        buttons: [],
    });

    const hideCustomAlert = useCallback(() => {
        setAlertConfig((prev) => ({...prev, visible: false}));
    }, []);

    const showCustomAlert = useCallback((config) => {
        setAlertConfig({
            visible: true,
            type: config?.type || "info",
            title: config?.title || "",
            message: config?.message || "",
            buttons: config?.buttons || [],
        });
    }, []);

    // Устанавливаем supplier ID если пользователь поставщик
    useEffect(() => {
        if (isSupplier && user?.supplier?.id) {
            setFormData(prev => ({
                ...prev,
                supplierId: user.supplier.id.toString()
            }));
        }
    }, [isSupplier, user]);

    // Инициализация формы только один раз при первом монтировании
    useEffect(() => {
        // Сброс формы только если еще не инициализирована
        if (!isInitialized.current) {
            const resetData = {
                name: "",
                categories: [],
                weight: "",
                price: "",
                itemsPerBox: "1",
                boxPrice: "",
                discount: "",
                stockQuantity: "",
                description: "",
                images: [],
                supplierId: isSupplier && user?.supplier?.id ? user.supplier.id.toString() : "",
                warehouseQuantities: [],
            };

            setFormData(resetData);
            setErrors({
                name: "",
                categories: "",
                weight: "",
                price: "",
                itemsPerBox: "",
                boxPrice: "",
                discount: "",
                stockQuantity: "",
                description: "",
                images: "",
                supplierId: "",
                warehouseQuantities: "",
            });

            setUploadProgress(0);
            setIsUploading(false);
            setCurrentStage('');
            setUploadedImages(0);
            setImageUploadState({});
            setPendingSubmit(false);
            setIsPreuploading(false);
            uploadQueueRef.current = [];
            activeUploadsRef.current = 0;
            
            isInitialized.current = true;
        }
    }, [isSupplier, user]);

    // Сброс флага инициализации при размонтировании
    useEffect(() => {
        return () => {
            isInitialized.current = false;
        };
    }, []);

    // Витрина = коробки на главном складе (isMain), не сумма всех складов
    useEffect(() => {
        if (!isAdminOrEmployee) {
            return;
        }
        const items = formData.warehouseQuantities || [];
        const mainItem = items.find((item) => item.isMain);
        const catalogBoxes = mainItem
            ? mainItem.quantity
            : 0;
        const nextValue = String(catalogBoxes);
        if (formData.stockQuantity !== nextValue) {
            setFormData(prev => ({
                ...prev,
                stockQuantity: nextValue
            }));
        }
    }, [formData.warehouseQuantities, formData.stockQuantity, isAdminOrEmployee]);

    // Обработка изменения полей формы
    const handleChange = (field, value) => {
        setFormData((prev) => {
            const newData = {
                ...prev,
                [field]: value,
            };
            
            if (field === 'price' || field === 'itemsPerBox') {
                const priceStr = field === 'price' ? value : prev.price;
                const itemsStr = field === 'itemsPerBox' ? value : prev.itemsPerBox;

                const price = parseFloat(priceStr.toString().replace(/[^0-9.,]/g, '').replace(',', '.'));
                const itemsPerBox = parseInt(itemsStr.toString().replace(/[^0-9]/g, ''));

                if (!isNaN(price) && !isNaN(itemsPerBox) && itemsPerBox > 0 && price > 0) {
                    const calculatedBoxPrice = price * itemsPerBox;
                    newData.boxPrice = calculatedBoxPrice.toFixed(2);
                }
            }
            
            return newData;
        });

        if (errors[field]) {
            setErrors((prev) => ({
                ...prev,
                [field]: "",
            }));
        }
    };

    const handleCategoriesChange = (categoryIds) => {
        setFormData((prev) => ({
            ...prev,
            categories: Array.isArray(categoryIds) ? categoryIds : [categoryIds],
        }));
        setErrors((prev) => ({...prev, categories: ""}));
    };

    const handleSupplierChange = (supplierId) => {
        setFormData((prev) => ({
            ...prev,
            supplierId: supplierId,
        }));
        setErrors((prev) => ({...prev, supplierId: ""}));
    };

    const handlePhotosChange = (newPhotos) => {
        setFormData((prev) => ({
            ...prev,
            images: newPhotos,
        }));

        if (newPhotos && newPhotos.length > 0) {
            setErrors((prev) => ({...prev, images: ""}));
        }
    };

    const handleWarehouseQuantitiesChange = (warehouseQuantities) => {
        setFormData((prev) => ({
            ...prev,
            warehouseQuantities: warehouseQuantities,
        }));
        setErrors((prev) => ({...prev, warehouseQuantities: ""}));
    };

    const getUploadStats = useCallback(() => {
        const entries = Object.values(imageUploadState);
        const total = entries.length;
        const uploaded = entries.filter(item => item.status === 'done').length;
        const uploading = entries.filter(item => item.status === 'uploading' || item.status === 'pending').length;
        const failed = entries.filter(item => item.status === 'error').length;
        return { total, uploaded, uploading, failed };
    }, [imageUploadState]);

    const startNextUpload = useCallback(() => {
        if (activeUploadsRef.current >= maxConcurrentPreuploads) return;
        const nextUri = uploadQueueRef.current.shift();
        if (!nextUri) {
            if (activeUploadsRef.current === 0) {
                setIsPreuploading(false);
            }
            return;
        }

        activeUploadsRef.current += 1;
        setIsPreuploading(true);
        setImageUploadState(prev => ({
            ...prev,
            [nextUri]: {
                ...(prev[nextUri] || {}),
                status: 'uploading',
                error: null
            }
        }));

        ProductsService.preuploadProductImage({ uri: nextUri })
            .then((result) => {
                if (result?.success && result?.data?.data?.imagePath) {
                    setImageUploadState(prev => ({
                        ...prev,
                        [nextUri]: {
                            status: 'done',
                            url: result.data.data.imagePath
                        }
                    }));
                } else {
                    const message = result?.error?.message || 'Ошибка при загрузке изображения';
                    setImageUploadState(prev => ({
                        ...prev,
                        [nextUri]: {
                            status: 'error',
                            error: message
                        }
                    }));
                }
            })
            .catch((error) => {
                setImageUploadState(prev => ({
                    ...prev,
                    [nextUri]: {
                        status: 'error',
                        error: error?.message || 'Ошибка при загрузке изображения'
                    }
                }));
            })
            .finally(() => {
                activeUploadsRef.current -= 1;
                startNextUpload();
                if (activeUploadsRef.current === 0 && uploadQueueRef.current.length === 0) {
                    setIsPreuploading(false);
                }
            });
    }, [maxConcurrentPreuploads]);

    const enqueuePreupload = useCallback((uri) => {
        if (!uri || typeof uri !== 'string') return;
        if (uri.startsWith('http://') || uri.startsWith('https://')) return;

        setImageUploadState(prev => {
            if (prev[uri]?.status === 'uploading' || prev[uri]?.status === 'done') {
                return prev;
            }
            return {
                ...prev,
                [uri]: { status: 'pending' }
            };
        });

        if (!uploadQueueRef.current.includes(uri)) {
            uploadQueueRef.current.push(uri);
        }
        startNextUpload();
    }, [startNextUpload]);

    const retryFailedUploads = useCallback(() => {
        const failedUris = Object.entries(imageUploadState)
            .filter(([, value]) => value?.status === 'error')
            .map(([uri]) => uri);
        failedUris.forEach(uri => enqueuePreupload(uri));
    }, [imageUploadState, enqueuePreupload]);

    useEffect(() => {
        const localImages = (formData.images || []).filter(img =>
            typeof img === 'string' && !img.startsWith('http://') && !img.startsWith('https://')
        );

        const newImages = localImages.filter(uri => !imageUploadState[uri]);
        newImages.forEach(uri => enqueuePreupload(uri));

        const removedUris = Object.keys(imageUploadState).filter(uri => !localImages.includes(uri));
        if (removedUris.length > 0) {
            setImageUploadState(prev => {
                const next = { ...prev };
                removedUris.forEach(uri => {
                    delete next[uri];
                });
                return next;
            });
        }
    }, [formData.images, imageUploadState, enqueuePreupload]);

    useEffect(() => {
        if (!pendingSubmit || isSubmitting) return;
        const { uploading, failed } = getUploadStats();
        if (uploading > 0) return;

        if (failed > 0) {
            setPendingSubmit(false);
            const failedEntry = Object.values(imageUploadState).find((item) => item?.status === 'error');
            showCustomAlert({
                type: "error",
                title: "Не удалось загрузить изображение",
                message: failedEntry?.error || "Товар не отправлен. Попробуйте выбрать фото ещё раз.",
                buttons: [
                    {text: "OK", style: "cancel"},
                    {text: "Повторить", style: "primary", onPress: () => {
                        retryFailedUploads();
                        setPendingSubmit(true);
                    }}
                ],
            });
            return;
        }

        setPendingSubmit(false);
        handleSubmit();
    }, [pendingSubmit, isSubmitting, getUploadStats, imageUploadState, retryFailedUploads]);

    // Валидация формы (та же логика что и в модальном окне)
    const validateForm = () => {
        let isValid = true;
        const newErrors = {...errors};

        if (!formData.name || !formData.name.trim()) {
            newErrors.name = "Введите название товара";
            isValid = false;
        }

        if (!formData.categories || formData.categories.length === 0) {
            newErrors.categories = "Выберите хотя бы одну категорию товара";
            isValid = false;
        }

        if (isAdminOrEmployee && (!formData.supplierId || formData.supplierId.trim() === '')) {
            newErrors.supplierId = "Выберите поставщика";
            isValid = false;
        }

        if (!formData.price || !formData.price.toString().trim()) {
            newErrors.price = "Введите цену за штуку";
            isValid = false;
        } else {
            const priceStr = formData.price.toString().replace(/[^0-9.,]/g, '').replace(',', '.');
            const price = parseFloat(priceStr);

            if (isNaN(price) || price <= 0) {
                newErrors.price = "Цена за штуку должна быть положительным числом";
                isValid = false;
            }
        }

        if (!formData.itemsPerBox) {
            newErrors.itemsPerBox = "Введите количество штук в коробке";
            isValid = false;
        } else if (typeof formData.itemsPerBox === "string") {
            if (!formData.itemsPerBox.trim()) {
                newErrors.itemsPerBox = "Введите количество штук в коробке";
                isValid = false;
            } else if (isNaN(parseInt(formData.itemsPerBox)) || parseInt(formData.itemsPerBox) < 1) {
                newErrors.itemsPerBox = "Количество штук в коробке должно быть числом больше 0";
                isValid = false;
            }
        }

        if (formData.boxPrice && formData.boxPrice.toString().trim()) {
            const boxPriceStr = formData.boxPrice.toString().replace(/[^0-9.,]/g, '').replace(',', '.');
            const boxPrice = parseFloat(boxPriceStr);

            if (isNaN(boxPrice) || boxPrice <= 0) {
                newErrors.boxPrice = "Цена за коробку должна быть положительным числом";
                isValid = false;
            } else {
                const priceStr = formData.price.toString().replace(/[^0-9.,]/g, '').replace(',', '.');
                const itemsStr = formData.itemsPerBox.toString().replace(/[^0-9]/g, '');

                const price = parseFloat(priceStr);
                const itemsPerBox = parseInt(itemsStr);

                if (!isNaN(price) && !isNaN(itemsPerBox) && itemsPerBox > 0 && price > 0) {
                    const calculatedBoxPrice = price * itemsPerBox;
                    const minBoxPrice = calculatedBoxPrice * 0.7;

                    if (boxPrice < minBoxPrice) {
                        newErrors.boxPrice = `Цена за коробку не может быть меньше 70% от расчетной (${calculatedBoxPrice.toFixed(2)} ₽). Минимум: ${minBoxPrice.toFixed(2)} ₽`;
                        isValid = false;
                    }
                }
            }
        }

        if (formData.weight) {
            if (typeof formData.weight === "string") {
                if (formData.weight.trim() && isNaN(parseFloat(formData.weight.replace(/[^0-9,.]/g, "")))) {
                    newErrors.weight = "Вес должен быть числом";
                    isValid = false;
                }
            }
        }

        if (formData.discount) {
            if (typeof formData.discount === "string") {
                if (formData.discount.trim() && isNaN(parseFloat(formData.discount.replace(/[^0-9,.]/g, "")))) {
                    newErrors.discount = "Скидка должна быть числом";
                    isValid = false;
                }
            }
        }

        if (!formData.images || formData.images.length === 0) {
            newErrors.images = "Добавьте хотя бы одну фотографию товара";
            isValid = false;
        }

        if (isAdminOrEmployee) {
            const items = formData.warehouseQuantities || [];
            if (items.length === 0 || items.every((item) => (item.quantity || 0) <= 0)) {
                newErrors.warehouseQuantities = "Укажите количество коробок хотя бы для одного склада";
                isValid = false;
            }
        }

        setErrors(newErrors);
        return isValid;
    };

    const handleSubmit = async () => {
        if (!validateForm() || isSubmitting) {
            return;
        }

        const localImages = (formData.images || []).filter(img =>
            typeof img === 'string' && !img.startsWith('http://') && !img.startsWith('https://')
        );
        const missingUploads = localImages.filter(uri => !imageUploadState[uri]);
        missingUploads.forEach(uri => enqueuePreupload(uri));

        const { uploading, failed } = getUploadStats();
        if (missingUploads.length > 0 || uploading > 0 || failed > 0) {
            if (failed > 0) {
                retryFailedUploads();
            }
            setPendingSubmit(true);
            showCustomAlert({
                type: "info",
                title: "Загрузка изображений",
                message: "Изображения еще загружаются. Товар будет отправлен автоматически после завершения загрузки.",
                buttons: [{text: "OK", style: "primary"}],
            });
            return;
        }

        if (!user || !isAuthenticated) {
            showCustomAlert({
                type: "error",
                title: "Ошибка авторизации",
                message: "Для добавления товара необходимо авторизоваться. Пожалуйста, войдите в систему.",
                buttons: [{text: "OK", style: "primary"}],
            });
            return;
        }

        setIsSubmitting(true);
        setIsUploading(true);
        setUploadProgress(0);
        setCurrentStage('Проверка соединения...');
        setUploadedImages(0);

        try {
            const productData = {
                name: formData.name,
                categories: formData.categories,
                price: formData.price,
                itemsPerBox: formData.itemsPerBox || 1,
                boxPrice: formData.boxPrice || null,
                stockQuantity: isAdminOrEmployee ? (formData.stockQuantity || 0) : 0,
                weight: formData.weight || null,
                discount: formData.discount || null,
                description: formData.description || '',
                supplierId: isSupplier ? undefined : formData.supplierId,
            };

            if (isAdminOrEmployee && formData.warehouseQuantities.length > 0) {
                productData.warehouses = JSON.stringify(formData.warehouseQuantities.map((item) => ({
                    warehouseId: item.warehouseId,
                    quantity: item.quantity,
                    ...(canSetWarehousePrice && item.warehousePrice != null
                        ? { warehousePrice: item.warehousePrice }
                        : {})
                })));
            }

            if (!formData.images || formData.images.length === 0) {
                showCustomAlert({
                    type: "error",
                    title: "Ошибка",
                    message: "Необходимо добавить хотя бы одно изображение товара.",
                    buttons: [{text: "OK", style: "primary"}],
                });
                setIsSubmitting(false);
                setIsUploading(false);
                return;
            }

            const imagesForSubmit = (formData.images || []).map(img => {
                if (typeof img === 'string' && imageUploadState[img]?.status === 'done' && imageUploadState[img]?.url) {
                    return imageUploadState[img].url;
                }
                return img;
            });
            const preuploadedUrls = (formData.images || [])
                .map(img => (typeof img === 'string' ? imageUploadState[img]?.url : null))
                .filter(Boolean);

            const result = await dispatch(createProductChunked({
                formData: productData,
                images: imagesForSubmit,
                preuploadedUrls,
                preuploadedImagesMap: imageUploadState,
                onProgress: (progress, stage, uploadedCount) => {
                    setUploadProgress(progress);
                    setCurrentStage(stage);
                    if (uploadedCount !== undefined) {
                        setUploadedImages(uploadedCount);
                    }
                }
            })).unwrap();
            const createdProduct = result?.data?.product || result?.product || result;
            const isPendingModeration = createdProduct?.moderationStatus === 'PENDING';

            dispatch(clearProductsCache());

            if (isSupplier) {
                dispatch(fetchProfile());
            }

            if (isSupplier) {
                showCustomAlert({
                    type: "success",
                    title: "Товар отправлен на модерацию",
                    message: "После проверки администратором товар появится в витрине.",
                    buttons: [{
                        text: "OK",
                        style: "primary",
                        onPress: () => {
                            navigation.goBack();
                            // Для поставщика товар уходит в PENDING и может быть недоступен в detail экране.
                            // Поэтому не вызываем onSuccess-навигацию в экран продукта до одобрения модерации.
                            if (!isPendingModeration && onSuccess && typeof onSuccess === "function") {
                                onSuccess(result);
                            }
                        }
                    }],
                    showCloseButton: false,
                });
                return;
            }

            navigation.goBack();
            
            if (onSuccess && typeof onSuccess === "function") {
                onSuccess(result);
            }
        } catch (error) {
            console.error('Ошибка при отправке формы:', error);

            let errorMessage = error;
            if (typeof error === 'object' && error.message) {
                errorMessage = error.message;
            }

            const normalizedErrorMessage = typeof errorMessage === "string"
                ? errorMessage
                : String(errorMessage || "");

            if (normalizedErrorMessage.includes('сеть') || normalizedErrorMessage.includes('соединен')) {
                showCustomAlert({
                    type: "error",
                    title: "Ошибка соединения",
                    message: "Не удалось подключиться к серверу. Проверьте ваше интернет-соединение и попробуйте снова.",
                    buttons: [
                        {text: "OK", style: "cancel"},
                        {text: "Попробовать снова", style: "primary", onPress: handleSubmit}
                    ]
                });
            } else {
                showCustomAlert({
                    type: "error",
                    title: "Ошибка",
                    message: normalizedErrorMessage || "Произошла ошибка при создании товара",
                    buttons: [
                        {text: "OK", style: "cancel"},
                        {text: "Попробовать снова", style: "primary", onPress: handleSubmit}
                    ]
                });
            }
        } finally {
            setIsSubmitting(false);
            setIsUploading(false);
        }
    };

    const renderUploadProgress = () => {
        if (!isUploading) return null;

        return (
            <View style={styles.progressContainer}>
                <View style={styles.progressHeader}>
                    <Text style={styles.progressTitle}>Загрузка товара</Text>
                    <Text style={styles.progressPercentage}>{Math.round(uploadProgress)}%</Text>
                </View>
                <View style={styles.progressBarContainer}>
                    <Animated.View style={[styles.progressBar, { width: `${uploadProgress}%` }]} />
                </View>
                <Text style={styles.progressText}>
                    {currentStage} {uploadedImages > 0 ? `(${uploadedImages}/${formData.images.length} фото)` : ''}
                </Text>
            </View>
        );
    };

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
        <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.closeButton}
                    onPress={() => navigation.goBack()}
                    disabled={isSubmitting}
                >
                    <Text style={styles.closeButtonText}>✕</Text>
                </TouchableOpacity>
                <View style={styles.headerTitleContainer}>
                    <Text style={styles.headerTitle}>Новый товар</Text>
                    <Text style={styles.headerSubtitle}>Заполните информацию о товаре</Text>
                </View>
                <View style={styles.placeholder} />
            </View>

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={styles.keyboardView}
            >
                <ScrollView
                    style={styles.scrollView}
                    contentContainerStyle={styles.formContainer}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                    nestedScrollEnabled={true}
                >
                    {/* Фотографии */}
                    {renderSection("📸 Фотографии товара", (
                        <View style={styles.photoSection}>
                            <MultipleImageUpload
                                photos={formData.images}
                                setPhotos={handlePhotosChange}
                                error={errors.images}
                                maxImages={10}
                            />
                        </View>
                    ), 100)}

                    {/* Основная информация */}
                    {renderSection("ℹ️ Основная информация", (
                        <>
                            {renderInputCard(
                                "Название товара",
                                formData.name,
                                (text) => handleChange("name", text),
                                "Введите название товара",
                                { multiline: true, error: errors.name, required: true }
                            )}

                            <View style={styles.pickerCardCategory}>
                                <CategoryPicker
                                    selectedCategories={formData.categories}
                                    onSelectCategories={handleCategoriesChange}
                                    error={errors.categories}
                                    allowMultiple={true}
                                />
                            </View>

                            {isAdminOrEmployee && (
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
                                formData.description,
                                (text) => handleChange("description", text),
                                "Добавьте описание (опционально)",
                                { multiline: true, error: errors.description }
                            )}
                        </>
                    ), 99)}

                    {/* Характеристики */}
                    {renderSection("📏 Характеристики", (
                        <>
                            {renderInputCard(
                                "Вес",
                                formData.weight,
                                (text) => handleChange("weight", text),
                                "Вес в граммах",
                                { keyboardType: "numeric", error: errors.weight, required: true }
                            )}

                            {renderInputCard(
                                "Количество штук в коробке",
                                formData.itemsPerBox,
                                (text) => handleChange("itemsPerBox", text),
                                "Штук в одной коробке",
                                { keyboardType: "numeric", error: errors.itemsPerBox, required: true }
                            )}
                        </>
                    ), 98)}

                    {/* Ценообразование */}
                    {renderSection("💰 Ценообразование", (
                        <>
                            <View style={styles.priceRow}>
                                <View style={styles.priceColumn}>
                                    {renderInputCard(
                                        "Цена за штуку",
                                        formData.price,
                                        (text) => handleChange("price", text),
                                        "₽",
                                        { keyboardType: "numeric", error: errors.price, required: true }
                                    )}
                                </View>
                                <View style={styles.priceColumn}>
                                    {renderInputCard(
                                        "Цена за коробку",
                                        formData.boxPrice,
                                        (text) => handleChange("boxPrice", text),
                                        "Авто",
                                        { keyboardType: "numeric", error: errors.boxPrice, editable: !formData.price || !formData.itemsPerBox }
                                    )}
                                </View>
                            </View>
                            <View style={styles.additionalPriceInfo}>
                                <Text style={styles.additionalPriceNote}>
                                    {canSetWarehousePrice
                                        ? '💡 Закупочную цену склада можно указать при выборе складов'
                                        : '💡 Клиенты заказывают с главного склада, не с филиала'}
                                </Text>
                            </View>
                        </>
                    ), 97)}

                    {/* Складские запасы — только сотрудники склада. Поставщик не размещает товар. */}
                    {isAdminOrEmployee ? renderSection("📦 Складские запасы", (
                        <>
                            <View style={styles.pickerCard}>
                                <WarehouseSelectionInline
                                    selectedWarehouseQuantities={formData.warehouseQuantities}
                                    onSelectWarehouseQuantities={handleWarehouseQuantitiesChange}
                                    basePrice={formData.boxPrice ? parseFloat(formData.boxPrice) : null}
                                    isAdmin={user?.role === 'ADMIN'}
                                    canSetWarehousePrice={canSetWarehousePrice}
                                    allowedWarehouseIds={allowedWarehouseIds}
                                />
                                {errors.warehouseQuantities ? (
                                    <Text style={styles.sectionError}>{errors.warehouseQuantities}</Text>
                                ) : null}
                            </View>

                            {formData.warehouseQuantities.length > 0 && (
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
                            )}
                        </>
                    ), 96) : null}

                    {renderUploadProgress()}

                    <TouchableOpacity
                        style={[styles.submitButton, isSubmitting && styles.submitButtonDisabled]}
                        onPress={handleSubmit}
                        activeOpacity={0.8}
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? (
                            <View style={styles.submitButtonContent}>
                                <ActivityIndicator size="small" color="#FFFFFF" style={styles.submitButtonLoader}/>
                                <Text style={styles.submitButtonText}>Создание товара...</Text>
                            </View>
                        ) : (
                            <Text style={styles.submitButtonText}>✓ Добавить товар</Text>
                        )}
                    </TouchableOpacity>

                    <View style={styles.bottomSpacer} />
                </ScrollView>
            </KeyboardAvoidingView>
            <CustomAlert
                visible={alertConfig.visible}
                type={alertConfig.type}
                title={alertConfig.title}
                message={alertConfig.message}
                buttons={alertConfig.buttons}
                showCloseButton={alertConfig.showCloseButton ?? true}
                onClose={hideCustomAlert}
            />
        </SafeAreaView>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: isDark ? colors.background : '#F5F7FA',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 16,
        backgroundColor: isDark ? colors.surface : '#FFFFFF',
        borderBottomWidth: 1,
        borderBottomColor: isDark ? colors.border : '#E8ECF1',
        ...Platform.select({
            ios: {
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 2 },
                shadowOpacity: isDark ? 0 : 0.05,
                shadowRadius: 8,
            },
            android: {
                elevation: isDark ? 0 : 3,
            },
        }),
    },
    closeButton: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: isDark ? colors.surfaceElevated : '#F5F7FA',
        justifyContent: 'center',
        alignItems: 'center',
    },
    closeButtonText: {
        fontSize: 20,
        color: isDark ? colors.textPrimary : '#666',
        fontFamily: FontFamily.sFProText,
    },
    headerTitleContainer: {
        flex: 1,
        alignItems: 'center',
    },
    headerTitle: {
        fontSize: 20,
        fontWeight: '700',
        color: isDark ? colors.textPrimary : '#1A1A1A',
        fontFamily: FontFamily.sFProDisplay,
    },
    headerSubtitle: {
        fontSize: 13,
        color: isDark ? colors.textSecondary : '#8E8E93',
        fontFamily: FontFamily.sFProText,
        marginTop: 2,
    },
    placeholder: {
        width: 40,
    },
    keyboardView: {
        flex: 1,
    },
    scrollView: {
        flex: 1,
    },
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
        color: isDark ? colors.textPrimary : '#1A1A1A',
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
    uploadHint: {
        color: isDark ? colors.textSecondary : '#6B7280',
        fontSize: 12,
        marginTop: 6,
        paddingLeft: 4,
        fontFamily: FontFamily.sFProText,
        paddingBottom: 50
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
        color: isDark ? colors.textSecondary : '#666',
        marginBottom: 8,
        fontFamily: FontFamily.sFProText,
    },
    requiredStar: {
        color: colors.error,
    },
    cardInput: {
        fontSize: 16,
        color: isDark ? colors.textPrimary : '#1A1A1A',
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
        borderColor: isDark ? colors.errorBorder : '#FF3B30',
        backgroundColor: isDark ? colors.errorSubtle : '#FFF5F5',
    },
    cardInputDisabled: {
        backgroundColor: isDark ? colors.surfaceSecondary : '#F5F7FA',
        color: isDark ? colors.textTertiary : '#999',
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

    // Category Picker Card with high zIndex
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

    // Stock Summary
    stockSummaryCard: {
        backgroundColor: isDark ? 'rgba(56, 139, 253, 0.12)' : '#F0F9FF',
        borderRadius: 12,
        padding: 16,
        borderWidth: 1,
        borderColor: isDark ? 'rgba(56, 139, 253, 0.35)' : '#BAE6FD',
    },
    stockSummaryRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    stockSummaryLabel: {
        fontSize: 14,
        color: isDark ? '#7FB9FF' : '#0369A1',
        fontWeight: '600',
        fontFamily: FontFamily.sFProText,
    },
    stockSummaryValue: {
        fontSize: 18,
        color: isDark ? '#7FB9FF' : '#0369A1',
        fontWeight: '700',
        fontFamily: FontFamily.sFProDisplay,
    },

    // Progress Container
    progressContainer: {
        backgroundColor: isDark ? colors.surface : '#FFFFFF',
        borderRadius: 16,
        padding: 20,
        marginTop: 24,
        marginBottom: 16,
        borderWidth: isDark ? StyleSheet.hairlineWidth : 0,
        borderColor: isDark ? colors.border : 'transparent',
        ...Platform.select({
            ios: {
                shadowColor: isDark ? 'transparent' : '#3B43A2',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: isDark ? 0 : 0.15,
                shadowRadius: 16,
            },
            android: {
                elevation: isDark ? 0 : 4,
            },
        }),
    },
    progressHeader: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    progressTitle: {
        fontSize: 15,
        fontWeight: '600',
        color: isDark ? colors.textPrimary : '#1A1A1A',
        fontFamily: FontFamily.sFProDisplay,
    },
    progressPercentage: {
        fontSize: 18,
        fontWeight: '700',
        color: isDark ? colors.primary : '#3B43A2',
        fontFamily: FontFamily.sFProDisplay,
    },
    progressBarContainer: {
        height: 8,
        backgroundColor: isDark ? colors.surfaceElevated : '#E8ECF1',
        borderRadius: 4,
        overflow: 'hidden',
        marginBottom: 10,
    },
    progressBar: {
        height: '100%',
        backgroundColor: isDark ? colors.primary : '#3B43A2',
        borderRadius: 4,
    },
    progressText: {
        fontSize: 13,
        color: isDark ? colors.textSecondary : '#666',
        fontFamily: FontFamily.sFProText,
        textAlign: 'center',
    },

    // Submit Button
    submitButton: {
        backgroundColor: isDark ? colors.primary : '#3B43A2',
        height: 56,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: 24,
        ...Platform.select({
            ios: {
                shadowColor: isDark ? 'transparent' : '#3B43A2',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: isDark ? 0 : 0.3,
                shadowRadius: 12,
            },
            android: {
                elevation: isDark ? 0 : 6,
            },
        }),
    },
    submitButtonDisabled: {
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
    bottomSpacer: {
        height: 40,
    },
});

export default AddProductScreen;

