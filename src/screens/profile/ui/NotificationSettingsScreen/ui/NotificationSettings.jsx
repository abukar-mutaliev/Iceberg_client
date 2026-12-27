import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import {
    selectNotificationSettings,
    selectNotificationLoading,
    selectNotificationError,
    fetchNotificationSettings,
    updateNotificationSettings,
    resetNotificationSettings,
    updateSettingLocally,
    clearError
} from '@entities/notification/model/slice';
import { NotificationSettingItem } from './NotificationSettingItem';
import { normalize, normalizeFont } from '@shared/lib/normalize';
import { FontFamily, Border } from '@shared/styles/GlobalStyles';
import { useTheme } from '@shared/theme/ThemeProvider';
import { ThemedStatusBar } from '@shared/ui/ThemedStatusBar/ThemedStatusBar';
import ArrowBackIcon from '@shared/ui/Icon/Common/ArrowBackIcon';
import { useToast } from '@shared/ui/Toast';
import { useGlobalAlert } from '@shared/ui/CustomAlert';
import { ErrorState } from '@shared/ui/states/ErrorState';

export const NotificationSettings = () => {
    const navigation = useNavigation();
    const dispatch = useDispatch();
    const insets = useSafeAreaInsets();
    const tabBarHeight = normalize(80) + insets.bottom;
    const { showSuccess, showError } = useToast();
    const { showConfirm, showAlert } = useGlobalAlert();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

    const settings = useSelector(selectNotificationSettings);
    const isLoading = useSelector(selectNotificationLoading);
    const error = useSelector(selectNotificationError);

    const [localSettings, setLocalSettings] = useState({});
    const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
    const [isInitialized, setIsInitialized] = useState(false);

    // Загружаем настройки при монтировании компонента
    useEffect(() => {
        if (fetchNotificationSettings) {
            dispatch(fetchNotificationSettings());
        } else {
            console.warn('⚠️ fetchNotificationSettings is not available yet');
            // Повторяем попытку через 500ms
            const retryTimer = setTimeout(() => {
                if (fetchNotificationSettings) {
                    console.log('🔄 Retrying fetchNotificationSettings');
                    dispatch(fetchNotificationSettings());
                }
            }, 500);
            return () => clearTimeout(retryTimer);
        }
    }, [dispatch]);

    // Обновляем локальные настройки при первой загрузке данных
    useEffect(() => {
        if (Object.keys(settings).length > 0 && !isInitialized) {
            console.log('🔄 NotificationSettings: Initializing local settings from Redux', settings);
            setLocalSettings(settings);
            setHasUnsavedChanges(false);
            setIsInitialized(true);
        }
    }, [settings, isInitialized]);

    // Отслеживаем изменения localSettings
    useEffect(() => {
        console.log('📊 NotificationSettings: localSettings changed', {
            localSettings,
            localSettingsKeys: Object.keys(localSettings),
            localSettingsLength: Object.keys(localSettings).length
        });
    }, [localSettings]);

    // Этот useEffect больше не нужен, так как мы устанавливаем hasUnsavedChanges напрямую в handleSettingChange

    // Синхронизируем локальные настройки после загрузки или сброса
    useEffect(() => {
        if (!isLoading && !error && Object.keys(settings).length > 0 && Object.keys(localSettings).length === 0) {
            console.log('🔄 NotificationSettings: Initial sync after load', { settings });
            setLocalSettings(settings);
        }
    }, [settings, isLoading, error, localSettings]);

    // Обработка изменения настройки
    const handleSettingChange = useCallback((key, value) => {
        const newLocalSettings = {
            ...localSettings,
            [key]: value
        };

        setLocalSettings(newLocalSettings);
        dispatch(updateSettingLocally({ key, value }));
        setHasUnsavedChanges(true);
    }, [localSettings, dispatch]);

    // Сохранение настроек
    const handleSave = async () => {
        console.log('💾 NotificationSettings: handleSave called', {
            localSettings,
            settings,
            hasUnsavedChanges
        });

        try {
            if (updateNotificationSettings) {
                await dispatch(updateNotificationSettings(localSettings)).unwrap();
            } else {
                throw new Error('updateNotificationSettings function not available');
            }
            console.log('✅ NotificationSettings: Settings saved successfully');

            // Синхронизируем локальные настройки с глобальными после сохранения
            console.log('🔄 NotificationSettings: Syncing local settings after save');
            setHasUnsavedChanges(false);

            showSuccess('Настройки уведомлений сохранены');

        } catch (error) {
            console.error('❌ NotificationSettings: Save failed', error);
            showError('Не удалось сохранить настройки');
        }
    };

    // Сброс к дефолтным настройкам
    const handleReset = () => {
        showConfirm(
            'Сброс настроек',
            'Вы уверены, что хотите сбросить все настройки к значениям по умолчанию?',
            async () => {
                try {
                    if (resetNotificationSettings) {
                        await dispatch(resetNotificationSettings()).unwrap();
                    } else {
                        throw new Error('resetNotificationSettings function not available');
                    }
                    showSuccess('Настройки сброшены к значениям по умолчанию');
                } catch (error) {
                    showError('Не удалось сбросить настройки');
                }
            }
        );
    };

    const handleGoBack = () => {
        if (hasUnsavedChanges) {
            showAlert({
                type: 'warning',
                title: 'Несохраненные изменения',
                message: 'У вас есть несохраненные изменения. Сохранить перед выходом?',
                buttons: [
                    { 
                        text: 'Не сохранять', 
                        style: 'destructive', 
                        icon: 'close',
                        onPress: () => navigation.goBack() 
                    },
                    { 
                        text: 'Отмена', 
                        style: 'cancel',
                        icon: 'cancel'
                    },
                    { 
                        text: 'Сохранить', 
                        style: 'primary',
                        icon: 'save',
                        onPress: handleSave 
                    }
                ]
            });
        } else {
            navigation.goBack();
        }
    };

    // Очистка ошибки при размонтировании
    useEffect(() => {
        return () => {
            dispatch(clearError());
        };
    }, [dispatch]);

    const settingItems = [
        {
            key: 'chatMessages',
            title: 'Сообщения в чате',
            description: 'Получать уведомления о новых сообщениях в чате'
        },
        {
            key: 'orderUpdates',
            title: 'Обновления заказов',
            description: 'Уведомления о статусе заказов, назначении и изменениях'
        },
        {
            key: 'stopNotifications',
            title: 'Уведомления об остановках',
            description: 'Информация о добавленных и обновленных остановках'
        },
        {
            key: 'promotions',
            title: 'Промо-акции',
            description: 'Новости, скидки и специальные предложения'
        },
        {
            key: 'systemAlerts',
            title: 'Системные уведомления',
            description: 'Важные системные сообщения и предупреждения безопасности'
        }
    ];

    return (
        <View style={styles.container}>
            <ThemedStatusBar />
            {/* Заголовок */}
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.backButton}
                    onPress={handleGoBack}
                >
                    <ArrowBackIcon width={24} height={24} color={colors.primary} />
                </TouchableOpacity>
                <Text style={styles.title}>Центр уведомлений</Text>
            </View>

            {error && !isInitialized ? (
                <ErrorState
                    title="Не удалось загрузить настройки"
                    error={error}
                    onRetry={() => dispatch(fetchNotificationSettings())}
                    showStatusBar={false}
                />
            ) : (
            <ScrollView
                style={styles.content}
                contentContainerStyle={[styles.contentContainer, { paddingBottom: tabBarHeight + normalize(24) }]}
                showsVerticalScrollIndicator={false}
            >
                {/* Описание */}
                <View style={styles.descriptionContainer}>
                    <Text style={styles.description}>
                        Настройте получение push-уведомлений для различных типов событий.
                        Вы можете отключить нежелательные уведомления в любое время.
                    </Text>
                </View>

                {/* Настройки */}
                <View style={styles.settingsContainer}>
                    {settingItems.map((item) => (
                        <NotificationSettingItem
                            key={item.key}
                            title={item.title}
                            description={item.description}
                            value={localSettings[item.key]}
                            onValueChange={(value) => handleSettingChange(item.key, value)}
                            disabled={isLoading}
                        />
                    ))}
                </View>

                {/* Кнопки действий */}
                <View style={styles.actionsContainer}>
                    <TouchableOpacity
                        style={[styles.button, styles.saveButton, (!hasUnsavedChanges || isLoading) && styles.disabledButton]}
                        onPress={handleSave}
                        disabled={!hasUnsavedChanges || isLoading}
                    >
                        <Text style={[styles.buttonText, styles.saveButtonText]}>
                            {isLoading ? 'Сохранение...' : 'Сохранить изменения'}
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.button, styles.resetButton]}
                        onPress={handleReset}
                        disabled={isLoading}
                    >
                        <Text style={[styles.buttonText, styles.resetButtonText]}>
                            Сбросить к умолчанию
                        </Text>
                    </TouchableOpacity>
                </View>

                {/* Сообщение об ошибке */}
                {error && (
                    <ErrorState
                        fill={false}
                        showStatusBar={false}
                        title="Не удалось сохранить настройки"
                        error={error}
                        onRetry={() => dispatch(fetchNotificationSettings())}
                    />
                )}
            </ScrollView>
            )}
        </View>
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
        paddingVertical: normalize(16),
        paddingHorizontal: normalize(16),
        borderBottomWidth: 1,
        borderBottomColor: colors.divider,
    },
    backButton: {
        padding: normalize(8),
    },
    title: {
        fontSize: normalizeFont(18),
        fontWeight: '500',
        fontFamily: FontFamily.sFProText,
        marginLeft: normalize(24),
        color: colors.textPrimary,
    },
    content: {
        flex: 1,
        paddingHorizontal: normalize(16),
    },
    contentContainer: {
        paddingBottom: normalize(24),
    },
    descriptionContainer: {
        paddingVertical: normalize(16),
        paddingBottom: normalize(24),
    },
    description: {
        fontSize: normalizeFont(14),
        color: colors.textSecondary,
        lineHeight: normalize(20),
        textAlign: 'center',
    },
    settingsContainer: {
        marginBottom: normalize(32),
    },
    actionsContainer: {
        gap: normalize(12),
        marginBottom: normalize(32),
    },
    button: {
        paddingVertical: normalize(16),
        paddingHorizontal: normalize(24),
        borderRadius: Border.br_3xs,
        alignItems: 'center',
    },
    saveButton: {
        backgroundColor: colors.primary,
    },
    resetButton: {
        backgroundColor: 'transparent',
        borderWidth: 1,
        borderColor: colors.error,
    },
    disabledButton: {
        opacity: 0.5,
    },
    buttonText: {
        fontSize: normalizeFont(16),
        fontWeight: '500',
    },
    saveButtonText: {
        color: colors.menuItemActiveText,
    },
    resetButtonText: {
        color: colors.error,
    },
    errorContainer: {
        padding: normalize(16),
        backgroundColor: isDark ? colors.errorSubtle : '#ffebee',
        borderRadius: Border.br_3xs,
        marginBottom: normalize(16),
        borderWidth: isDark ? 1 : 0,
        borderColor: isDark ? colors.errorBorder : 'transparent',
    },
    errorText: {
        color: colors.error,
        fontSize: normalizeFont(14),
        textAlign: 'center',
    },
});

export default NotificationSettings;
