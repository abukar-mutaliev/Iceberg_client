import React, { useState, useEffect, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    TextInput,
    ActivityIndicator,
    ScrollView,
    KeyboardAvoidingView,
    Platform
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {CommonActions, useNavigation} from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import { FontFamily, Border } from '@app/styles/GlobalStyles';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import { ThemedStatusBar } from '@shared/ui/ThemedStatusBar/ThemedStatusBar';
import ArrowBackIcon from '@shared/ui/Icon/Common/ArrowBackIcon';
import { useCustomAlert } from '@shared/ui/CustomAlert';
import { changePassword, fetchProfile } from '@entities/profile';
import { selectProfileLoading, selectProfileError } from '@entities/profile/model/selectors';
import { loadUserProfile, removeTokensFromStorage, selectUser, setUser } from '@entities/auth';

export const ChangePasswordScreen = () => {
    const navigation = useNavigation();
    const dispatch = useDispatch();
    const isLoading = useSelector(selectProfileLoading);
    const error = useSelector(selectProfileError);
    const user = useSelector(selectUser);
    const profileData = useSelector((state) => state.profile?.data);
    const passwordSet = user?.passwordSet ?? profileData?.passwordSet;
    const isInitialSet = passwordSet === false;
    const { showError, showSuccess } = useCustomAlert();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showCurrentPassword, setShowCurrentPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [validationErrors, setValidationErrors] = useState({});

    useEffect(() => {
        dispatch(loadUserProfile());
        dispatch(fetchProfile());
    }, [dispatch]);

    useEffect(() => {
        if (currentPassword) {
            setValidationErrors(prev => ({ ...prev, currentPassword: '' }));
        }
        if (newPassword) {
            setValidationErrors(prev => ({ ...prev, newPassword: '' }));
        }
        if (confirmPassword) {
            setValidationErrors(prev => ({ ...prev, confirmPassword: '' }));
        }
    }, [currentPassword, newPassword, confirmPassword]);

    useEffect(() => {
        if (error) {
            showError('Ошибка', error);
        }
    }, [error, showError]);

    const handleGoBack = () => {
        navigation.goBack();
    };

    const validateForm = () => {
        const errors = {};

        if (!isInitialSet && !currentPassword) {
            errors.currentPassword = 'Введите текущий пароль';
        }

        if (!newPassword) {
            errors.newPassword = 'Введите новый пароль';
        } else if (newPassword.length < 6) {
            errors.newPassword = 'Пароль должен быть не менее 6 символов';
        } else if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(newPassword)) {
            errors.newPassword = 'Пароль должен содержать строчную и заглавную буквы, а также цифру';
        }

        if (!confirmPassword) {
            errors.confirmPassword = isInitialSet
                ? 'Подтвердите пароль'
                : 'Подтвердите новый пароль';
        } else if (newPassword !== confirmPassword) {
            errors.confirmPassword = 'Пароли не совпадают';
        }

        setValidationErrors(errors);
        return Object.keys(errors).length === 0;
    };

    const handleChangePassword = async () => {
        if (!validateForm()) return;

        try {
            const result = await dispatch(changePassword({
                ...(isInitialSet ? {} : { currentPassword }),
                newPassword
            })).unwrap();

            if (result) {
                const initialSet = result?.data?.isInitialSet === true;

                if (initialSet) {
                    dispatch(setUser({ ...user, passwordSet: true }));
                    showSuccess(
                        'Успешно',
                        'Пароль установлен. Теперь вы можете входить по номеру телефона и паролю.',
                        [
                            {
                                text: 'ОК',
                                style: 'primary',
                                onPress: () => navigation.goBack()
                            }
                        ]
                    );
                    return;
                }

                showSuccess(
                    'Успешно',
                    'Пароль успешно изменен. Пожалуйста, войдите в систему снова.',
                    [
                        {
                            text: 'ОК',
                            style: 'primary',
                            onPress: () => {
                                removeTokensFromStorage().then(() => {
                                    dispatch({
                                        type: 'auth/resetState'
                                    });

                                    navigation.dispatch(
                                        CommonActions.reset({
                                            index: 0,
                                            routes: [
                                                { name: 'Auth' }
                                            ],
                                        })
                                    );
                                });
                            }
                        }
                    ]
                );
            }
        } catch (error) {
            console.error('Ошибка при смене пароля:', error);
        }
    };

    return (
        <SafeAreaView style={styles.container} edges={['top', 'left', 'right', 'bottom']}>
            <ThemedStatusBar />
            <View style={styles.header}>
                <TouchableOpacity style={styles.backButton} onPress={handleGoBack}>
                    <ArrowBackIcon width={24} height={24} color={colors.primary} />
                </TouchableOpacity>
                <View style={styles.titleContainer}>
                    <Text style={styles.title}>
                        {isInitialSet ? 'Установка пароля' : 'Изменение пароля'}
                    </Text>
                </View>
            </View>

            <KeyboardAvoidingView
                style={{ flex: 1 }}
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
            >
                <ScrollView 
                    style={styles.content}
                    contentContainerStyle={styles.contentContainer}
                    keyboardShouldPersistTaps="handled"
                    showsVerticalScrollIndicator={false}
                >
                {isInitialSet && (
                    <Text style={styles.hintText}>
                        Задайте пароль, чтобы входить по номеру телефона и паролю без SMS-кода.
                    </Text>
                )}

                {!isInitialSet && (
                <View style={styles.inputContainer}>
                    <Text style={styles.label}>Текущий пароль</Text>
                    <View style={[styles.inputWrapper, validationErrors.currentPassword && styles.errorInput]}>
                        <TextInput
                            style={[styles.input, styles.passwordInput]}
                            value={currentPassword}
                            onChangeText={setCurrentPassword}
                            secureTextEntry={!showCurrentPassword}
                            placeholder="Введите текущий пароль"
                            placeholderTextColor={colors.textTertiary}
                            keyboardAppearance={colors.keyboardAppearance}
                        />
                        <TouchableOpacity
                            onPress={() => setShowCurrentPassword(!showCurrentPassword)}
                            style={styles.eyeIcon}
                        >
                            <Text style={styles.eyeText}>{showCurrentPassword ? '👁️' : '👁️‍🗨️'}</Text>
                        </TouchableOpacity>
                    </View>
                    {validationErrors.currentPassword && (
                        <Text style={styles.errorText}>{validationErrors.currentPassword}</Text>
                    )}
                </View>
                )}

                <View style={styles.inputContainer}>
                    <Text style={styles.label}>{isInitialSet ? 'Пароль' : 'Новый пароль'}</Text>
                    <View style={[styles.inputWrapper, validationErrors.newPassword && styles.errorInput]}>
                        <TextInput
                            style={[styles.input, styles.passwordInput]}
                            value={newPassword}
                            onChangeText={setNewPassword}
                            secureTextEntry={!showNewPassword}
                            placeholder={isInitialSet ? 'Введите пароль' : 'Введите новый пароль'}
                            placeholderTextColor={colors.textTertiary}
                            keyboardAppearance={colors.keyboardAppearance}
                        />
                        <TouchableOpacity
                            onPress={() => setShowNewPassword(!showNewPassword)}
                            style={styles.eyeIcon}
                        >
                            <Text style={styles.eyeText}>{showNewPassword ? '👁️' : '👁️‍🗨️'}</Text>
                        </TouchableOpacity>
                    </View>
                    {validationErrors.newPassword && (
                        <Text style={styles.errorText}>{validationErrors.newPassword}</Text>
                    )}
                </View>

                <View style={styles.inputContainer}>
                    <Text style={styles.label}>Подтверждение пароля</Text>
                    <View style={[styles.inputWrapper, validationErrors.confirmPassword && styles.errorInput]}>
                        <TextInput
                            style={[styles.input, styles.passwordInput]}
                            value={confirmPassword}
                            onChangeText={setConfirmPassword}
                            secureTextEntry={!showConfirmPassword}
                            placeholder={isInitialSet ? 'Подтвердите пароль' : 'Подтвердите новый пароль'}
                            placeholderTextColor={colors.textTertiary}
                            keyboardAppearance={colors.keyboardAppearance}
                        />
                        <TouchableOpacity
                            onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                            style={styles.eyeIcon}
                        >
                            <Text style={styles.eyeText}>{showConfirmPassword ? '👁️' : '👁️‍🗨️'}</Text>
                        </TouchableOpacity>
                    </View>
                    {validationErrors.confirmPassword && (
                        <Text style={styles.errorText}>{validationErrors.confirmPassword}</Text>
                    )}
                </View>

                <View style={styles.buttonContainer}>
                    <TouchableOpacity
                        style={styles.saveButton}
                        onPress={handleChangePassword}
                        disabled={isLoading}
                    >
                        {isLoading ? (
                            <ActivityIndicator color={colors.menuItemActiveText} />
                        ) : (
                            <Text style={styles.saveButtonText}>Сохранить</Text>
                        )}
                    </TouchableOpacity>
                </View>
            </ScrollView>
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.background,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 16,
        paddingHorizontal: 16,
        position: 'relative',
    },
    backButton: {
        padding: 8,
        zIndex: 1,
    },
    titleContainer: {
        position: 'absolute',
        left: 0,
        right: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    title: {
        fontSize: 18,
        fontWeight: '500',
        fontFamily: FontFamily.sFProText,
        color: colors.textPrimary,
        textAlign: 'center',
    },
    content: {
        flex: 1,
    },
    contentContainer: {
        padding: 16,
    },
    hintText: {
        fontSize: 14,
        fontFamily: FontFamily.sFProText,
        color: colors.textSecondary,
        marginBottom: 24,
        lineHeight: 20,
    },
    inputContainer: {
        marginBottom: 24,
    },
    label: {
        fontSize: 14,
        fontFamily: FontFamily.sFProText,
        color: colors.textPrimary,
        marginBottom: 8,
    },
    inputWrapper: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: isDark ? colors.border : '#E0E0E0',
        borderRadius: Border.br_3xs,
        paddingHorizontal: 12,
        height: 50,
        backgroundColor: isDark ? colors.surfaceElevated : '#FAFAFA',
    },
    input: {
        flex: 1,
        height: '100%',
        fontFamily: FontFamily.sFProText,
        color: colors.textPrimary,
    },
    passwordInput: {
        fontFamily: Platform.select({
            android: 'sans-serif',
            ios: undefined,
        }),
    },
    eyeIcon: {
        padding: 8,
    },
    eyeText: {
        fontSize: 16,
    },
    errorInput: {
        borderColor: colors.error,
    },
    errorText: {
        color: colors.error,
        fontSize: 12,
        fontFamily: FontFamily.sFProText,
        marginTop: 4,
    },
    buttonContainer: {
        marginTop: 16,
    },
    saveButton: {
        backgroundColor: colors.primary,
        borderRadius: Border.br_3xs,
        paddingVertical: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    saveButtonText: {
        color: colors.menuItemActiveText,
        fontSize: 16,
        fontFamily: FontFamily.sFProText,
        fontWeight: '500',
    },
});

export default ChangePasswordScreen; 
