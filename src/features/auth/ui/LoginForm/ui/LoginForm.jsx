import React, {useState, useEffect, useRef, useMemo} from 'react';
import {
    View,
    Text,
    TextInput,
    TouchableOpacity,
    ActivityIndicator,
    Platform,
    StyleSheet,
    Dimensions,
    PixelRatio,
    Keyboard,
    Animated,
    ScrollView,
    Alert
} from 'react-native';
import {useDispatch, useSelector} from 'react-redux';
import {useNavigation} from '@react-navigation/native';
import {Ionicons} from '@expo/vector-icons';
import {login, clearError, setTokens, setUser, loadUserProfile} from '@entities/auth';
import {selectEmail, selectPassword, setEmail, setPassword} from '@entities/auth';
import {CustomTextInput} from '@shared/ui/CustomTextInput/CustomTextInput';
import {clearProfile, fetchProfile} from '@entities/profile';
import {normalize, normalizeFont} from "@shared/lib/normalize";
import {useTheme} from '@app/providers/themeProvider/ThemeProvider';


export const LoginForm = ({ onForgotPassword }) => {
    const dispatch = useDispatch();
    const navigation = useNavigation();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const email = useSelector(selectEmail) || '';
    const password = useSelector(selectPassword) || '';
    const isLoading = useSelector((state) => state.auth?.isLoading ?? false);
    const placeholderColor = isDark ? colors.textTertiary : '#888';
    const error = useSelector((state) => state.auth?.error);
    const passwordIconColor = isLoading
        ? (isDark ? colors.textTertiary : '#999')
        : (isDark ? colors.primary : '#3339b0');

    const [emailError, setEmailError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [formError, setFormError] = useState('');
    const [localEmail, setLocalEmail] = useState(email);
    const [localPassword, setLocalPassword] = useState(password);
    const passwordRef = useRef(password);
    const [isPasswordVisible, setIsPasswordVisible] = useState(false);
    const [keyboardVisible, setKeyboardVisible] = useState(false);

    // Анимированное значение для смещения формы
    const formMarginTop = useRef(new Animated.Value(0)).current;

    // Слушатели клавиатуры
    useEffect(() => {
        const keyboardWillShowListener = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
            (event) => {
                setKeyboardVisible(true);
                // Анимируем смещение формы вверх при появлении клавиатуры
                Animated.timing(formMarginTop, {
                    toValue: -normalize(60), // Смещаем форму вверх
                    duration: Platform.OS === 'ios' ? event.duration : 300,
                    useNativeDriver: false
                }).start();
            }
        );

        const keyboardWillHideListener = Keyboard.addListener(
            Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
            (event) => {
                setKeyboardVisible(false);
                // Возвращаем форму в исходное положение при скрытии клавиатуры
                Animated.timing(formMarginTop, {
                    toValue: 0,
                    duration: Platform.OS === 'ios' ? event.duration : 300,
                    useNativeDriver: false
                }).start();
            }
        );

        return () => {
            keyboardWillShowListener.remove();
            keyboardWillHideListener.remove();
        };
    }, []);

    // Синхронизируем локальное состояние с Redux только при монтировании
    useEffect(() => {
        if (email) {
            setLocalEmail(email);
        }
    }, []); // Убрали зависимость от email

    useEffect(() => {
        if (password) {
            passwordRef.current = password;
            setLocalPassword(password);
        }
    }, []); // Убрали зависимость от password

    useEffect(() => {
        if (email) setEmailError('');
        if (password) setPasswordError('');
        if (email || password) setFormError('');
    }, [email, password]);

    useEffect(() => {
        if (error && !isLoading) {
            handleErrorDisplay(error);
        } else {
            setEmailError('');
            setPasswordError('');
            setFormError('');
        }
    }, [error, isLoading]);

    const handleErrorDisplay = (errorMessage) => {
        if (!errorMessage) return;

        const lowerCaseError = typeof errorMessage === 'string'
            ? errorMessage.toLowerCase()
            : '';

        // «Неверный email или пароль» сервер отдаёт и когда аккаунта нет,
        // и когда пароль не подошёл. Это не признак отсутствия пользователя.
        if (lowerCaseError.includes('неверный email или пароль') ||
            lowerCaseError.includes('неверный номер телефона или пароль')) {
            setFormError('Неверный email или пароль');
            setEmailError('');
            setPasswordError('');
        } else if (lowerCaseError.includes('не найден')) {
            setEmailError('Пользователь не найден');
            setPasswordError('');
            setFormError('');
        } else if (lowerCaseError.includes('пароль') ||
            lowerCaseError.includes('password') ||
            lowerCaseError.includes('credentials')) {
            setPasswordError('Неверный пароль');
            setEmailError('');
            setFormError('');
        } else if (lowerCaseError.includes('401') ||
            lowerCaseError.includes('unauthorized') ||
            lowerCaseError.includes('неверн')) {
            setPasswordError('Неверные данные для входа');
            setEmailError('');
            setFormError('');
        } else {
            setFormError(errorMessage);
            setEmailError('');
            setPasswordError('');
        }
    };

    const validateForm = () => {
        let isValid = true;

        if (!localEmail) {
            setEmailError('Пожалуйста, введите email или номер телефона');
            isValid = false;
        } else {
            // Проверяем, является ли введенное значение телефоном или email
            const isPhone = /^[+8]?\d[\d\s\-()]+$/.test(localEmail);
            const isEmail = /\S+@\S+\.\S+/.test(localEmail);

            if (!isPhone && !isEmail) {
                setEmailError('Пожалуйста, введите корректный email или номер телефона');
                isValid = false;
            }
        }

        if (!localPassword) {
            setPasswordError('Пожалуйста, введите пароль');
            isValid = false;
        }

        return isValid;
    };

    const handleLogin = () => {
        if (isLoading) {
            return;
        }

        setEmailError('');
        setPasswordError('');
        setFormError('');
        dispatch(clearError());

        if (!validateForm()) {
            return;
        }

        const identifier = localEmail.trim();
        const passwordToSend = passwordRef.current;

        // Сохраняем введенные данные в Redux только перед отправкой
        dispatch(setEmail(identifier));
        dispatch(setPassword(passwordToSend));

        dispatch(login({email: identifier, password: passwordToSend}))
            .unwrap()
            .then(result => {
                if (result.requiresTwoFactor) {
                    return;
                }

                if (result.tokens && result.user) {
                    // Сброс состояния только ПОСЛЕ успешного входа
                    dispatch({ type: 'RESET_APP_STATE' });
                    
                    dispatch(setTokens(result.tokens));
                    dispatch(setUser(result.user));
                    dispatch(fetchProfile());
                    dispatch(loadUserProfile());
                }
            })
            .catch(err => {

                // Обработка ошибок
                if (typeof err === 'string') {
                    handleErrorDisplay(err);
                } else {
                    setFormError('Произошла ошибка при входе');
                }
            });
    };

    // Форматирование телефона: +7 (XXX) XXX-XX-XX
    const formatPhoneNumber = (text) => {
        let digits = text.replace(/\D/g, '');

        if (digits.startsWith('8')) {
            digits = '7' + digits.slice(1);
        }

        if (digits.length > 0 && !digits.startsWith('7')) {
            digits = '7' + digits;
        }

        digits = digits.slice(0, 11);

        let formatted = '';
        if (digits.length > 0) {
            formatted = '+7';
        }
        if (digits.length > 1) {
            formatted += ' (' + digits.slice(1, 4);
        }
        if (digits.length >= 4) {
            formatted += ')';
        }
        if (digits.length > 4) {
            formatted += ' ' + digits.slice(4, 7);
        }
        if (digits.length > 7) {
            formatted += '-' + digits.slice(7, 9);
        }
        if (digits.length > 9) {
            formatted += '-' + digits.slice(9, 11);
        }

        return formatted;
    };

    const handleEmailChange = (text) => {
        let nextValue = text;
        const looksLikeEmail = /[a-zа-я]/i.test(text) || text.includes('@');

        if (text && !looksLikeEmail) {
            nextValue = formatPhoneNumber(text);
        }

        setLocalEmail(nextValue);
        setEmailError('');
        setFormError('');
    };

    const handlePasswordChange = (text) => {
        passwordRef.current = text;
        setLocalPassword(text);
        setPasswordError('');
        setFormError('');
    };

    const handleEmailBlur = () => {
        dispatch(setEmail(localEmail));
    };

    const handlePasswordBlur = () => {
        dispatch(setPassword(localPassword));
    };

    const togglePasswordVisibility = () => {
        setIsPasswordVisible((prev) => !prev);
    };

    return (
        <Animated.View style={[
            styles.formContainer,
            {marginTop: formMarginTop}
        ]}>
            <Text style={styles.leadText}>
                Подтвердите номер — если аккаунта ещё нет, он создастся сам
            </Text>

            <TouchableOpacity
                style={[styles.button, isLoading && styles.buttonDisabled]}
                onPress={() => navigation.navigate('MobileIdAuth')}
                disabled={isLoading}
                activeOpacity={0.7}
            >
                <View style={styles.primaryButtonInner}>
                    <Ionicons
                        name="phone-portrait-outline"
                        size={normalize(22)}
                        color="#fff"
                        style={styles.mobileIdIcon}
                    />
                    <Text style={styles.buttonText}>Войти по номеру</Text>
                </View>
            </TouchableOpacity>

            <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>или пароль</Text>
                <View style={styles.dividerLine} />
            </View>

            <View style={styles.inputsContainer}>
                <View style={styles.emailInputContainer}>
                    <Text style={styles.inputLabel}>Email или номер телефона</Text>
                    <CustomTextInput
                        style={styles.input}
                        value={localEmail}
                        onChangeText={handleEmailChange}
                        onBlur={handleEmailBlur}
                        keyboardType="default"
                        autoCapitalize="none"
                        placeholder="email@example.com или +7 (___)___-__-__"
                        placeholderTextColor={placeholderColor}
                        editable={!isLoading}
                    />
                    <View style={[
                        styles.inputUnderline,
                        emailError ? styles.errorUnderline : null
                    ]}/>
                    {emailError ? (
                        <Text style={styles.errorText}>{emailError}</Text>
                    ) : null}
                </View>

                <View style={styles.passwordInputContainer}>
                    <Text style={styles.inputLabel}>Ваш пароль</Text>
                    <View style={styles.passwordFieldContainer}>
                        <TextInput
                            key={isPasswordVisible ? 'password-visible' : 'password-hidden'}
                            style={[styles.input, styles.passwordInput]}
                            defaultValue={passwordRef.current}
                            onChangeText={handlePasswordChange}
                            onBlur={handlePasswordBlur}
                            secureTextEntry={!isPasswordVisible}
                            autoCapitalize="none"
                            autoCorrect={false}
                            spellCheck={false}
                            keyboardType="default"
                            textContentType="password"
                            autoComplete="password"
                            placeholder="********"
                            placeholderTextColor={placeholderColor}
                            editable={!isLoading}
                        />
                        <TouchableOpacity
                            style={styles.passwordVisibilityButton}
                            onPress={togglePasswordVisibility}
                            disabled={isLoading}
                            accessibilityRole="button"
                            accessibilityLabel={isPasswordVisible ? 'Скрыть пароль' : 'Показать пароль'}
                        >
                            <Ionicons
                                name={isPasswordVisible ? 'eye-off-outline' : 'eye-outline'}
                                size={normalize(24)}
                                color={passwordIconColor}
                            />
                        </TouchableOpacity>
                    </View>
                    <View style={[
                        styles.inputUnderline,
                        passwordError ? styles.errorUnderline : null
                    ]}/>
                    {passwordError ? (
                        <Text style={styles.errorText}>{passwordError}</Text>
                    ) : null}
                </View>
            </View>

            {formError ? (
                <Text style={styles.globalErrorText}>{formError}</Text>
            ) : null}

            <TouchableOpacity
                style={styles.forgotPasswordContainer}
                onPress={onForgotPassword}
            >
                <Text style={styles.forgotPasswordText}>Забыли пароль?</Text>
            </TouchableOpacity>

            <TouchableOpacity
                style={[
                    styles.passwordButton,
                    isLoading && styles.passwordButtonDisabled
                ]}
                onPress={handleLogin}
                disabled={isLoading}
            >
                {isLoading ? (
                    <ActivityIndicator color={isDark ? colors.primary : '#000cff'}/>
                ) : (
                    <Text style={styles.passwordButtonText}>Войти с паролем</Text>
                )}
            </TouchableOpacity>
        </Animated.View>
    );
};

const { width, height } = Dimensions.get('window');
const scale = width / 430;



const createStyles = (colors, isDark) => StyleSheet.create({
    formContainer: {
        flex: 1,
        paddingHorizontal: normalize(20),
        backgroundColor: 'transparent',
        borderRadius: 0,
        paddingVertical: normalize(24),
        width: '100%',
        marginTop: 0,
    },
    leadText: {
        fontFamily: Platform.OS === 'ios' ? 'SFProText' : 'sans-serif',
        fontSize: normalizeFont(14),
        fontWeight: '500',
        color: isDark ? colors.textSecondary : '#555',
        textAlign: 'center',
        marginBottom: normalize(20),
        lineHeight: normalize(20),
        paddingHorizontal: normalize(12),
    },
    primaryButtonInner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    inputsContainer: {
        marginBottom: normalize(20),
    },
    emailInputContainer: {
        marginBottom: normalize(20),
        position: 'relative',
    },
    passwordInputContainer: {
        marginBottom: normalize(20),
        position: 'relative',
    },
    inputLabel: {
        fontFamily: Platform.OS === 'ios' ? 'SFProText' : 'sans-serif',
        fontSize: normalizeFont(15),
        fontWeight: '600',
        color: isDark ? colors.textSecondary : '#000',
        opacity: isDark ? 1 : 0.4,
        marginBottom: normalize(5),
        lineHeight: normalize(21),
    },
    input: {
        fontFamily: Platform.OS === 'ios' ? 'SFProText' : 'sans-serif',
        fontSize: normalizeFont(17),
        fontWeight: '600',
        color: isDark ? colors.textPrimary : '#000',
        paddingBottom: normalize(5),
        height: normalize(40),
        paddingHorizontal: 0,
        borderBottomWidth: 0,
    },
    passwordFieldContainer: {
        position: 'relative',
        justifyContent: 'center',
    },
    passwordInput: {
        paddingRight: normalize(44),
    },
    passwordVisibilityButton: {
        position: 'absolute',
        right: 0,
        top: 0,
        bottom: 0,
        justifyContent: 'center',
        alignItems: 'center',
        width: normalize(44),
        paddingLeft: normalize(12),
    },
    inputUnderline: {
        height: 1,
        backgroundColor: isDark ? colors.border : '#000',
        width: '100%',
    },
    errorUnderline: {
        backgroundColor: isDark ? colors.error : '#FF0000',
        height: 1.5,
    },
    errorText: {
        color: isDark ? colors.error : '#FF0000',
        fontSize: normalizeFont(12),
        marginTop: normalize(5),
        fontFamily: Platform.OS === 'ios' ? 'SFProText' : 'sans-serif',
    },
    globalErrorText: {
        color: isDark ? colors.error : '#FF0000',
        fontSize: normalizeFont(14),
        textAlign: 'center',
        marginBottom: normalize(15),
        fontFamily: Platform.OS === 'ios' ? 'SFProText' : 'sans-serif',
    },
    forgotPasswordContainer: {
        alignItems: 'center',
        marginBottom: normalize(20),
    },
    forgotPasswordText: {
        fontFamily: Platform.OS === 'ios' ? 'SFProText' : 'sans-serif',
        fontSize: normalizeFont(17),
        fontWeight: '600',
        color: isDark ? colors.primary : '#3339b0',
        lineHeight: normalize(22),
        paddingHorizontal: normalize(10),
    },
    button: {
        backgroundColor: isDark ? colors.primary : '#000cff',
        borderRadius: 30,
        width: Math.min(width * 0.8, normalize(320)),
        height: normalize(62),
        justifyContent: 'center',
        alignItems: 'center',
        alignSelf: 'center',
        paddingHorizontal: normalize(20),
    },
    buttonDisabled: {
        backgroundColor: isDark ? colors.border : '#d3d3d3',
    },
    buttonText: {
        fontFamily: Platform.OS === 'ios' ? 'SFProText' : 'sans-serif',
        fontSize: normalizeFont(16),
        fontWeight: '600',
        color: '#fff',
        lineHeight: normalize(22),
    },
    passwordButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'transparent',
        borderWidth: 1.5,
        borderColor: isDark ? colors.primary : '#000cff',
        borderRadius: 30,
        width: Math.min(width * 0.8, normalize(320)),
        height: normalize(56),
        alignSelf: 'center',
        paddingHorizontal: normalize(20),
    },
    passwordButtonDisabled: {
        borderColor: isDark ? colors.border : '#d3d3d3',
    },
    passwordButtonText: {
        fontFamily: Platform.OS === 'ios' ? 'SFProText' : 'sans-serif',
        fontSize: normalizeFont(15),
        fontWeight: '600',
        color: isDark ? colors.primary : '#000cff',
    },
    dividerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'center',
        width: Math.min(width * 0.8, normalize(320)),
        marginTop: normalize(28),
        marginBottom: normalize(8),
    },
    dividerLine: {
        flex: 1,
        height: 1,
        backgroundColor: isDark ? colors.border : '#E0E0E0',
    },
    dividerText: {
        fontFamily: Platform.OS === 'ios' ? 'SFProText' : 'sans-serif',
        fontSize: normalizeFont(13),
        color: isDark ? colors.textSecondary : '#999',
        marginHorizontal: normalize(12),
    },
    mobileIdIcon: {
        marginRight: normalize(8),
    },
    textDisabled: {
        opacity: 0.5
    }
});

