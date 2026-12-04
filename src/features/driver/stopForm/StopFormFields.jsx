import React, { useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    TextInput,
    ActivityIndicator,
} from 'react-native';
import { FontFamily, FontSize } from '@app/styles/GlobalStyles';
import { CustomDatePicker, CustomTimePicker } from '@shared/ui/Pickers/CustomDatePicker';
import { PhotoSection } from '@features/driver/addDriverStop/ui/PhotoSection';
import { LocationInput } from '@features/driver/addDriverStop/ui/LocationInput';
import { DistrictPicker } from '@shared/ui/Pickers/DistrictPicker';
import { logData } from '@shared/lib/logger';
import { normalize, normalizeFont } from '@shared/lib/normalize';
import { DriverPicker } from '@features/driver/DriverPicker';
import { StopProductsSelector } from '@features/driver/addDriverStop/ui/StopProductsSelector';
import { FormSection, FormField } from '@features/driver/addDriverStop/ui/FormField';
import { FormProgressBar } from '@features/driver/addDriverStop/ui/FormProgressIndicator';
import { FormHint, InfoBanner } from '@features/driver/addDriverStop/ui/FormQuickActions';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';

const WEEK_DAYS = [
    { label: 'Пн', value: 1 },
    { label: 'Вт', value: 2 },
    { label: 'Ср', value: 3 },
    { label: 'Чт', value: 4 },
    { label: 'Пт', value: 5 },
    { label: 'Сб', value: 6 },
    { label: 'Вс', value: 0 },
];

const identityError = (value) => value;

export const StopFormFields = ({
    logLayout = false,
    formatError = identityError,
    onPhotoChange,
    onCommentFocus,
    submitTitle,
    totalFields,
    filledFields,
    showHint,
    setShowHint,
    isAdminOrEmployee,
    errors,
    setErrors,
    routeAssignees,
    selectedDriver,
    setSelectedDriver,
    showDriverPicker,
    setShowDriverPicker,
    photo,
    districts,
    selectedDistrict,
    setSelectedDistrict,
    showDistrictPicker,
    setShowDistrictPicker,
    warehouseId,
    setWarehouseId,
    selectedProducts,
    setSelectedProducts,
    priceValidationErrors,
    setPriceValidationErrors,
    showAlertError,
    showAlertWarning,
    locationData,
    handleMapOpen,
    address,
    setAddress,
    setLocationData,
    isLocationLoading,
    setIsLocationLoading,
    truckModel,
    setTruckModel,
    truckNumber,
    setTruckNumber,
    scheduleEnabled,
    setScheduleEnabled,
    scheduleDays,
    toggleScheduleDay,
    startDate,
    onStartDateChange,
    startTime,
    onStartTimeChange,
    endDate,
    onEndDateChange,
    endTime,
    onEndTimeChange,
    description,
    setDescription,
    commentInputRef,
    commentInputYPosition,
    uploadFailed,
    handleCancelUpload,
    handleRetryUpload,
    isSubmitting,
    retryCount,
    handleSubmit,
}) => {
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const placeholderColor = isDark ? colors.textTertiary : '#999';
    const keyboardAppearance = isDark ? 'dark' : 'light';

    return (
        <View
            style={styles.formContainer}
            onLayout={logLayout ? (event) => {
                const { height } = event.nativeEvent.layout;
                console.log('[StopForm] Form container height:', height);
            } : undefined}
        >
            <FormProgressBar
                totalFields={totalFields}
                filledFields={filledFields}
            />

            {showHint && (
                <InfoBanner
                    type="info"
                    title="Совет"
                    message="Заполните все поля со звездочкой (*) для успешного создания остановки"
                    onClose={() => setShowHint(false)}
                />
            )}

            {isAdminOrEmployee && (
                <FormSection title="Ответственный">
                    <FormField
                        required={isAdminOrEmployee}
                        error={formatError(errors.driver)}
                    >
                        <DriverPicker
                            drivers={routeAssignees}
                            selectedDriver={selectedDriver}
                            setSelectedDriver={(driverId) => {
                                setSelectedDriver(driverId);
                                setErrors((prev) => ({ ...prev, driver: '' }));
                            }}
                            showDriverPicker={showDriverPicker}
                            setShowDriverPicker={setShowDriverPicker}
                            error={formatError(errors.driver)}
                            label="Водитель или сотрудник"
                            placeholder="Выберите ответственного"
                            modalTitle="Выберите ответственного"
                            searchPlaceholder="Поиск по имени или телефону..."
                            emptyText="Список ответственных пуст"
                            notFoundText="Ответственные не найдены"
                        />
                    </FormField>
                </FormSection>
            )}

            <FormSection title="Фотография" subtitle="Прикрепите фотографию остановки">
                <FormField required error={formatError(errors.photo)}>
                    <PhotoSection
                        photo={photo}
                        setPhoto={onPhotoChange}
                        error={formatError(errors.photo)}
                    />
                </FormField>
            </FormSection>

            <FormSection title="Местоположение">
                <FormField required error={formatError(errors.district)}>
                    <DistrictPicker
                        districts={districts}
                        selectedDistrict={selectedDistrict}
                        setSelectedDistrict={(districtId) => {
                            setSelectedDistrict(districtId);
                            setErrors((prev) => ({ ...prev, district: '' }));
                            setWarehouseId(null);
                            setSelectedProducts([]);
                            setPriceValidationErrors({});
                        }}
                        showDistrictPicker={showDistrictPicker}
                        setShowDistrictPicker={setShowDistrictPicker}
                        error={formatError(errors.district)}
                    />
                </FormField>

                {false && selectedDistrict && (
                    <FormField
                        label="Склад и товары"
                        required
                        error={errors.warehouse}
                    >
                        <StopProductsSelector
                            warehouseId={warehouseId}
                            districtId={selectedDistrict}
                            selectedProducts={selectedProducts}
                            onWarehouseChange={(newWarehouseId) => {
                                setWarehouseId(newWarehouseId);
                                setPriceValidationErrors({});
                            }}
                            onProductsChange={setSelectedProducts}
                            showAlertError={showAlertError}
                            showAlertWarning={showAlertWarning}
                            priceValidationErrors={priceValidationErrors}
                            onPriceErrorClear={(productId) => {
                                setPriceValidationErrors((prev) => {
                                    const newErrors = { ...prev };
                                    delete newErrors[productId];
                                    return newErrors;
                                });
                            }}
                        />
                    </FormField>
                )}

                <FormHint
                    title="Используйте карту"
                    description="Нажмите на кнопку ниже, чтобы выбрать точное местоположение на карте"
                    onPress={() => {
                        if (locationData.mapLocation) {
                            handleMapOpen(locationData.mapLocation);
                        } else {
                            handleMapOpen(null);
                        }
                    }}
                />

                <FormField
                    label="Адрес остановки"
                    required
                    hint="Полный адрес остановки"
                    error={formatError(errors.address)}
                >
                    <TextInput
                        style={[styles.input, errors.address ? styles.inputError : null]}
                        value={address}
                        onChangeText={(text) => {
                            setAddress(text);
                            setErrors((prev) => ({ ...prev, address: '' }));
                            logData('Изменен адрес', text);
                        }}
                        placeholder="Введите адрес"
                        placeholderTextColor={placeholderColor}
                        keyboardAppearance={keyboardAppearance}
                    />
                    <View style={[styles.inputUnderline, errors.address ? styles.underlineError : null]} />
                </FormField>

                <FormField
                    label="Координаты"
                    required
                    error={formatError(errors.location)}
                >
                    <LocationInput
                        mapLocation={locationData.mapLocation}
                        setMapLocation={(text) => {
                            setLocationData((prev) => ({ ...prev, mapLocation: text }));
                            setErrors((prev) => ({ ...prev, location: '' }));
                        }}
                        isLocationLoading={isLocationLoading}
                        setIsLocationLoading={setIsLocationLoading}
                        onOpenMap={handleMapOpen}
                        error={formatError(errors.location)}
                        setAddress={setAddress}
                    />
                </FormField>
            </FormSection>

            <FormSection title="Транспорт" subtitle="Информация о транспортном средстве">
                <FormField
                    label="Модель транспорта"
                    required
                    error={formatError(errors.truckModel)}
                >
                    <TextInput
                        style={[styles.input, errors.truckModel ? styles.inputError : null]}
                        value={truckModel}
                        onChangeText={(text) => {
                            setTruckModel(text);
                            setErrors((prev) => ({ ...prev, truckModel: '' }));
                            logData('Изменена модель транспорта', text);
                        }}
                        placeholder="LADA Largus"
                        placeholderTextColor={placeholderColor}
                        keyboardAppearance={keyboardAppearance}
                    />
                    <View style={[styles.inputUnderline, errors.truckModel ? styles.underlineError : null]} />
                </FormField>

                <FormField
                    label="Номер транспорта"
                    required
                    error={formatError(errors.truckNumber)}
                >
                    <TextInput
                        style={[styles.input, errors.truckNumber ? styles.inputError : null]}
                        value={truckNumber}
                        onChangeText={(text) => {
                            setTruckNumber(text);
                            setErrors((prev) => ({ ...prev, truckNumber: '' }));
                            logData('Изменен номер транспорта', text);
                        }}
                        placeholder="А001АА 06"
                        placeholderTextColor={placeholderColor}
                        keyboardAppearance={keyboardAppearance}
                        autoCapitalize="characters"
                    />
                    <View style={[styles.inputUnderline, errors.truckNumber ? styles.underlineError : null]} />
                </FormField>
            </FormSection>

            <FormSection
                title="График остановки"
                subtitle="Повторять остановку по выбранным дням недели"
            >
                <View style={styles.scheduleToggleRow}>
                    <Text style={styles.scheduleToggleLabel}>Повторять по дням</Text>
                    <TouchableOpacity
                        style={[
                            styles.scheduleToggle,
                            scheduleEnabled && styles.scheduleToggleActive,
                        ]}
                        onPress={() => {
                            setScheduleEnabled((prev) => !prev);
                            setErrors((prev) => ({ ...prev, schedule: '' }));
                        }}
                        activeOpacity={0.8}
                    >
                        <Text style={[
                            styles.scheduleToggleText,
                            scheduleEnabled && styles.scheduleToggleTextActive,
                        ]}>
                            {scheduleEnabled ? 'Вкл' : 'Выкл'}
                        </Text>
                    </TouchableOpacity>
                </View>

                {scheduleEnabled && (
                    <>
                        <View style={styles.scheduleDaysRow}>
                            {WEEK_DAYS.map((day) => {
                                const isActive = scheduleDays.includes(day.value);
                                return (
                                    <TouchableOpacity
                                        key={day.value}
                                        style={[
                                            styles.scheduleDayButton,
                                            isActive && styles.scheduleDayButtonActive,
                                        ]}
                                        onPress={() => toggleScheduleDay(day.value)}
                                        activeOpacity={0.8}
                                    >
                                        <Text style={[
                                            styles.scheduleDayText,
                                            isActive && styles.scheduleDayTextActive,
                                        ]}>
                                            {day.label}
                                        </Text>
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                        {errors.schedule ? (
                            <Text style={styles.scheduleErrorText}>{errors.schedule}</Text>
                        ) : null}
                    </>
                )}
            </FormSection>

            <FormSection
                title="Время стоянки"
                subtitle="Укажите дату и время начала и окончания работы остановки"
            >
                <FormField
                    label={scheduleEnabled ? 'Время начала' : 'Дата и время начала'}
                    required
                    error={formatError(errors.startTime)}
                >
                    <View style={styles.dateTimeRow}>
                        {!scheduleEnabled && (
                            <View style={styles.dateTimeColumn}>
                                <Text style={styles.sublabel}>Дата</Text>
                                <CustomDatePicker date={startDate} onDateChange={onStartDateChange} />
                                <View style={[styles.inputUnderline, errors.startTime ? styles.underlineError : null]} />
                            </View>
                        )}
                        <View style={styles.dateTimeColumn}>
                            <Text style={styles.sublabel}>Время</Text>
                            <CustomTimePicker date={startTime} onTimeChange={onStartTimeChange} />
                            <View style={[styles.inputUnderline, errors.startTime ? styles.underlineError : null]} />
                        </View>
                    </View>
                </FormField>

                <FormField
                    label={scheduleEnabled ? 'Время окончания' : 'Дата и время окончания'}
                    required
                    error={formatError(errors.endTime)}
                >
                    <View style={styles.dateTimeRow}>
                        {!scheduleEnabled && (
                            <View style={styles.dateTimeColumn}>
                                <Text style={styles.sublabel}>Дата</Text>
                                <CustomDatePicker date={endDate} onDateChange={onEndDateChange} />
                                <View style={[styles.inputUnderline, errors.endTime ? styles.underlineError : null]} />
                            </View>
                        )}
                        <View style={styles.dateTimeColumn}>
                            <Text style={styles.sublabel}>Время</Text>
                            <CustomTimePicker date={endTime} onTimeChange={onEndTimeChange} />
                            <View style={[styles.inputUnderline, errors.endTime ? styles.underlineError : null]} />
                        </View>
                    </View>
                </FormField>
            </FormSection>

            <FormSection title="Дополнительная информация">
                <FormField label="Комментарий">
                    <View
                        onLayout={(event) => {
                            const { y } = event.nativeEvent.layout;
                            commentInputYPosition.current = y;
                        }}
                    >
                        <TextInput
                            ref={commentInputRef}
                            style={[styles.input, styles.commentInput]}
                            value={description}
                            onChangeText={(text) => {
                                setDescription(text);
                                logData('Изменено описание', text);
                            }}
                            onFocus={onCommentFocus}
                            placeholder="Введите дополнительную информацию"
                            placeholderTextColor={placeholderColor}
                            keyboardAppearance={keyboardAppearance}
                            multiline
                            numberOfLines={4}
                            textAlignVertical="top"
                        />
                    </View>
                    <View style={styles.inputUnderline} />
                </FormField>
            </FormSection>

            {filledFields === totalFields && !uploadFailed && (
                <InfoBanner
                    type="success"
                    title="Готово к отправке!"
                    message="Все обязательные поля заполнены. Проверьте данные и нажмите кнопку отправки."
                />
            )}

            {uploadFailed && (
                <View style={styles.retryContainer}>
                    <View style={styles.retryIconContainer}>
                        <Text style={styles.retryIcon}>⚠️</Text>
                    </View>
                    <Text style={styles.retryTitle}>Не удалось отправить данные</Text>
                    <Text style={styles.retryMessage}>
                        Проверьте интернет-соединение и попробуйте снова
                    </Text>
                    <View style={styles.retryButtonsRow}>
                        <TouchableOpacity
                            style={[styles.retryButton, styles.cancelButton]}
                            onPress={handleCancelUpload}
                            activeOpacity={0.7}
                        >
                            <Text style={styles.cancelButtonText}>Отмена</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.retryButton, styles.retryActionButton]}
                            onPress={handleRetryUpload}
                            activeOpacity={0.7}
                            disabled={isSubmitting}
                        >
                            {isSubmitting ? (
                                <ActivityIndicator size="small" color="#fff" />
                            ) : (
                                <Text style={styles.retryButtonText}>🔄 Повторить</Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>
            )}

            {!uploadFailed && (
                <TouchableOpacity
                    style={[
                        styles.submitButton,
                        isSubmitting && styles.disabledButton,
                    ]}
                    onPress={handleSubmit}
                    activeOpacity={0.7}
                    disabled={isSubmitting}
                >
                    {isSubmitting ? (
                        <View style={styles.loadingContainer}>
                            <ActivityIndicator size="small" color="#fff" />
                            <Text style={styles.submitButtonText}>
                                {retryCount > 0 ? `Попытка ${retryCount}/5...` : 'Добавление...'}
                            </Text>
                        </View>
                    ) : (
                        <Text style={styles.submitButtonText}>{submitTitle}</Text>
                    )}
                </TouchableOpacity>
            )}
        </View>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    formContainer: {
        padding: normalize(20),
        paddingBottom: normalize(30),
        width: '100%',
    },
    sublabel: {
        fontSize: normalizeFont(14),
        fontWeight: '500',
        color: colors.textSecondary,
        marginBottom: normalize(8),
        fontFamily: FontFamily.sFProText,
    },
    input: {
        height: normalize(44),
        fontSize: normalizeFont(FontSize.size_sm),
        color: colors.textPrimary,
        paddingVertical: normalize(8),
        paddingHorizontal: 0,
        fontFamily: FontFamily.sFProText,
    },
    inputError: {
        color: '#FF3B30',
    },
    commentInput: {
        height: normalize(100),
        textAlignVertical: 'top',
        paddingTop: normalize(8),
        backgroundColor: isDark ? colors.surfaceElevated : 'transparent',
        borderRadius: isDark ? 8 : 0,
        paddingHorizontal: isDark ? normalize(12) : 0,
    },
    inputUnderline: {
        height: 1,
        backgroundColor: isDark ? colors.divider : '#E5E5EA',
        marginTop: normalize(4),
    },
    underlineError: {
        backgroundColor: '#FF3B30',
        height: 1.5,
    },
    scheduleToggleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: normalize(12),
    },
    scheduleToggleLabel: {
        fontSize: normalizeFont(14),
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
    },
    scheduleToggle: {
        paddingHorizontal: normalize(14),
        paddingVertical: normalize(6),
        borderRadius: 14,
        backgroundColor: isDark ? colors.surfaceElevated : '#E5E5EA',
    },
    scheduleToggleActive: {
        backgroundColor: colors.primary,
    },
    scheduleToggleText: {
        fontSize: normalizeFont(12),
        color: isDark ? colors.textSecondary : '#6B7280',
        fontFamily: FontFamily.sFProText,
    },
    scheduleToggleTextActive: {
        color: '#FFFFFF',
        fontWeight: '600',
    },
    scheduleDaysRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: normalize(8),
        marginBottom: normalize(8),
    },
    scheduleDayButton: {
        width: normalize(36),
        height: normalize(36),
        borderRadius: normalize(18),
        backgroundColor: isDark ? colors.surfaceElevated : '#F3F4F6',
        alignItems: 'center',
        justifyContent: 'center',
    },
    scheduleDayButtonActive: {
        backgroundColor: colors.primary,
    },
    scheduleDayText: {
        fontSize: normalizeFont(12),
        color: isDark ? colors.textSecondary : '#6B7280',
        fontFamily: FontFamily.sFProText,
    },
    scheduleDayTextActive: {
        color: '#FFFFFF',
        fontWeight: '600',
    },
    scheduleErrorText: {
        color: '#FF3B30',
        fontSize: normalizeFont(12),
        marginTop: normalize(4),
        fontFamily: FontFamily.sFProText,
    },
    dateTimeRow: {
        flexDirection: 'row',
        gap: normalize(12),
    },
    dateTimeColumn: {
        flex: 1,
    },
    submitButton: {
        backgroundColor: colors.primary,
        height: normalize(52),
        borderRadius: 12,
        justifyContent: 'center',
        alignItems: 'center',
        marginTop: normalize(8),
        shadowColor: colors.primary,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: isDark ? 0.5 : 0.3,
        shadowRadius: 8,
        elevation: 5,
    },
    disabledButton: {
        backgroundColor: isDark ? colors.surfaceElevated : '#a0a0a0',
        shadowOpacity: 0.1,
    },
    submitButtonText: {
        color: '#FFFFFF',
        fontSize: normalizeFont(17),
        fontWeight: '600',
        fontFamily: FontFamily.sFProText,
    },
    loadingContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: normalize(10),
    },
    retryContainer: {
        backgroundColor: isDark ? 'rgba(255, 193, 7, 0.12)' : '#FFF3CD',
        borderRadius: 12,
        padding: normalize(20),
        marginBottom: normalize(16),
        alignItems: 'center',
        borderWidth: 1,
        borderColor: isDark ? 'rgba(255, 193, 7, 0.35)' : '#FFC107',
    },
    retryIconContainer: {
        marginBottom: normalize(12),
    },
    retryIcon: {
        fontSize: normalizeFont(32),
    },
    retryTitle: {
        fontSize: normalizeFont(17),
        fontWeight: '600',
        color: isDark ? '#FFD166' : '#856404',
        marginBottom: normalize(8),
        textAlign: 'center',
        fontFamily: FontFamily.sFProText,
    },
    retryMessage: {
        fontSize: normalizeFont(14),
        color: isDark ? '#FFD166' : '#856404',
        textAlign: 'center',
        marginBottom: normalize(16),
        fontFamily: FontFamily.sFProText,
        opacity: 0.8,
    },
    retryButtonsRow: {
        flexDirection: 'row',
        gap: normalize(12),
        width: '100%',
    },
    retryButton: {
        flex: 1,
        height: normalize(44),
        borderRadius: 10,
        justifyContent: 'center',
        alignItems: 'center',
    },
    cancelButton: {
        backgroundColor: isDark ? colors.surface : '#fff',
        borderWidth: 1.5,
        borderColor: isDark ? '#FFD166' : '#856404',
    },
    cancelButtonText: {
        fontSize: normalizeFont(15),
        fontWeight: '600',
        color: isDark ? '#FFD166' : '#856404',
        fontFamily: FontFamily.sFProText,
    },
    retryActionButton: {
        backgroundColor: colors.primary,
    },
    retryButtonText: {
        fontSize: normalizeFont(15),
        fontWeight: '600',
        color: '#fff',
        fontFamily: FontFamily.sFProText,
    },
});
