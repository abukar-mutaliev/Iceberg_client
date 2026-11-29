import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Modal,
    FlatList,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Keyboard,
    TouchableWithoutFeedback
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import { normalize, normalizeFont } from '@shared/lib/normalize';
import { Color, FontFamily, FontSize, Border, Shadow } from '@app/styles/GlobalStyles';
import { CustomTextInput } from '@shared/ui/CustomTextInput/CustomTextInput';
import CustomButton from '@shared/ui/Button/CustomButton';
import { BackButton } from '@shared/ui/Button/BackButton';
import CloseIcon from '@shared/ui/Icon/Profile/CloseIcon';
import { IconCheck } from '@shared/ui/Icon/Common';
import { MapPinIcon } from '@shared/ui/Icon/DistrictManagement/MapPinIcon';
import { fetchAllDistricts } from '@entities/district/model/slice';
import { authApi } from '@entities/auth/api/authApi';
import { useAuth } from '@entities/auth/hooks/useAuth';
import { useCustomAlert } from '@shared/ui/CustomAlert';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';

const roleOptions = [
    { value: 'EMPLOYEE', label: 'Сотрудник', description: 'Работа в офисе или на складе' },
    { value: 'SUPPLIER', label: 'Поставщик', description: 'Поставка товаров' },
    { value: 'DRIVER', label: 'Водитель', description: 'Доставка товаров клиентам' }
];

const STATUS_LABELS = {
    PENDING: 'На рассмотрении',
    APPROVED: 'Одобрена',
    REJECTED: 'Отклонена'
};

export const JoinTeamScreen = () => {
    const navigation = useNavigation();
    const dispatch = useDispatch();
    const { currentUser } = useAuth();
    const { showError, showSuccess } = useCustomAlert();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const placeholderColor = isDark ? colors.textTertiary : Color.textSecondary;

    const { districts, isLoading: districtsLoading } = useSelector(state => state.district);

    const scrollViewRef = useRef(null);

    const [selectedRole, setSelectedRole] = useState('');
    const [selectedDistricts, setSelectedDistricts] = useState([]);
    const [showRoleModal, setShowRoleModal] = useState(false);
    const [showDistrictsModal, setShowDistrictsModal] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [keyboardVisible, setKeyboardVisible] = useState(false);
    const [keyboardHeight, setKeyboardHeight] = useState(0);
    const [focusedField, setFocusedField] = useState(null);
    const [applicationData, setApplicationData] = useState({
        reason: '',
        experience: '',
        additionalInfo: ''
    });
    const [currentApplication, setCurrentApplication] = useState(null);
    const [loadingMyApplication, setLoadingMyApplication] = useState(true);

    // Загружаем заявку пользователя при открытии экрана
    useEffect(() => {
        let cancelled = false;
        const loadMyApplication = async () => {
            try {
                const response = await authApi.getMyStaffApplication();
                if (!cancelled && response?.data?.application) {
                    setCurrentApplication(response.data.application);
                }
            } catch {
                if (!cancelled) setCurrentApplication(null);
            } finally {
                if (!cancelled) setLoadingMyApplication(false);
            }
        };
        loadMyApplication();
        return () => { cancelled = true; };
    }, []);

    // Загружаем районы при монтировании компонента
    useEffect(() => {
        if (districts.length === 0) {
            dispatch(fetchAllDistricts());
        }
    }, [dispatch, districts.length]);

    // Отслеживаем состояние клавиатуры
    useEffect(() => {
        const keyboardDidShowListener = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
            (event) => {
                const height = event.endCoordinates.height;
                setKeyboardHeight(height);
                setKeyboardVisible(true);
            }
        );
        
        const keyboardDidHideListener = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
            () => {
                setKeyboardVisible(false);
                setKeyboardHeight(0);
            }
        );

        return () => {
            keyboardDidShowListener.remove();
            keyboardDidHideListener.remove();
        };
    }, []);

    // Храним позиции полей ввода
    const inputPositions = useRef({});

    // Функция для сохранения позиции поля
    const handleInputLayout = (fieldName) => (event) => {
        const { y } = event.nativeEvent.layout;
        inputPositions.current[fieldName] = y;
    };

    // Функция для обработки фокуса на поле
    const handleInputFocus = (fieldName) => (event) => {
        setFocusedField(fieldName);
        
        // Для Android: прокручиваем к полю после появления клавиатуры
        if (Platform.OS === 'android') {
            setTimeout(() => {
                if (scrollViewRef.current && keyboardVisible) {
                    // Прокручиваем к концу формы, чтобы нижние поля были видны
                    scrollViewRef.current.scrollToEnd({ animated: true });
                }
            }, 350);
        }
    };

    // Обработчик потери фокуса
    const handleInputBlur = () => {
        setFocusedField(null);
    };

    // Обработчик выбора роли
    const handleRoleSelect = (roleValue) => {
        setSelectedRole(roleValue);
        setShowRoleModal(false);
        // Сбрасываем выбранные районы при смене роли
        setSelectedDistricts([]);
    };

    // Обработчик переключения района
    const toggleDistrict = (districtId) => {
        setSelectedDistricts(prev => {
            if (prev.includes(districtId)) {
                return prev.filter(id => id !== districtId);
            } else {
                return [...prev, districtId];
            }
        });
    };

    // Обработчик отправки заявки
    const handleSubmit = async () => {
        if (!selectedRole) {
            showError('Ошибка', 'Пожалуйста, выберите желаемую роль');
            return;
        }

        if ((selectedRole === 'DRIVER' || selectedRole === 'EMPLOYEE') && selectedDistricts.length === 0) {
            showError('Ошибка', 'Пожалуйста, выберите хотя бы один район для работы');
            return;
        }

        try {
            setIsSubmitting(true);

            // Подготавливаем данные для отправки
            const requestData = {
                desiredRole: selectedRole,
                ...(selectedDistricts.length > 0 && { districts: selectedDistricts }),
                ...applicationData
            };

            console.log('Отправляем заявку:', requestData);

            // Отправляем заявку через API
            const response = await authApi.applyForStaff(requestData);

            console.log('Ответ сервера:', response);

            setCurrentApplication(response.data.application);
            showSuccess(
                'Заявка отправлена!',
                'Ваша заявка успешно отправлена. Администратор рассмотрит её в ближайшее время.'
            );

        } catch (error) {
            console.error('Ошибка отправки заявки:', error);
            showError(
                'Ошибка',
                error.response?.data?.message || error.message || 'Не удалось отправить заявку'
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    // Получаем название выбранной роли
    const getSelectedRoleLabel = () => {
        const role = roleOptions.find(r => r.value === selectedRole);
        return role ? role.label : 'Выберите роль';
    };

    // Получаем названия выбранных районов
    const getSelectedDistrictsText = () => {
        if (selectedDistricts.length === 0) return 'Выберите районы';
        
        const selectedNames = districts
            .filter(district => selectedDistricts.includes(district.id))
            .map(district => district.name);
        
        if (selectedNames.length > 2) {
            return `${selectedNames.slice(0, 2).join(', ')} и еще ${selectedNames.length - 2}`;
        }
        
        return selectedNames.join(', ');
    };

    // Нужно ли показывать выбор районов
    const shouldShowDistrictsSelection = selectedRole === 'DRIVER' || selectedRole === 'EMPLOYEE';

    const getStatusLabel = (status) => STATUS_LABELS[status] || status;
    const getRoleLabelByValue = (value) => roleOptions.find(r => r.value === value)?.label || value;

    // Рендер элемента роли
    const renderRoleItem = ({ item }) => (
        <TouchableOpacity
            style={[styles.optionItem, selectedRole === item.value && styles.selectedOptionItem]}
            onPress={() => handleRoleSelect(item.value)}
        >
            <View style={styles.optionContent}>
                <Text style={[styles.optionTitle, selectedRole === item.value && styles.selectedOptionText]}>
                    {item.label}
                </Text>
                <Text style={[styles.optionDescription, selectedRole === item.value && styles.selectedOptionText]}>
                    {item.description}
                </Text>
            </View>
            {selectedRole === item.value && (
                <IconCheck width={20} height={20} color={colors.primary} />
            )}
        </TouchableOpacity>
    );

    // Рендер элемента района
    const renderDistrictItem = ({ item }) => {
        const isSelected = selectedDistricts.includes(item.id);
        
        return (
            <TouchableOpacity
                style={[styles.districtItem, isSelected && styles.selectedDistrictItem]}
                onPress={() => toggleDistrict(item.id)}
            >
                <View style={styles.districtContent}>
                    <View style={styles.districtInfo}>
                        <Text style={[styles.districtName, isSelected && styles.selectedText]}>
                            {item.name}
                        </Text>
                        {item.description && (
                            <Text style={[styles.districtDescription, isSelected && styles.selectedText]}>
                                {item.description}
                            </Text>
                        )}
                    </View>
                    <View style={[styles.checkbox, isSelected && styles.checkedCheckbox]}>
                        {isSelected && (
                            <IconCheck width={16} height={16} color="#FFFFFF" />
                        )}
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    return (
        <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
            <View style={styles.header}>
                <BackButton onPress={() => navigation.goBack()} />
                <Text style={styles.headerTitle}>Присоединиться к команде</Text>
                <View style={styles.headerRight} />
            </View>

            <KeyboardAvoidingView
                style={styles.keyboardAvoidingView}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                enabled={Platform.OS === 'ios'}
                keyboardVerticalOffset={0}
            >
                {loadingMyApplication ? (
                    <View style={styles.statusContainer}>
                        <ActivityIndicator size="large" color={colors.primary} />
                        <Text style={styles.loadingStatusText}>Загрузка...</Text>
                    </View>
                ) : currentApplication ? (
                    <ScrollView
                        style={styles.content}
                        contentContainerStyle={styles.statusScrollContent}
                        showsVerticalScrollIndicator={false}
                    >
                        <View style={styles.formContainer}>
                            <View style={styles.statusCard}>
                                <Text style={styles.statusCardTitle}>Статус заявки</Text>
                                <View style={styles.statusRow}>
                                    <Text style={styles.statusLabel}>Роль:</Text>
                                    <Text style={styles.statusValue}>{getRoleLabelByValue(currentApplication.desiredRole)}</Text>
                                </View>
                                <View style={[styles.statusBadge, styles[`statusBadge_${currentApplication.status}`]]}>
                                    <Text style={[styles.statusBadgeText, styles[`statusBadgeText_${currentApplication.status}`]]}>
                                        {getStatusLabel(currentApplication.status)}
                                    </Text>
                                </View>
                                {currentApplication.createdAt && (
                                    <View style={styles.statusRow}>
                                        <Text style={styles.statusLabel}>Дата подачи:</Text>
                                        <Text style={styles.statusValue}>
                                            {new Date(currentApplication.createdAt).toLocaleDateString('ru-RU', {
                                                day: 'numeric',
                                                month: 'long',
                                                year: 'numeric'
                                            })}
                                        </Text>
                                    </View>
                                )}
                                <Text style={styles.statusHint}>
                                    {currentApplication.status === 'PENDING' && 'Администратор рассмотрит заявку в ближайшее время.'}
                                    {currentApplication.status === 'APPROVED' && 'Ваша заявка одобрена. Ожидайте назначения прав.'}
                                    {currentApplication.status === 'REJECTED' && 'К сожалению, заявка была отклонена. Вы можете обратиться в поддержку.'}
                                </Text>
                                <CustomButton
                                    title="Назад"
                                    onPress={() => navigation.goBack()}
                                    color={Color.blue2}
                                    activeColor="#FFFFFF"
                                />
                            </View>
                        </View>
                    </ScrollView>
                ) : (
                <ScrollView
                    ref={scrollViewRef}
                    style={styles.content}
                    showsVerticalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode={Platform.OS === 'android' ? 'none' : 'on-drag'}
                    contentContainerStyle={[
                        styles.scrollViewContent,
                        { 
                            paddingBottom: keyboardVisible 
                                ? (Platform.OS === 'android' 
                                    ? (keyboardHeight > 0 ? keyboardHeight + normalize(150) : normalize(400))
                                    : normalize(200))
                                : normalize(100) 
                        }
                    ]}
                    bounces={true}
                    scrollEnabled={true}
                    nestedScrollEnabled={true}
                >
                    <View style={styles.formContainer}>
                            <Text style={styles.sectionTitle}>Выберите желаемую роль</Text>
                            <Text style={styles.sectionDescription}>
                                Выберите роль, на которую хотите подать заявку
                            </Text>

                            {/* Селектор роли */}
                            <TouchableOpacity
                                style={styles.selector}
                                onPress={() => setShowRoleModal(true)}
                            >
                                <Text style={[styles.selectorText, !selectedRole && styles.placeholderText]}>
                                    {getSelectedRoleLabel()}
                                </Text>
                                <Text style={styles.selectorIcon}>▼</Text>
                            </TouchableOpacity>

                            {/* Селектор районов (показывается для водителей и сотрудников) */}
                            {shouldShowDistrictsSelection && (
                                <>
                                    <Text style={[styles.sectionTitle, styles.marginTop]}>Районы работы</Text>
                                    <Text style={styles.sectionDescription}>
                                        Выберите районы, в которых готовы работать
                                    </Text>

                                    <TouchableOpacity
                                        style={styles.selector}
                                        onPress={() => setShowDistrictsModal(true)}
                                    >
                                        <View style={styles.selectorContent}>
                                            <MapPinIcon size={20} color={colors.textSecondary} />
                                            <Text style={[
                                                styles.selectorText,
                                                styles.selectorTextWithIcon,
                                                selectedDistricts.length === 0 && styles.placeholderText
                                            ]}>
                                                {getSelectedDistrictsText()}
                                            </Text>
                                        </View>
                                        <Text style={styles.selectorIcon}>▼</Text>
                                    </TouchableOpacity>

                                    {selectedDistricts.length > 0 && (
                                        <Text style={styles.selectedCount}>
                                            Выбрано районов: {selectedDistricts.length}
                                        </Text>
                                    )}
                                </>
                            )}

                            {/* Дополнительные поля */}
                            <Text style={[styles.sectionTitle, styles.marginTop]}>Дополнительная информация</Text>
                            
                            <View 
                                style={styles.inputContainer}
                                onLayout={handleInputLayout('reason')}
                            >
                                <Text style={styles.inputLabel}>Причина желания работать с нами</Text>
                                <CustomTextInput
                                    style={[
                                        styles.textArea,
                                        focusedField === 'reason' && styles.textAreaFocused
                                    ]}
                                    value={applicationData.reason}
                                    onChangeText={(text) => setApplicationData(prev => ({ ...prev, reason: text }))}
                                    onFocus={handleInputFocus('reason')}
                                    onBlur={handleInputBlur}
                                    placeholder="Расскажите, почему хотите работать в нашей команде"
                                    placeholderTextColor={placeholderColor}
                                    multiline
                                    numberOfLines={3}
                                />
                            </View>

                            <View 
                                style={styles.inputContainer}
                                onLayout={handleInputLayout('experience')}
                            >
                                <Text style={styles.inputLabel}>Опыт работы (необязательно)</Text>
                                <CustomTextInput
                                    style={[
                                        styles.textArea,
                                        focusedField === 'experience' && styles.textAreaFocused
                                    ]}
                                    value={applicationData.experience}
                                    onChangeText={(text) => setApplicationData(prev => ({ ...prev, experience: text }))}
                                    onFocus={handleInputFocus('experience')}
                                    onBlur={handleInputBlur}
                                    placeholder="Опишите ваш опыт работы в данной сфере"
                                    placeholderTextColor={placeholderColor}
                                    multiline
                                    numberOfLines={3}
                                />
                            </View>

                            <View 
                                style={styles.inputContainer}
                                onLayout={handleInputLayout('additionalInfo')}
                            >
                                <Text style={styles.inputLabel}>Дополнительная информация (необязательно)</Text>
                                <CustomTextInput
                                    style={[
                                        styles.textArea,
                                        focusedField === 'additionalInfo' && styles.textAreaFocused
                                    ]}
                                    value={applicationData.additionalInfo}
                                    onChangeText={(text) => setApplicationData(prev => ({ ...prev, additionalInfo: text }))}
                                    onFocus={handleInputFocus('additionalInfo')}
                                    onBlur={handleInputBlur}
                                    placeholder="Любая дополнительная информация о себе"
                                    placeholderTextColor={placeholderColor}
                                    multiline
                                    numberOfLines={3}
                                />
                            </View>
                            
                            {/* Дополнительный отступ внизу для Android при открытой клавиатуре */}
                            {Platform.OS === 'android' && keyboardVisible && (
                                <View style={styles.androidKeyboardSpacer} />
                            )}
                    </View>
                </ScrollView>
                )}

                {!currentApplication && (
                <View style={styles.footer}>
                    <CustomButton
                        title={isSubmitting ? "Отправка..." : "Отправить заявку"}
                        onPress={handleSubmit}
                        disabled={isSubmitting || !selectedRole}
                        color={Color.blue2}
                        activeColor="#FFFFFF"
                    />
                </View>
                )}
            </KeyboardAvoidingView>

            {/* Модальное окно выбора роли */}
            <Modal
                visible={showRoleModal}
                animationType="slide"
                transparent={true}
                onRequestClose={() => setShowRoleModal(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContainer}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>Выберите роль</Text>
                            <TouchableOpacity
                                style={styles.closeButton}
                                onPress={() => setShowRoleModal(false)}
                            >
                                <CloseIcon width={24} height={24} color={colors.textSecondary} />
                            </TouchableOpacity>
                        </View>

                        <FlatList
                            data={roleOptions}
                            keyExtractor={(item) => item.value}
                            renderItem={renderRoleItem}
                            showsVerticalScrollIndicator={false}
                        />
                    </View>
                </View>
            </Modal>

            {/* Модальное окно выбора районов */}
            <Modal
                visible={showDistrictsModal}
                animationType="slide"
                transparent={true}
                onRequestClose={() => setShowDistrictsModal(false)}
            >
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContainer}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>Выберите районы</Text>
                            <TouchableOpacity
                                style={styles.closeButton}
                                onPress={() => setShowDistrictsModal(false)}
                            >
                                <CloseIcon width={24} height={24} color={colors.textSecondary} />
                            </TouchableOpacity>
                        </View>

                        <View style={styles.counter}>
                            <Text style={styles.counterText}>
                                Выбрано районов: {selectedDistricts.length}
                            </Text>
                        </View>

                        {districtsLoading ? (
                            <View style={styles.loadingContainer}>
                                <ActivityIndicator size="large" color={colors.primary} />
                                <Text style={styles.loadingText}>Загрузка районов...</Text>
                            </View>
                        ) : (
                            <FlatList
                                data={districts}
                                keyExtractor={(item) => item.id.toString()}
                                renderItem={renderDistrictItem}
                                showsVerticalScrollIndicator={false}
                                ListEmptyComponent={() => (
                                    <View style={styles.emptyContainer}>
                                        <Text style={styles.emptyText}>
                                            Районы не найдены
                                        </Text>
                                    </View>
                                )}
                            />
                        )}

                        <View style={styles.modalFooter}>
                            <CustomButton
                                title="Готово"
                                onPress={() => setShowDistrictsModal(false)}
                                color={Color.blue2}
                                activeColor="#FFFFFF"
                            />
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
};

const createStyles = (colors, isDark) => {
    const selectedRowBg = isDark ? 'rgba(124, 127, 232, 0.15)' : '#F0F8FF';
    const statusBadgeBg = {
        PENDING: isDark ? 'rgba(255, 210, 74, 0.15)' : '#FFF3E0',
        APPROVED: isDark ? 'rgba(74, 222, 128, 0.15)' : '#E8F5E9',
        REJECTED: isDark ? 'rgba(255, 92, 82, 0.15)' : '#FFEBEE',
    };
    const statusBadgeText = {
        PENDING: isDark ? '#FFD24A' : '#E65100',
        APPROVED: isDark ? '#4ADE80' : '#2E7D32',
        REJECTED: isDark ? '#FF5C52' : '#C62828',
    };

    return StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.background,
        paddingBottom: 120
    },
    keyboardAvoidingView: {
        flex: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: normalize(20),
        paddingVertical: normalize(15),
        borderBottomWidth: 0.5,
        borderBottomColor: colors.border,
        backgroundColor: colors.background,
    },
    headerTitle: {
        fontSize: normalizeFont(18),
        fontWeight: '600',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
    },
    headerRight: {
        width: normalize(34),
    },
    content: {
        flex: 1,
    },
    scrollViewContent: {
        flexGrow: 1,
    },
    statusContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: normalize(40),
    },
    loadingStatusText: {
        fontSize: normalizeFont(14),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        marginTop: normalize(12),
    },
    statusScrollContent: {
        flexGrow: 1,
        paddingBottom: normalize(40),
    },
    statusCard: {
        padding: normalize(24),
        backgroundColor: isDark ? colors.surfaceElevated : '#F8F9FA',
        borderRadius: normalize(16),
        borderWidth: 1,
        borderColor: colors.border,
    },
    statusCardTitle: {
        fontSize: normalizeFont(20),
        fontWeight: '600',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        marginBottom: normalize(20),
        textAlign: 'center',
    },
    statusRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: normalize(12),
    },
    statusLabel: {
        fontSize: normalizeFont(14),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
    },
    statusValue: {
        fontSize: normalizeFont(14),
        fontWeight: '500',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
    },
    statusBadge: {
        alignSelf: 'flex-start',
        paddingHorizontal: normalize(16),
        paddingVertical: normalize(8),
        borderRadius: normalize(20),
        marginBottom: normalize(16),
    },
    statusBadge_PENDING: {
        backgroundColor: statusBadgeBg.PENDING,
    },
    statusBadge_APPROVED: {
        backgroundColor: statusBadgeBg.APPROVED,
    },
    statusBadge_REJECTED: {
        backgroundColor: statusBadgeBg.REJECTED,
    },
    statusBadgeText: {
        fontSize: normalizeFont(14),
        fontWeight: '600',
        fontFamily: FontFamily.sFProText,
    },
    statusBadgeText_PENDING: { color: statusBadgeText.PENDING },
    statusBadgeText_APPROVED: { color: statusBadgeText.APPROVED },
    statusBadgeText_REJECTED: { color: statusBadgeText.REJECTED },
    statusHint: {
        fontSize: normalizeFont(14),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        lineHeight: normalize(20),
        marginBottom: normalize(24),
    },
    formContainer: {
        padding: normalize(20),
    },
    sectionTitle: {
        fontSize: normalizeFont(18),
        fontWeight: '600',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        marginBottom: normalize(8),
    },
    sectionDescription: {
        fontSize: normalizeFont(14),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        marginBottom: normalize(16),
        lineHeight: normalize(20),
    },
    marginTop: {
        marginTop: normalize(24),
    },
    selector: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: normalize(16),
        paddingVertical: normalize(14),
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: normalize(12),
        backgroundColor: isDark ? colors.surfaceElevated : '#FFFFFF',
        marginBottom: normalize(8),
    },
    selectorContent: {
        flexDirection: 'row',
        alignItems: 'center',
        flex: 1,
    },
    selectorText: {
        fontSize: normalizeFont(16),
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
    },
    selectorTextWithIcon: {
        marginLeft: normalize(12),
    },
    placeholderText: {
        color: colors.textSecondary,
    },
    selectorIcon: {
        fontSize: normalizeFont(16),
        color: colors.textSecondary,
    },
    selectedCount: {
        fontSize: normalizeFont(12),
        color: colors.primary,
        fontFamily: FontFamily.sFProText,
        marginTop: normalize(4),
    },
    inputContainer: {
        marginBottom: normalize(20),
    },
    inputLabel: {
        fontSize: normalizeFont(14),
        fontWeight: '500',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        marginBottom: normalize(8),
    },
    textArea: {
        minHeight: normalize(80),
        textAlignVertical: 'top',
        paddingTop: normalize(12),
        paddingHorizontal: normalize(12),
        paddingBottom: normalize(12),
        borderWidth: 1.5,
        borderColor: colors.border,
        borderRadius: normalize(12),
        backgroundColor: isDark ? colors.surfaceElevated : '#FAFAFA',
        fontSize: normalizeFont(16),
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        shadowColor: '#000',
        shadowOffset: {
            width: 0,
            height: 1,
        },
        shadowOpacity: isDark ? 0 : 0.05,
        shadowRadius: 2,
        elevation: isDark ? 0 : 2,
    },
    textAreaFocused: {
        borderColor: colors.primary,
        borderWidth: 2,
        backgroundColor: isDark ? colors.surface : '#FFFFFF',
        shadowColor: colors.primary,
        shadowOffset: {
            width: 0,
            height: 2,
        },
        shadowOpacity: isDark ? 0 : 0.15,
        shadowRadius: 4,
        elevation: isDark ? 0 : 4,
    },
    footer: {
        padding: normalize(20),
        borderTopWidth: 0.5,
        borderTopColor: colors.border,
        backgroundColor: colors.background,
    },

    // Стили для модальных окон
    modalOverlay: {
        flex: 1,
        backgroundColor: colors.modalOverlay,
        justifyContent: 'flex-end',
    },
    modalContainer: {
        backgroundColor: colors.surface,
        borderTopLeftRadius: normalize(20),
        borderTopRightRadius: normalize(20),
        maxHeight: '80%',
    },
    modalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: normalize(20),
        paddingVertical: normalize(16),
        borderBottomWidth: 0.5,
        borderBottomColor: colors.border,
    },
    modalTitle: {
        fontSize: normalizeFont(18),
        fontWeight: '600',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
    },
    closeButton: {
        padding: normalize(4),
    },
    counter: {
        paddingHorizontal: normalize(20),
        paddingVertical: normalize(12),
        backgroundColor: isDark ? colors.surfaceElevated : '#F8F9FA',
        borderBottomWidth: 0.5,
        borderBottomColor: colors.border,
    },
    counterText: {
        fontSize: normalizeFont(14),
        fontWeight: '500',
        color: colors.primary,
        fontFamily: FontFamily.sFProText,
        textAlign: 'center',
    },
    loadingContainer: {
        padding: normalize(40),
        alignItems: 'center',
    },
    loadingText: {
        fontSize: normalizeFont(14),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        marginTop: normalize(12),
    },
    emptyContainer: {
        padding: normalize(40),
        alignItems: 'center',
    },
    emptyText: {
        fontSize: normalizeFont(16),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        textAlign: 'center',
    },
    modalFooter: {
        padding: normalize(20),
        borderTopWidth: 0.5,
        borderTopColor: colors.border,
    },

    // Стили для опций роли
    optionItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: normalize(20),
        paddingVertical: normalize(16),
        borderBottomWidth: 0.5,
        borderBottomColor: colors.border,
    },
    selectedOptionItem: {
        backgroundColor: selectedRowBg,
    },
    optionContent: {
        flex: 1,
    },
    optionTitle: {
        fontSize: normalizeFont(16),
        fontWeight: '500',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        marginBottom: normalize(4),
    },
    optionDescription: {
        fontSize: normalizeFont(14),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
    },
    selectedOptionText: {
        color: colors.primary,
    },

    // Стили для районов
    districtItem: {
        paddingHorizontal: normalize(20),
        paddingVertical: normalize(12),
        borderBottomWidth: 0.5,
        borderBottomColor: colors.border,
    },
    selectedDistrictItem: {
        backgroundColor: selectedRowBg,
    },
    districtContent: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    districtInfo: {
        flex: 1,
        marginRight: normalize(12),
    },
    districtName: {
        fontSize: normalizeFont(16),
        fontWeight: '500',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        marginBottom: normalize(2),
    },
    districtDescription: {
        fontSize: normalizeFont(12),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
    },
    selectedText: {
        color: colors.primary,
    },
    checkbox: {
        width: normalize(24),
        height: normalize(24),
        borderRadius: normalize(12),
        borderWidth: 2,
        borderColor: colors.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    checkedCheckbox: {
        backgroundColor: colors.primary,
        borderColor: colors.primary,
    },
    keyboardSpacer: {
        height: normalize(200),
        minHeight: normalize(200),
    },
    androidKeyboardSpacer: {
        height: normalize(250),
        minHeight: normalize(250),
    },
});
};