import React, { useMemo, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    Modal,
    TextInput,
    TouchableOpacity,
    ActivityIndicator,
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { deleteProfile, selectIsProfileDeleting, selectProfileError } from '@entities/profile';
import { resetState, removeTokensFromStorage, selectUser } from '@entities/auth';
import { FontFamily, Border } from '@shared/styles/GlobalStyles';
import { useCustomAlert } from '@shared/ui/CustomAlert';
import { useTheme } from '@shared/theme/ThemeProvider';

const DeleteAccountModal = ({ visible, onClose }) => {
    const [password, setPassword] = useState('');
    const [localError, setLocalError] = useState(null);

    const dispatch = useDispatch();
    const navigation = useNavigation();
    const { showSuccess } = useCustomAlert();
    const { colors } = useTheme();

    const isDeleting = useSelector(selectIsProfileDeleting);
    const reduxError = useSelector(selectProfileError);
    const user = useSelector(selectUser);
    const profileData = useSelector((state) => state.profile?.data);
    const passwordSet = user?.passwordSet ?? profileData?.passwordSet;
    const requiresPassword = passwordSet === true;

    const error = localError || reduxError;
    const styles = useMemo(() => createStyles(colors), [colors]);

    const handleCancel = () => {
        setPassword('');
        setLocalError(null);
        onClose();
    };

    const handleSuccessfulDeletion = async () => {
        try {
            console.log('🗑️ Обработка успешного удаления аккаунта...');

            // Деактивируем OneSignal токен при удалении аккаунта
            try {
                console.log('🔄 Деактивация push-токена при удалении аккаунта...');
                const PushNotificationService = require('@entities/notification/lib/push/PushNotificationService').default;
                await PushNotificationService.clearUserContext();
                console.log('✅ Push-токен деактивирован при удалении аккаунта');
            } catch (pushError) {
                console.warn('⚠️ Ошибка деактивации push-токена при удалении:', pushError);
            }

            // Очищаем токены авторизации
            await removeTokensFromStorage();

            // Сбрасываем состояние приложения
            dispatch(resetState());

            onClose();

            // Переходим на главный экран (неавторизованный)
            navigation.reset({
                index: 0,
                routes: [{ name: 'Main' }],
            });

            console.log('✅ Очистка данных после удаления аккаунта завершена');
        } catch (error) {
            console.error('❌ Ошибка при очистке данных после удаления:', error);
        }
    };
    const handleConfirm = async () => {
        if (requiresPassword) {
            if (!password) {
                setLocalError('Введите пароль для подтверждения');
                return;
            }

            if (password.length < 6) {
                setLocalError('Пароль должен содержать минимум 6 символов');
                return;
            }
        }

        setLocalError(null);

        try {
            await dispatch(
                deleteProfile(requiresPassword ? { password } : {})
            ).unwrap();

            showSuccess(
                'Аккаунт удален',
                'Ваш аккаунт был успешно удален',
                [
                    {
                        text: 'ОК',
                        style: 'primary',
                        onPress: handleSuccessfulDeletion
                    }
                ]
            );
        } catch (err) {
            // Обработка случая, когда пользователь уже удален (404)
            if (err &&
                (typeof err === 'object' && (err.code === 404 || err.status === 404)) ||
                (typeof err === 'string' && (err.includes('не найден') || err.includes('Not Found')))) {
                handleSuccessfulDeletion();
                return;
            }

            // Определяем сообщение об ошибке
            // handleError в slice.js возвращает строку, поэтому err обычно строка
            let errorMessage = '';
            if (typeof err === 'string') {
                errorMessage = err;
            } else if (err?.message) {
                errorMessage = err.message;
            } else if (err?.data?.message) {
                errorMessage = err.data.message;
            } else if (err?.response?.data?.message) {
                errorMessage = err.response.data.message;
            } else {
                errorMessage = 'Произошла ошибка при удалении аккаунта';
            }

            // Проверяем, является ли ошибка ошибкой неправильного пароля
            // Важно: проверяем ТОЛЬКО на точное совпадение "Неверный пароль"
            // Ошибки валидации (например, "Пароль должен содержать минимум 6 символов") 
            // НЕ являются ошибками неправильного пароля
            const errorMessageLower = errorMessage.toLowerCase().trim();
            
            // Точная проверка на "Неверный пароль" (без учета ошибок валидации)
            const isPasswordError = 
                errorMessageLower === 'неверный пароль' ||
                errorMessageLower === 'invalid password' ||
                errorMessageLower === 'wrong password' ||
                (errorMessageLower.includes('неверный пароль') && !errorMessageLower.includes('должен')) ||
                (errorMessageLower.includes('invalid password') && !errorMessageLower.includes('must')) ||
                (errorMessageLower.includes('wrong password') && !errorMessageLower.includes('must'));

            // Показываем понятное сообщение об ошибке пароля
            if (isPasswordError) {
                setLocalError('Неверный пароль. Проверьте правильность введенного пароля.');
            } else {
                // Для всех остальных ошибок (включая валидацию) показываем оригинальное сообщение
                setLocalError(errorMessage);
            }
        }
    };

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={handleCancel}
        >
            <View style={styles.centeredView}>
                <View style={styles.modalView}>
                    <Text style={styles.modalTitle}>Удаление аккаунта</Text>

                    <Text style={styles.warningText}>
                        Внимание! Это действие невозможно отменить. Все ваши данные будут удалены безвозвратно.
                    </Text>

                    {requiresPassword ? (
                        <>
                            <Text style={styles.passwordLabel}>
                                Введите пароль для подтверждения:
                            </Text>

                            <TextInput
                                style={[
                                    styles.passwordInput,
                                    error && styles.passwordInputError
                                ]}
                                secureTextEntry
                                value={password}
                                onChangeText={(text) => {
                                    setPassword(text);
                                    if (localError) setLocalError(null);
                                }}
                                placeholder="Ваш пароль"
                                placeholderTextColor={colors.textTertiary}
                                autoCapitalize="none"
                                editable={!isDeleting}
                            />
                        </>
                    ) : (
                        <Text style={styles.confirmHint}>
                            Вы входите по номеру телефона. Для удаления аккаунта достаточно подтвердить действие.
                        </Text>
                    )}

                    {error && <Text style={styles.errorText}>{error}</Text>}

                    <View style={styles.buttonsContainer}>
                        <TouchableOpacity
                            style={[styles.button, styles.cancelButton]}
                            onPress={handleCancel}
                            disabled={isDeleting}
                        >
                            <Text style={styles.buttonText}>Отмена</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[
                                styles.button,
                                styles.confirmButton,
                                isDeleting && styles.disabledButton
                            ]}
                            onPress={handleConfirm}
                            disabled={isDeleting}
                        >
                            {isDeleting ? (
                                <ActivityIndicator size="small" color="#fff" />
                            ) : (
                                <Text style={[styles.buttonText, styles.confirmButtonText]}>
                                    Подтвердить
                                </Text>
                            )}
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
};

const createStyles = (colors) => StyleSheet.create({
    centeredView: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: colors.modalOverlay,
    },
    modalView: {
        width: '85%',
        backgroundColor: colors.surface,
        borderRadius: Border.br_3xs,
        padding: 24,
        shadowColor: colors.shadowColor,
        shadowOffset: {
            width: 0,
            height: 2,
        },
        shadowOpacity: 0.25,
        shadowRadius: 4,
        elevation: 5,
    },
    modalTitle: {
        fontFamily: FontFamily.sFProText,
        fontSize: 18,
        fontWeight: '600',
        marginBottom: 16,
        textAlign: 'center',
        color: colors.textPrimary,
    },
    warningText: {
        fontFamily: FontFamily.sFProText,
        fontSize: 14,
        color: colors.error,
        marginBottom: 20,
        textAlign: 'center',
    },
    passwordLabel: {
        fontFamily: FontFamily.sFProText,
        fontSize: 14,
        marginBottom: 8,
        color: colors.textPrimary,
    },
    confirmHint: {
        fontFamily: FontFamily.sFProText,
        fontSize: 14,
        marginBottom: 16,
        color: colors.textSecondary,
        textAlign: 'center',
        lineHeight: 20,
    },
    passwordInput: {
        borderWidth: 1,
        borderColor: colors.inputBorder,
        backgroundColor: colors.inputBackground,
        color: colors.textPrimary,
        borderRadius: Border.br_3xs,
        padding: 12,
        marginBottom: 16,
        fontFamily: FontFamily.sFProText,
        fontSize: 14,
    },
    passwordInputError: {
        borderColor: colors.error,
        borderWidth: 1.5,
    },
    errorText: {
        color: colors.error,
        marginBottom: 16,
        fontFamily: FontFamily.sFProText,
        fontSize: 14,
    },
    buttonsContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    button: {
        padding: 12,
        borderRadius: Border.br_3xs,
        flex: 1,
        alignItems: 'center',
    },
    cancelButton: {
        backgroundColor: colors.surfaceSecondary,
        marginRight: 8,
    },
    confirmButton: {
        backgroundColor: colors.error,
        marginLeft: 8,
    },
    disabledButton: {
        opacity: 0.5,
    },
    buttonText: {
        fontFamily: FontFamily.sFProText,
        fontSize: 14,
        fontWeight: '500',
        color: colors.textPrimary,
    },
    confirmButtonText: {
        color: '#fff',
    },
});

export default DeleteAccountModal;