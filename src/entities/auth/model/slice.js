import { createSlice, createAsyncThunk } from '@reduxjs/toolkit';
import { authApi } from '@entities/auth/api/authApi';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {api, authService, getBaseUrl, createProtectedRequest, isNetworkError} from '@shared/api/api';
import { fetchNotificationSettings, getPushNotificationService } from '@entities/notification/@x/auth';

const STORAGE_KEYS = {
    TOKENS: 'tokens',
};

const mergeAuthUserFromToken = (prevUser, decoded, accessToken = null) => {
    const nextUser = {
        id: decoded.userId,
        role: decoded.role,
    };

    if (accessToken) {
        nextUser.token = accessToken;
    }

    // Тот же пользователь: не затираем admin.isSuperAdmin и остальные поля профиля.
    if (prevUser && Number(prevUser.id) === Number(decoded.userId)) {
        return {
            ...prevUser,
            ...nextUser,
        };
    }

    return nextUser;
};

const saveTokensToStorage = async (tokens) => {
    try {
        if (!tokens) {
            throw new Error('Токены не предоставлены');
        }

        if (!tokens.accessToken || typeof tokens.accessToken !== 'string') {
            throw new Error('Отсутствует или некорректный accessToken');
        }

        if (!tokens.refreshToken || typeof tokens.refreshToken !== 'string') {
            throw new Error('Отсутствует или некорректный refreshToken');
        }

        const tokensToSave = {
            accessToken: tokens.accessToken,
            refreshToken: tokens.refreshToken
        };

        const tokensString = JSON.stringify(tokensToSave);
        await AsyncStorage.setItem(STORAGE_KEYS.TOKENS, tokensString);

        if (api && api.defaults) {
            api.defaults.headers.common['Authorization'] = `Bearer ${tokens.accessToken}`;
        }

        return true;
    } catch (error) {
        throw error;
    }
};

export const removeTokensFromStorage = async () => {
    try {
        await AsyncStorage.removeItem(STORAGE_KEYS.TOKENS);
    } catch (error) {
        // Ошибка при удалении токенов игнорируется
    }
};

const initialState = {
    user: null,
    tokens: null,
    email: '',
    password: '',
    name: '',
    phone: '',
    address: '',
    gender: '',
    districtId: null,
    customDistrict: '',
    isLoading: false,
    error: null,
    isAuthenticated: false,
    requiresTwoFactor: false,
    tempToken: null,
    // Единый телефонный поток: выданный сервером challenge и итог подтверждения
    challengeToken: null,
    challengeResendAfter: 0,
    challengeExpiresAt: null,
    needsProfile: false,
    // Восстановление пароля
    resetToken: null,
    confirmResetToken: null,
};

const handleError = (error) => {
    if (error.code === 'ECONNABORTED') {
        return 'Превышено время ожидания. Проверьте подключение к сети.';
    }
    if (error.message === 'Refresh token отсутствует') {
        return null;
    }
    if (!error.response) {
        return 'Ошибка сети. Проверьте подключение.';
    }

    return error.response?.data?.message || 'Произошла ошибка';
};

// ========================================
// ЕДИНЫЙ ПОТОК ВХОДА И РЕГИСТРАЦИИ ПО НОМЕРУ
// ========================================

// Шаг 1: запрос кода. Приложение сознательно не знает, зарегистрирован номер
// или нет: сервер отвечает одинаково в обоих случаях, иначе по ответу можно
// было бы перебором проверять наличие аккаунтов.
export const startPhoneAuth = createAsyncThunk(
    'auth/startPhoneAuth',
    async ({ phone, prefer }, { rejectWithValue }) => {
        try {
            const response = await authApi.phoneAuthStart({
                phone,
                ...(prefer && { prefer }),
            });

            if (response?.data?.method === 'mobileid') {
                return response.data;
            }

            if (response?.status !== 'success' || !response.data?.challengeToken) {
                return rejectWithValue(response?.message || 'Не удалось отправить код подтверждения');
            }

            return response.data;
        } catch (error) {
            return rejectWithValue(
                error.response?.data?.message || error.message || handleError(error)
            );
        }
    }
);

// Шаг 2: подтверждение кода. Вход это или регистрация — выясняется здесь.
export const verifyPhoneAuth = createAsyncThunk(
    'auth/verifyPhoneAuth',
    async ({ challengeToken, verificationCode }, { rejectWithValue }) => {
        try {
            const response = await authApi.phoneAuthVerify({ challengeToken, verificationCode });

            if (response?.requiresTwoFactor) {
                return {
                    requiresTwoFactor: true,
                    tempToken: response.tempToken,
                };
            }

            const { accessToken, refreshToken, user, isNewUser, needsProfile } = response?.data || {};

            if (!accessToken || !refreshToken) {
                return rejectWithValue(response?.message || 'Токены авторизации не получены от сервера');
            }

            const tokens = { accessToken, refreshToken };

            try {
                await saveTokensToStorage(tokens);
            } catch (storageError) {
                // Ошибка сохранения токенов игнорируется: сессия уже в памяти
            }

            return {
                requiresTwoFactor: false,
                tokens,
                user,
                isNewUser: !!isNewUser,
                needsProfile: !!needsProfile,
            };
        } catch (error) {
            return rejectWithValue(
                error.response?.data?.message || error.message || handleError(error)
            );
        }
    }
);

export const initiateRegister = createAsyncThunk(
    'auth/initiateRegister',
    async (data, { rejectWithValue }) => {
        try {
            const { email, password, name, phone, address, gender, districtId, customDistrict } = data;
            const payload = {
                email,
                password,
                name,
                phone,
                address,
                gender: gender || 'PREFER_NOT_TO_SAY', // Устанавливаем значение по умолчанию, если gender пустой
                ...(districtId && { districtId: parseInt(districtId) }),
                ...(customDistrict && { customDistrict })
            };
            const response = await authApi.initiateRegister(payload);

            if (!response || !response.status) {
                return rejectWithValue('Неожиданный формат ответа');
            }

            if (response.status === 'error') {
                // Передаём полную структуру ошибки
                return rejectWithValue({
                    message: response.message || 'Ошибка при инициализации регистрации',
                    errors: response.errors || [],
                    code: response.code || 400
                });
            }

            return response;
        } catch (error) {
            // Передаём полную структуру ошибки для обработки на клиенте
            const errorData = {
                message: error?.message || handleError(error),
                errors: error?.errors || error?.response?.data?.errors || [],
                code: error?.code || error?.response?.status
            };
            return rejectWithValue(errorData);
        }
    }
);

export const completeRegister = createAsyncThunk(
    'auth/completeRegister',
    async (data, { rejectWithValue }) => {
        try {
            const response = await authApi.completeRegister(data);

            if (!response || typeof response !== 'object') {
                return rejectWithValue('Сервер вернул некорректный ответ');
            }

            if (response.status !== 'success') {
                return rejectWithValue(response.message || 'Произошла ошибка при регистрации');
            }

            const responseData = response.data;
            if (!responseData) {
                return rejectWithValue('Сервер вернул некорректный ответ');
            }

            const { accessToken, refreshToken, user } = responseData;

            if (!accessToken || !refreshToken) {
                return rejectWithValue('Токены авторизации не получены от сервера');
            }

            const tokens = { accessToken, refreshToken };

            try {
                await saveTokensToStorage(tokens);
            } catch (storageError) {
                // Ошибка сохранения токенов игнорируется
            }

            return {
                user,
                tokens
            };
        } catch (error) {
            if (error.response?.data) {
                const serverError = error.response.data;
                return rejectWithValue(serverError.message || 'Произошла ошибка при подтверждении кода');
            }

            return rejectWithValue(error.message || 'Произошла неизвестная ошибка при регистрации');
        }
    }
);

// ========================================
// РЕГИСТРАЦИЯ ПО ТЕЛЕФОНУ
// ========================================

export const initiatePhoneRegister = createAsyncThunk(
    'auth/initiatePhoneRegister',
    async (data, { rejectWithValue }) => {
        try {
            const { phone, name, email, address, gender, districtId, customDistrict, password } = data;
            const payload = {
                phone,
                name,
                ...(email && { email }),
                ...(password && { password }),
                ...(address && { address }),
                gender: gender || 'PREFER_NOT_TO_SAY',
                ...(districtId && { districtId: parseInt(districtId) }),
                ...(customDistrict && { customDistrict })
            };
            
            console.log('📤 Отправка данных телефонной регистрации:', {
                ...payload,
                password: password ? '***' : undefined
            });
            
            const response = await authApi.initiatePhoneRegister(payload);

            if (!response || !response.status) {
                return rejectWithValue('Неожиданный формат ответа');
            }

            if (response.status === 'error') {
                return rejectWithValue({
                    message: response.message || 'Ошибка при инициализации регистрации по телефону',
                    errors: response.errors || [],
                    code: response.code || 400
                });
            }

            return response.data;
        } catch (error) {
            const errorData = {
                message: error?.message || handleError(error),
                errors: error?.errors || error?.response?.data?.errors || [],
                code: error?.code || error?.response?.status
            };
            return rejectWithValue(errorData);
        }
    }
);

export const completePhoneRegister = createAsyncThunk(
    'auth/completePhoneRegister',
    async (data, { rejectWithValue }) => {
        try {
            const response = await authApi.completePhoneRegister(data);

            if (!response || typeof response !== 'object') {
                return rejectWithValue('Сервер вернул некорректный ответ');
            }

            if (response.status !== 'success') {
                return rejectWithValue(response.message || 'Произошла ошибка при регистрации');
            }

            const responseData = response.data;
            if (!responseData) {
                return rejectWithValue('Сервер вернул некорректный ответ');
            }

            const { accessToken, refreshToken, user } = responseData;

            if (!accessToken || !refreshToken) {
                return rejectWithValue('Токены авторизации не получены от сервера');
            }

            const tokens = { accessToken, refreshToken };

            try {
                await saveTokensToStorage(tokens);
            } catch (storageError) {
                // Ошибка сохранения токенов игнорируется
            }

            return {
                user,
                tokens
            };
        } catch (error) {
            if (error.response?.data) {
                const serverError = error.response.data;
                return rejectWithValue(serverError.message || 'Произошла ошибка при подтверждении кода');
            }

            return rejectWithValue(error.message || 'Произошла неизвестная ошибка при регистрации');
        }
    }
);

// ========================================
// МОБИЛЬНАЯ АВТОРИЗАЦИЯ (MobileID / SMS Aero)
// ========================================

// Server-to-server проверка результата верификации MobileID.
// Возвращает один из исходов через поле `status`:
//   'success'                → пользователь вошёл (токены сохранены)
//   'pending'                → требуется 2FA (tempToken)
//   'registration_required'  → номер подтверждён, нужна регистрация
export const mobileIdVerify = createAsyncThunk(
    'auth/mobileIdVerify',
    async ({ sessionId, verifyToken }, { rejectWithValue }) => {
        try {
            const response = await authApi.mobileIdVerify({ sessionId, verifyToken });

            if (!response || typeof response !== 'object') {
                return rejectWithValue('Сервер вернул некорректный ответ');
            }

            if (response.status === 'success') {
                const { accessToken, refreshToken, user, isNewUser, needsProfile } = response.data || {};
                if (!accessToken || !refreshToken) {
                    return rejectWithValue('Токены авторизации не получены от сервера');
                }
                const tokens = { accessToken, refreshToken };
                try {
                    await saveTokensToStorage(tokens);
                } catch (storageError) {
                    // Ошибка сохранения токенов игнорируется
                }
                return {
                    status: 'success',
                    user,
                    tokens,
                    isNewUser: !!isNewUser,
                    needsProfile: !!needsProfile,
                };
            }

            if (response.status === 'pending' && response.requiresTwoFactor) {
                return {
                    status: 'pending',
                    requiresTwoFactor: true,
                    tempToken: response.tempToken,
                    message: response.message,
                };
            }

            if (response.status === 'registration_required') {
                return {
                    status: 'registration_required',
                    registrationToken: response.data?.registrationToken,
                    phone: response.data?.phone,
                    message: response.message,
                };
            }

            return rejectWithValue(response.message || 'Верификация не подтверждена');
        } catch (error) {
            if (error.response?.data) {
                return rejectWithValue(error.response.data.message || 'Верификация не подтверждена');
            }
            return rejectWithValue(error.message || 'Произошла ошибка при проверке номера');
        }
    }
);

// Завершение регистрации после верификации через MobileID (без SMS-кода)
export const mobileIdCompleteRegister = createAsyncThunk(
    'auth/mobileIdCompleteRegister',
    async (data, { rejectWithValue }) => {
        try {
            const response = await authApi.mobileIdCompleteRegister(data);

            if (!response || typeof response !== 'object') {
                return rejectWithValue('Сервер вернул некорректный ответ');
            }

            if (response.status !== 'success') {
                return rejectWithValue(response.message || 'Произошла ошибка при регистрации');
            }

            const { accessToken, refreshToken, user } = response.data || {};
            if (!accessToken || !refreshToken) {
                return rejectWithValue('Токены авторизации не получены от сервера');
            }

            const tokens = { accessToken, refreshToken };
            try {
                await saveTokensToStorage(tokens);
            } catch (storageError) {
                // Ошибка сохранения токенов игнорируется
            }

            return { user, tokens };
        } catch (error) {
            if (error.response?.data) {
                return rejectWithValue(error.response.data.message || 'Произошла ошибка при завершении регистрации');
            }
            return rejectWithValue(error.message || 'Произошла неизвестная ошибка при регистрации');
        }
    }
);

export const verify2FALogin = createAsyncThunk(
    'auth/verify2FALogin',
    async ({ tempToken, twoFactorCode }, { rejectWithValue }) => {
        try {
            const response = await authApi.verify2FALogin({
                tempToken,
                twoFactorCode: twoFactorCode.toString(),
            });

            if (response.status === 'error') {
                throw new Error(response.message);
            }

            if (!response || !response.status || response.status !== 'success') {
                return rejectWithValue('Неожиданный формат ответа');
            }

            const data = response.data;

            if (!data || !data.accessToken || !data.refreshToken) {
                return rejectWithValue('Токены не получены');
            }

            const { accessToken, refreshToken, user } = data;
            await authService.saveTokens({ accessToken, refreshToken });

            return {
                user,
                tokens: { accessToken, refreshToken },
            };
        } catch (error) {
            if (error.response?.data?.message) {
                return rejectWithValue(error.response.data.message);
            }
            if (error.message) {
                return rejectWithValue(error.message);
            }
            return rejectWithValue('Произошла ошибка при проверке кода');
        }
    }
);

export const login = createAsyncThunk(
    'auth/login',
    async (credentials, { rejectWithValue }) => {
        try {
            const response = await authApi.login(credentials);

            if (response && response.status === 'success' && response.data) {
                const { accessToken, refreshToken, user } = response.data;

                if (!accessToken || !refreshToken) {
                    return rejectWithValue('Токены не найдены в ответе сервера');
                }

                await authService.saveTokens({ accessToken, refreshToken });

                return {
                    requiresTwoFactor: false,
                    tokens: { accessToken, refreshToken },
                    user,
                };
            }

            if (response && response.status === 'pending' && response.requiresTwoFactor) {
                return {
                    requiresTwoFactor: true,
                    tempToken: response.tempToken,
                    message: response.message,
                };
            }

            if (response && response.data && typeof response.data === 'object') {
                const nestedData = response.data.data || response.data;

                if (nestedData.accessToken && nestedData.refreshToken) {
                    const accessToken = nestedData.accessToken;
                    const refreshToken = nestedData.refreshToken;
                    const user = nestedData.user || { id: 'unknown' };

                    await authService.saveTokens({ accessToken, refreshToken });

                    return {
                        requiresTwoFactor: false,
                        tokens: { accessToken, refreshToken },
                        user,
                    };
                }
            }

            return rejectWithValue('Неожиданный формат ответа от сервера');
        } catch (error) {

            if (error.response?.data) {
                return rejectWithValue(error.response.data.message || 'Произошла ошибка при входе');
            }

            return rejectWithValue(error.message || 'Произошла ошибка при входе');
        }
    }
);

export const logout = createAsyncThunk(
    'auth/logout',
    async (_, { rejectWithValue, getState, dispatch }) => {
        const refreshToken = getState()?.auth?.tokens?.refreshToken;

        try {
            // Деактивируем OneSignal токен перед выходом
            try {
                const PushNotificationService = getPushNotificationService();
                await PushNotificationService.clearUserContext();
            } catch (pushError) {
                // Ошибка деактивации push-токена игнорируется
            }

            // Очищаем кэш чатов
            try {
                await AsyncStorage.removeItem('chat.rooms');
            } catch (cacheError) {
                // Ошибка очистки кэша игнорируется
            }

            if (refreshToken) {
                try {
                    await authApi.logout(refreshToken);
                } catch (error) {
                    // Ошибка серверного выхода игнорируется, продолжаем локальный выход
                }
            }

            await removeTokensFromStorage();
            dispatch({ type: 'RESET_APP_STATE' });

            return null;
        } catch (error) {
            await removeTokensFromStorage();
            dispatch({ type: 'RESET_APP_STATE' });
            return rejectWithValue(handleError(error));
        }
    }
);



export const refreshToken = createAsyncThunk(
    'auth/refreshToken',
    async (_, { rejectWithValue, getState, dispatch }) => {
        try {
            const { auth } = getState();
            const tokens = auth.tokens;

            // Если в Redux нет токена, пробуем AsyncStorage
            let refreshTokenValue = tokens?.refreshToken;
            if (!refreshTokenValue) {
                const storedTokens = await authService.getStoredTokens();
                refreshTokenValue = storedTokens?.refreshToken;
            }

            if (!refreshTokenValue) {
                await removeTokensFromStorage();
                dispatch({ type: 'auth/resetState' });
                throw new Error('Необходима повторная авторизация');
            }

            const decoded = authService.decodeToken(refreshTokenValue);
            const currentTime = Math.floor(Date.now() / 1000);

            if (!decoded || !decoded.exp || decoded.exp <= currentTime) {
                await removeTokensFromStorage();
                dispatch({ type: 'auth/resetState' });
                throw new Error('Ваша сессия истекла. Пожалуйста, войдите снова.');
            }

            // Используем authService.refreshAccessToken, который уже содержит
            // retry-логику и дедупликацию промисов
            const newTokens = await authService.refreshAccessToken();

            if (!newTokens?.accessToken || !newTokens?.refreshToken) {
                // refreshAccessToken() returns null on offline/transient errors without clearing storage.
                // If refresh JWT is still valid locally, treat as network — do not chain into hard failure.
                const stored = await authService.getStoredTokens();
                if (stored?.refreshToken && authService.isTokenValid(stored.refreshToken)) {
                    return rejectWithValue('Нет подключения к интернету. Попробуйте позже.');
                }
                throw new Error('Не удалось обновить токены');
            }

            await saveTokensToStorage(newTokens);
            return newTokens;
        } catch (error) {
            // При сетевой ошибке НЕ сбрасываем авторизацию —
            // токены на сервере могут быть валидны, просто нет связи
            if (isNetworkError(error)) {
                return rejectWithValue('Нет подключения к интернету. Попробуйте позже.');
            }

            // 401 от сервера — токен точно невалиден
            if (error.response?.status === 401) {
                await removeTokensFromStorage();
                dispatch({ type: 'auth/resetState' });
            }

            return rejectWithValue(
                error.message || 'Произошла ошибка при обновлении сессии'
            );
        }
    }
);
export const loadUserProfile = createAsyncThunk(
    'auth/loadUserProfile',
    async (_, { rejectWithValue, dispatch, getState }) => {
        try {
            const state = getState();
            const currentUser = state.auth?.user;

            if (!currentUser?.id) {
                throw new Error('Пользователь не авторизован');
            }

            // Загружаем полный профиль через API
            const response = await createProtectedRequest('get', '/api/profile');

            if (!response || !response.data) {
                throw new Error('Не удалось получить данные профиля');
            }

            const profileData = response.data;

            // Обновляем пользователя полными данными
            dispatch(updateUserWithProfile(profileData));

            return profileData;

        } catch (error) {
            return rejectWithValue(error.message || 'Ошибка загрузки профиля');
        }
    }
);

// ========================================
// ВОССТАНОВЛЕНИЕ ПАРОЛЯ
// ========================================

export const initiatePasswordReset = createAsyncThunk(
    'auth/initiatePasswordReset',
    async (identifier, { rejectWithValue }) => {
        try {
            // identifier может быть email или телефоном
            const response = await authApi.initiatePasswordReset({ identifier });

            if (!response || !response.status) {
                return rejectWithValue('Неожиданный формат ответа');
            }

            if (response.status === 'error') {
                return rejectWithValue({
                    message: response.message || 'Ошибка при отправке кода восстановления',
                    errors: response.errors || [],
                    code: response.code || 400
                });
            }

            return {
                resetToken: response.resetToken,
                message: response.message
            };
        } catch (error) {
            const errorData = {
                message: error?.message || handleError(error),
                errors: error?.errors || error?.response?.data?.errors || [],
                code: error?.code || error?.response?.status
            };
            return rejectWithValue(errorData);
        }
    }
);

export const verifyResetCode = createAsyncThunk(
    'auth/verifyResetCode',
    async (data, { rejectWithValue }) => {
        try {
            const response = await authApi.verifyResetCode(data);

            if (!response || typeof response !== 'object') {
                return rejectWithValue('Сервер вернул некорректный ответ');
            }

            if (response.status !== 'success') {
                return rejectWithValue(response.message || 'Неверный код подтверждения');
            }

            return {
                confirmResetToken: response.confirmResetToken,
                message: response.message
            };
        } catch (error) {
            if (error.response?.data) {
                const serverError = error.response.data;
                return rejectWithValue(serverError.message || 'Неверный код подтверждения');
            }

            return rejectWithValue(error.message || 'Произошла ошибка при проверке кода');
        }
    }
);

export const completePasswordReset = createAsyncThunk(
    'auth/completePasswordReset',
    async (data, { rejectWithValue }) => {
        try {
            const response = await authApi.completePasswordReset(data);

            if (!response || typeof response !== 'object') {
                return rejectWithValue('Сервер вернул некорректный ответ');
            }

            if (response.status !== 'success') {
                return rejectWithValue(response.message || 'Произошла ошибка при установке пароля');
            }

            return {
                message: response.message || 'Пароль успешно изменен'
            };
        } catch (error) {
            if (error.response?.data) {
                const serverError = error.response.data;
                return rejectWithValue(serverError.message || 'Произошла ошибка при установке пароля');
            }

            return rejectWithValue(error.message || 'Произошла ошибка при установке пароля');
        }
    }
);

const authSlice = createSlice({
    name: 'auth',
    initialState,
    reducers: {
        clearError: (state) => {
            state.error = null;
        },
        resetState: () => {
            return initialState;
        },
        clearProfile: (state) => {
            Object.assign(state, initialState);
        },
        setTokens: (state, action) => {
            console.log('🔑 [REDUX] setTokens called', {
                hasAccessToken: !!action.payload?.accessToken,
                hasRefreshToken: !!action.payload?.refreshToken,
                previouslyAuthenticated: state.isAuthenticated
            });
            
            state.tokens = action.payload;
            state.isAuthenticated = true;
            try {
                const decoded = authService.decodeToken(action.payload.accessToken);
                if (decoded) {
                    state.user = mergeAuthUserFromToken(state.user, decoded, action.payload.accessToken);
                    console.log('✅ [REDUX] User authenticated', {
                        userId: decoded.userId,
                        role: decoded.role
                    });
                }
            } catch (error) {
                console.error('❌ [REDUX] Failed to decode token:', error);
            }
        },
        setUser: (state, action) => {
            // Сохраняем токен при обновлении пользователя
            const currentToken = state.user?.token;
            state.user = {
                ...action.payload,
                token: currentToken || action.payload?.token
            };
        },
        setEmail: (state, action) => {
            state.email = action.payload;
        },
        setPassword: (state, action) => {
            state.password = action.payload;
        },
        setName: (state, action) => {
            state.name = action.payload;
        },
        setPhone: (state, action) => {
            state.phone = action.payload;
        },
        setAddress: (state, action) => {
            state.address = action.payload;
        },
        setGender: (state, action) => {
            state.gender = action.payload;
        },
        setDistrictId: (state, action) => {
            state.districtId = action.payload;
            // Если выбран район из списка, очищаем кастомный район
            if (action.payload) {
                state.customDistrict = '';
            }
        },
        setCustomDistrict: (state, action) => {
            state.customDistrict = action.payload;
            // Если введён кастомный район, очищаем выбранный из списка
            if (action.payload) {
                state.districtId = null;
            }
        },
        setTwoFactorRequired: (state, action) => {
            state.requiresTwoFactor = true;
            state.tempToken = action.payload;
        },
        clearTwoFactorRequired: (state) => {
            state.requiresTwoFactor = false;
            state.tempToken = null;
        },
        clearAuthForm: (state) => {
            state.email = '';
            state.password = '';
            state.name = '';
            state.phone = '';
            state.address = '';
            state.gender = '';
            state.districtId = null;
            state.customDistrict = '';
            state.tempToken = null;
            state.error = null;
        },
        updateUserWithProfile: (state, action) => {
            const profileData = action.payload;

            if (profileData && state.user) {
                state.user = {
                    id: profileData.id,
                    email: profileData.email,
                    role: profileData.role,
                    avatar: profileData.avatar,
                    gender: profileData.gender,
                    phone: profileData.phone,
                    phoneVerifiedAt: profileData.phoneVerifiedAt,
                    passwordSet: profileData.passwordSet,
                    twoFactorEnabled: profileData.twoFactorEnabled,
                    twoFactorSecret: profileData.twoFactorSecret,
                    createdAt: profileData.createdAt,
                    updatedAt: profileData.updatedAt,
                    profileCompletedAt: profileData.profileCompletedAt,
                    client: profileData.client ? {
                        id: profileData.client.id,
                        name: profileData.client.name,
                        phone: profileData.client.phone,
                        address: profileData.client.address,
                        districtId: profileData.client.districtId,
                        district: profileData.client.district,
                        orders: profileData.client.orders || []
                    } : null,
                    admin: profileData.admin || null,
                    employee: profileData.employee || null,
                    supplier: profileData.supplier || null,
                    driver: profileData.driver || null
                };

                // Онбординг должен доживать до конца, даже если человек закрыл
                // приложение посреди него: признак берём из профиля, а не из
                // одного лишь ответа на подтверждение кода.
                state.needsProfile = !profileData.profileCompletedAt;
            }
        },
        // Профиль дозаполнен — онбординг больше показывать не нужно.
        markProfileCompleted: (state) => {
            state.needsProfile = false;

            if (state.user) {
                state.user.profileCompletedAt = new Date().toISOString();
            }
        },
        updateUserClient: (state, action) => {
            const clientData = action.payload;

            if (state.user && clientData) {
                state.user.client = {
                    id: clientData.id,
                    name: clientData.name,
                    phone: clientData.phone,
                    address: clientData.address,
                    districtId: clientData.districtId,
                    district: clientData.district,
                    orders: clientData.orders || []
                };
            }
        },
        clearPasswordReset: (state) => {
            state.resetToken = null;
            state.confirmResetToken = null;
            state.error = null;
        },
    },
    extraReducers: (builder) => {
        const setPending = (state) => {
            state.isLoading = true;
            state.error = null;
        };

        const setRejected = (state, action) => {
            state.isLoading = false;

            const errorMessage =
                typeof action.payload === 'string' ? action.payload :
                    action.payload?.message ||
                    action.payload?.data?.message ||
                    action.payload?.error ||
                    'Произошла ошибка';

            state.error = errorMessage;
            // НЕ сбрасываем isAuthenticated здесь!
            // Сброс должен происходить только через явный resetState
            // или при конкретных ошибках (401 от сервера), а не при любой ошибке.
        };

        // Специальный rejected-хендлер для thunks, где сброс auth корректен
        // (login.rejected и т.п. — пользователь ещё не авторизован)
        const setRejectedWithAuthReset = (state, action) => {
            setRejected(state, action);
            state.isAuthenticated = false;
        };

        const setTokens = (state, action) => {
            state.tokens = action.payload;
            state.isAuthenticated = true;
            try {
                const decoded = JSON.parse(atob(action.payload.accessToken.split('.')[1]));
                state.user = {
                    id: decoded.userId,
                    role: decoded.role,
                };
            } catch (error) {
                // Ошибка декодирования токена игнорируется
            }
            authService.saveTokens(action.payload);
        };

        builder
            // Единый телефонный поток
            .addCase(startPhoneAuth.pending, setPending)
            .addCase(startPhoneAuth.fulfilled, (state, action) => {
                state.isLoading = false;
                state.error = null;
                state.challengeToken = action.payload.challengeToken;
                state.challengeResendAfter = action.payload.resendAfter ?? 0;
                state.challengeExpiresAt = action.payload.expiresAt ?? null;
            })
            .addCase(startPhoneAuth.rejected, setRejected)
            .addCase(verifyPhoneAuth.pending, setPending)
            .addCase(verifyPhoneAuth.fulfilled, (state, action) => {
                state.isLoading = false;
                state.error = null;

                if (action.payload.requiresTwoFactor) {
                    state.requiresTwoFactor = true;
                    state.tempToken = action.payload.tempToken;
                    return;
                }

                state.tokens = action.payload.tokens;
                state.user = action.payload.user;
                state.isAuthenticated = true;
                state.needsProfile = action.payload.needsProfile;
                state.challengeToken = null;
                state.challengeResendAfter = 0;
                state.challengeExpiresAt = null;

                if (action.payload.tokens?.accessToken && api?.defaults) {
                    api.defaults.headers.common['Authorization'] = `Bearer ${action.payload.tokens.accessToken}`;
                }
            })
            .addCase(verifyPhoneAuth.rejected, setRejected)
            .addCase(login.pending, setPending)
            .addCase(login.fulfilled, (state, action) => {
                console.log('✅ [REDUX] login fulfilled', {
                    requiresTwoFactor: action.payload.requiresTwoFactor,
                    hasUser: !!action.payload.user,
                    hasTokens: !!action.payload.tokens
                });
                
                state.isLoading = false;
                state.error = null;
                if (action.payload.requiresTwoFactor) {
                    state.requiresTwoFactor = true;
                    state.tempToken = action.payload.tempToken;
                } else {
                    state.tokens = action.payload.tokens;
                    state.user = action.payload.user;
                    state.isAuthenticated = true;

                    // Устанавливаем токены в API заголовки
                    if (action.payload.tokens?.accessToken) {
                        try {
                            if (api && api.defaults) {
                                api.defaults.headers.common['Authorization'] = `Bearer ${action.payload.tokens.accessToken}`;
                            }
                        } catch (error) {
                            // Ошибка установки заголовка игнорируется
                        }
                    }
                    
                    // Загружаем полный профиль пользователя для получения admin.isSuperAdmin
                    // Это делается асинхронно, чтобы не блокировать логин
                    if (action.payload.user?.role === 'ADMIN') {
                        setTimeout(() => {
                            // loadUserProfile будет вызван через dispatch в компоненте или здесь
                        }, 100);
                    }
                }
            })
            .addCase(login.rejected, setRejectedWithAuthReset)
            .addCase(verify2FALogin.pending, setPending)
            .addCase(verify2FALogin.fulfilled, (state, action) => {
                state.isLoading = false;
                state.error = null;
                state.user = action.payload.user;
                state.tokens = action.payload.tokens;
                state.isAuthenticated = true;
                state.requiresTwoFactor = false;
                state.tempToken = null;
                
                // Загружаем полный профиль пользователя для получения admin.isSuperAdmin
                // Это делается асинхронно, чтобы не блокировать логин
                if (action.payload.user?.role === 'ADMIN') {
                    setTimeout(() => {
                        // loadUserProfile будет вызван через dispatch в компоненте или здесь
                    }, 100);
                }
            })
            .addCase(verify2FALogin.rejected, setRejectedWithAuthReset)
            .addCase(initiateRegister.pending, setPending)
            .addCase(initiateRegister.fulfilled, (state, action) => {
                state.isLoading = false;
                state.error = null;
                state.tempToken = action.payload?.registrationToken || null;
            })
            .addCase(initiateRegister.rejected, setRejected)
            .addCase(completeRegister.pending, (state) => {
                state.isLoading = true;
                state.error = null;
            })
            .addCase(completeRegister.fulfilled, (state, action) => {
                console.log('✅ [REDUX] completeRegister fulfilled', {
                    hasUser: !!action.payload?.user,
                    hasTokens: !!action.payload?.tokens
                });
                
                state.isLoading = false;
                state.error = null;

                if (action.payload && action.payload.user && action.payload.tokens) {
                    state.user = action.payload.user;
                    state.tokens = action.payload.tokens;
                    state.isAuthenticated = true;
                    state.tempToken = null;
                } else {
                    console.error('❌ [REDUX] completeRegister: insufficient data');
                    state.error = 'Ошибка авторизации: недостаточно данных';
                    state.isAuthenticated = false;
                }
            })
            .addCase(completeRegister.rejected, (state, action) => {
                state.isLoading = false;
                state.error = action.payload || 'Произошла ошибка при завершении регистрации';
                state.isAuthenticated = false;
            })
            // Телефонная регистрация
            .addCase(initiatePhoneRegister.pending, setPending)
            .addCase(initiatePhoneRegister.fulfilled, (state, action) => {
                state.isLoading = false;
                state.error = null;
                state.tempToken = action.payload?.registrationToken || null;
            })
            .addCase(initiatePhoneRegister.rejected, setRejected)
            .addCase(completePhoneRegister.pending, (state) => {
                state.isLoading = true;
                state.error = null;
            })
            .addCase(completePhoneRegister.fulfilled, (state, action) => {
                console.log('✅ [REDUX] completePhoneRegister fulfilled', {
                    hasUser: !!action.payload?.user,
                    hasTokens: !!action.payload?.tokens
                });
                
                state.isLoading = false;
                state.error = null;

                if (action.payload && action.payload.user && action.payload.tokens) {
                    state.user = action.payload.user;
                    state.tokens = action.payload.tokens;
                    state.isAuthenticated = true;
                    state.tempToken = null;
                } else {
                    console.error('❌ [REDUX] completePhoneRegister: insufficient data');
                    state.error = 'Ошибка авторизации: недостаточно данных';
                    state.isAuthenticated = false;
                }
            })
            .addCase(completePhoneRegister.rejected, (state, action) => {
                state.isLoading = false;
                state.error = action.payload || 'Произошла ошибка при завершении регистрации';
                state.isAuthenticated = false;
            })
            // Мобильная авторизация (MobileID)
            .addCase(mobileIdVerify.pending, setPending)
            .addCase(mobileIdVerify.fulfilled, (state, action) => {
                state.isLoading = false;
                state.error = null;

                if (action.payload.status === 'success') {
                    state.user = action.payload.user;
                    state.tokens = action.payload.tokens;
                    state.isAuthenticated = true;
                    state.requiresTwoFactor = false;
                    state.tempToken = null;
                    state.needsProfile = action.payload.needsProfile;

                    if (action.payload.tokens?.accessToken) {
                        try {
                            if (api && api.defaults) {
                                api.defaults.headers.common['Authorization'] = `Bearer ${action.payload.tokens.accessToken}`;
                            }
                        } catch (error) {
                            // Ошибка установки заголовка игнорируется
                        }
                    }
                } else if (action.payload.status === 'pending') {
                    state.requiresTwoFactor = true;
                    state.tempToken = action.payload.tempToken;
                }
                // 'registration_required' обрабатывается в компоненте (навигация на регистрацию)
            })
            .addCase(mobileIdVerify.rejected, setRejected)
            .addCase(mobileIdCompleteRegister.pending, (state) => {
                state.isLoading = true;
                state.error = null;
            })
            .addCase(mobileIdCompleteRegister.fulfilled, (state, action) => {
                state.isLoading = false;
                state.error = null;

                if (action.payload && action.payload.user && action.payload.tokens) {
                    state.user = action.payload.user;
                    state.tokens = action.payload.tokens;
                    state.isAuthenticated = true;
                    state.tempToken = null;
                } else {
                    state.error = 'Ошибка авторизации: недостаточно данных';
                    state.isAuthenticated = false;
                }
            })
            .addCase(mobileIdCompleteRegister.rejected, (state, action) => {
                state.isLoading = false;
                state.error = action.payload || 'Произошла ошибка при завершении регистрации';
                state.isAuthenticated = false;
            })
            .addCase(logout.fulfilled, (state) => {
                console.log('✅ [REDUX] logout fulfilled - resetting auth state');
                Object.assign(state, initialState);
            })
            .addCase(logout.rejected, (state, action) => {
                console.error('❌ [REDUX] logout rejected', { error: action.payload });
                state.isLoading = false;
                state.error = action.payload || 'Произошла ошибка при выходе';
                state.isAuthenticated = false;
            })

            .addCase('auth/setTokens', (state, action) => {
                state.tokens = action.payload;
                state.isAuthenticated = true;

                try {
                    const decoded = authService.decodeToken(action.payload.accessToken);
                    if (decoded) {
                        state.user = mergeAuthUserFromToken(state.user, decoded);
                    }
                } catch (error) {
                    // Ошибка декодирования токена игнорируется
                }
            })
            .addCase(refreshToken.pending, setPending)
            .addCase(refreshToken.fulfilled, (state, action) => {
                console.log('✅ [REDUX] refreshToken fulfilled', {
                    hasTokens: !!action.payload,
                    hasAccessToken: !!action.payload?.accessToken,
                    hasRefreshToken: !!action.payload?.refreshToken
                });
                state.isLoading = false;
                state.tokens = action.payload;
                state.isAuthenticated = true;
            })
            .addCase(refreshToken.rejected, (state, action) => {
                state.isLoading = false;
                state.error = typeof action.payload === 'string'
                    ? action.payload
                    : action.payload?.message || 'Ошибка обновления токена';
                // НЕ сбрасываем isAuthenticated — при сетевой ошибке
                // пользователь может быть ещё авторизован. Сброс auth
                // происходит внутри thunk через dispatch resetState только
                // при подтверждённом 401 от сервера.
            })
            .addCase(loadUserProfile.fulfilled, (state, action) => {
                // Профиль уже обновлен через updateUserWithProfile dispatch
            })
            .addCase(loadUserProfile.rejected, (state, action) => {
                state.error = action.payload;
            })
            // Password Reset
            .addCase(initiatePasswordReset.pending, setPending)
            .addCase(initiatePasswordReset.fulfilled, (state, action) => {
                state.isLoading = false;
                state.error = null;
                state.resetToken = action.payload?.resetToken || null;
            })
            .addCase(initiatePasswordReset.rejected, setRejected)
            .addCase(verifyResetCode.pending, setPending)
            .addCase(verifyResetCode.fulfilled, (state, action) => {
                state.isLoading = false;
                state.error = null;
                state.confirmResetToken = action.payload?.confirmResetToken || null;
            })
            .addCase(verifyResetCode.rejected, setRejected)
            .addCase(completePasswordReset.pending, setPending)
            .addCase(completePasswordReset.fulfilled, (state, action) => {
                state.isLoading = false;
                state.error = null;
                // Очищаем токены после успешной смены пароля
                state.resetToken = null;
                state.confirmResetToken = null;
            })
            .addCase(completePasswordReset.rejected, setRejected)
    },
});

export const {
    clearError,
    setTokens,
    setUser,
    setEmail,
    setPassword,
    setName,
    setPhone,
    setAddress,
    setGender,
    setDistrictId,
    setCustomDistrict,
    setTwoFactorRequired,
    clearTwoFactorRequired,
    clearAuthForm,
    resetState,
    clearProfile,
    updateUserWithProfile,
    updateUserClient,
    clearPasswordReset,
    markProfileCompleted,
} = authSlice.actions;

// Примечание: initiatePhoneRegister и completePhoneRegister 
// уже экспортированы как export const при их объявлении выше

export default authSlice.reducer;
