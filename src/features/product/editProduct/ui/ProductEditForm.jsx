import React, { useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ActivityIndicator,
    TouchableOpacity,
    TextInput,
    Switch,
    Platform,
} from 'react-native';
import { FontFamily } from '@shared/styles/GlobalStyles';
import { useTheme } from '@shared/theme/ThemeProvider';
import { MultipleImageUpload } from '@entities/product/ui/MultipleImageUpload';
import { CategoryPicker } from "@entities/category/ui/CategoryPicker/ui/CategoryPicker";
import { SupplierPicker } from '@entities/supplier/ui/SupplierPicker';
import { WarehouseSelectionInline } from '@entities/warehouse/ui/WarehouseSelection';
import { getProductBasePrice } from '../model/productForm';

/**
 * Единая форма правки товара. Состояние и логика приходят из useProductEditForm,
 * поэтому форма одинаково работает в модальном окне и на админской странице.
 *
 * @param {Object} props
 * @param {Object} props.form - результат useProductEditForm
 * @param {Function} props.onSubmit - вызывается с { publish: boolean } по нажатию кнопки сохранения
 * @param {React.ReactNode} [props.warehousePricesSlot] - блок управления складскими ценами под остатками
 */
export const ProductEditForm = ({ form, onSubmit, warehousePricesSlot = null }) => {
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

    const {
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
    } = form;

    const handleSubmit = () => onSubmit({ publish: false });
    const handlePublish = () => onSubmit({ publish: true });

    const isFormEditable = !isSubmitting && !isLocked;
    const productId = product?.id;
    const productBasePrice = getProductBasePrice(formData);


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

                    {withSku ? renderInputCard(
                        "Артикул (SKU)",
                        String(formData.sku || ''),
                        (text) => handleChange('sku', text),
                        "Введите артикул товара",
                        { error: errors.sku, editable: isFormEditable }
                    ) : null}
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

            {warehousePricesSlot ? (
                <View style={styles.warehousePricesSection}>
                    {warehousePricesSlot}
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
};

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
});

export default ProductEditForm;
