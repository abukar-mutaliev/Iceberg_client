import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Color, FontFamily, FontSize } from '@shared/styles/GlobalStyles';
import { useTheme } from '@shared/theme/ThemeProvider';
import { ThemedStatusBar } from '@shared/ui/ThemedStatusBar/ThemedStatusBar';
import { getUserFriendlyError, toUserFacingMessage } from '@shared/lib/errorMessages';

const DEFAULT_TITLE = 'Не удалось загрузить данные';
const DEFAULT_BUTTON_TEXT = 'Повторить попытку';
const DEFAULT_FALLBACK_MESSAGE = 'Проверьте подключение к интернету и попробуйте снова.';

const resolveMessage = (message, error) => {
    if (message != null && message !== '') {
        if (typeof message === 'string') {
            return toUserFacingMessage(message, DEFAULT_FALLBACK_MESSAGE);
        }
        return getUserFriendlyError(message, DEFAULT_FALLBACK_MESSAGE);
    }

    if (error != null && error !== '') {
        return getUserFriendlyError(error, DEFAULT_FALLBACK_MESSAGE);
    }

    return DEFAULT_FALLBACK_MESSAGE;
};

/**
 * Единый блок ошибки загрузки в стиле списка остановок.
 *
 * @param {Object} props
 * @param {string|*} [props.message] - Готовый текст или объект ошибки
 * @param {*} [props.error] - Исходная ошибка, если message не передан
 * @param {string} [props.errorMessage] - Совместимость со старыми вызовами
 * @param {string} [props.description] - Дополнительный текст под сообщением
 * @param {Function} [props.onRetry] - Повтор загрузки
 * @param {Function} [props.onAction] - Совместимость: используется как onRetry
 * @param {string} [props.buttonText="Повторить попытку"]
 * @param {string} [props.actionText] - Совместимость с buttonText
 * @param {Function} [props.onSecondary]
 * @param {Function} [props.onBack] - Совместимость: вторая кнопка «Вернуться назад»
 * @param {string} [props.secondaryButtonText]
 * @param {React.ReactNode} [props.icon] - Своя иконка вместо cloud-offline
 * @param {string} [props.iconName="cloud-offline-outline"]
 * @param {string} [props.title="Не удалось загрузить данные"]
 * @param {boolean} [props.fill=true] - Занять весь экран и центрировать карточку
 * @param {boolean} [props.showStatusBar] - По умолчанию совпадает с fill
 */
export const ErrorState = ({
    message,
    error,
    errorMessage,
    description,
    onRetry,
    onAction,
    buttonText,
    actionText,
    onSecondary,
    onBack,
    secondaryButtonText,
    icon,
    iconName = 'cloud-offline-outline',
    title = DEFAULT_TITLE,
    fill = true,
    showStatusBar,
    style,
}) => {
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const accent = isDark ? colors.primary : Color.purpleSoft;
    const retryHandler = onRetry || onAction;
    const retryText = buttonText || actionText || DEFAULT_BUTTON_TEXT;
    const secondaryHandler = onSecondary || onBack;
    const secondaryText = secondaryButtonText || (onBack ? 'Вернуться назад' : undefined);
    const displayMessage = resolveMessage(message ?? errorMessage, error);
    const shouldFill = fill !== false;
    const shouldShowStatusBar = showStatusBar ?? shouldFill;

    const card = (
        <View style={[styles.section, !shouldFill && styles.sectionInline, !shouldFill && style]}>
            <View style={styles.card}>
                <View style={styles.iconWrap}>
                    {icon || <Ionicons name={iconName} size={28} color={accent} />}
                </View>
                {!!title && <Text style={styles.title}>{title}</Text>}
                <Text style={styles.text}>{displayMessage}</Text>
                {!!description && <Text style={styles.description}>{description}</Text>}
                {!!retryHandler && (
                    <TouchableOpacity
                        style={styles.retryButton}
                        onPress={retryHandler}
                        activeOpacity={0.8}
                    >
                        <Text style={styles.retryButtonText}>{retryText}</Text>
                    </TouchableOpacity>
                )}
                {!!secondaryHandler && !!secondaryText && (
                    <TouchableOpacity
                        style={styles.secondaryButton}
                        onPress={secondaryHandler}
                        activeOpacity={0.8}
                    >
                        <Text style={styles.secondaryButtonText}>{secondaryText}</Text>
                    </TouchableOpacity>
                )}
            </View>
        </View>
    );

    if (!shouldFill) {
        return card;
    }

    return (
        <View style={[styles.container, style]}>
            {shouldShowStatusBar && <ThemedStatusBar />}
            {card}
        </View>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    container: {
        flex: 1,
        width: '100%',
        alignSelf: 'stretch',
        justifyContent: 'center',
        backgroundColor: isDark ? colors.background : '#f6f7fb',
    },
    section: {
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 12,
        width: '100%',
    },
    sectionInline: {
        paddingTop: 12,
    },
    card: {
        alignItems: 'center',
        backgroundColor: isDark ? colors.cardBackground : '#ffffff',
        borderRadius: 16,
        paddingHorizontal: 20,
        paddingVertical: 24,
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: isDark ? 0.35 : 0.08,
        shadowRadius: 10,
        elevation: 3,
        borderWidth: isDark ? 1 : 0,
        borderColor: isDark ? colors.border : 'transparent',
    },
    iconWrap: {
        width: 56,
        height: 56,
        borderRadius: 16,
        backgroundColor: isDark ? colors.surfaceElevated : '#f3f0ff',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: 14,
    },
    title: {
        fontSize: FontSize.size_lg,
        fontWeight: '700',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        textAlign: 'center',
        marginBottom: 8,
    },
    text: {
        fontSize: FontSize.size_md,
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        textAlign: 'center',
        lineHeight: 22,
        marginBottom: 16,
    },
    description: {
        fontSize: FontSize.size_sm,
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        textAlign: 'center',
        lineHeight: 20,
        marginBottom: 16,
        marginTop: -8,
    },
    retryButton: {
        minWidth: 180,
        borderRadius: 12,
        backgroundColor: isDark ? colors.primary : Color.purpleSoft,
        paddingHorizontal: 20,
        paddingVertical: 14,
        justifyContent: 'center',
        alignItems: 'center',
    },
    retryButtonText: {
        color: '#ffffff',
        fontSize: FontSize.size_md,
        fontWeight: '600',
        fontFamily: FontFamily.sFProText,
    },
    secondaryButton: {
        minWidth: 180,
        marginTop: 10,
        borderRadius: 12,
        paddingHorizontal: 20,
        paddingVertical: 12,
        justifyContent: 'center',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: isDark ? colors.border : '#e8eaf3',
        backgroundColor: isDark ? colors.surfaceElevated : '#f6f7fb',
    },
    secondaryButtonText: {
        color: colors.textPrimary,
        fontSize: FontSize.size_md,
        fontWeight: '600',
        fontFamily: FontFamily.sFProText,
    },
});

export default ErrorState;
