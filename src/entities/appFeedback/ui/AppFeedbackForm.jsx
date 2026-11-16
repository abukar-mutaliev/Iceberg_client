import React, { useState, useEffect, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TextInput,
} from 'react-native';
import { normalize, normalizeFont } from '@shared/lib/normalize';
import { FontFamily } from '@app/styles/GlobalStyles';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import RatingStarSvg from '@shared/ui/Icon/SupplierScreenIcons/RatingStarSvg';
import CustomButton from '@shared/ui/Button/CustomButton';

export const APP_WISH_QUESTIONS = [
    {
        key: 'satisfiedWith',
        label: 'Чем вы довольны?',
        placeholder: 'Что в приложении вам нравится',
    },
    {
        key: 'dissatisfiedWith',
        label: 'Чем не довольны?',
        placeholder: 'Что мешает или не устраивает',
    },
    {
        key: 'suggestions',
        label: 'Что бы вы посоветовали добавить?',
        placeholder: 'Какие возможности стоит добавить',
    },
    {
        key: 'functionalityToChange',
        label: 'Какой функционал изменить?',
        placeholder: 'Что стоит сделать иначе',
    },
];

const EMPTY_ANSWERS = APP_WISH_QUESTIONS.reduce((acc, question) => {
    acc[question.key] = '';
    return acc;
}, {});

const RATING_HINTS = ['', 'Плохо', 'Так себе', 'Нормально', 'Хорошо', 'Отлично'];

/**
 * Опрос «Ваши пожелания»: оценка работы приложения и четыре открытых вопроса.
 */
export const AppFeedbackForm = ({
    initialRating = 0,
    initialAnswers = EMPTY_ANSWERS,
    onSubmit,
    onCancel,
    submitting = false,
    onCommentFocus,
    submitLabel = 'Отправить пожелания',
}) => {
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

    const [rating, setRating] = useState(initialRating);
    const [answers, setAnswers] = useState({ ...EMPTY_ANSWERS, ...initialAnswers });
    const [errors, setErrors] = useState({});

    useEffect(() => {
        setRating(initialRating);
        setAnswers({ ...EMPTY_ANSWERS, ...initialAnswers });
    }, [initialRating, initialAnswers]);

    const handleStarPress = (starValue) => {
        setRating(starValue);
        if (errors.rating) {
            setErrors((prev) => ({ ...prev, rating: null }));
        }
    };

    const handleAnswerChange = (key, text) => {
        setAnswers((prev) => ({ ...prev, [key]: text }));
        if (errors[key]) {
            setErrors((prev) => ({ ...prev, [key]: null }));
        }
    };

    const validate = () => {
        const newErrors = {};

        if (!rating || rating < 1 || rating > 5) {
            newErrors.rating = 'Оцените, как работает приложение';
        }

        APP_WISH_QUESTIONS.forEach((question) => {
            const value = answers[question.key] || '';
            if (value.length > 1000) {
                newErrors[question.key] = 'Не больше 1000 символов';
            }
        });

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = () => {
        if (!validate()) {
            return;
        }

        const payload = { rating };
        APP_WISH_QUESTIONS.forEach((question) => {
            const value = (answers[question.key] || '').trim();
            payload[question.key] = value || null;
        });

        onSubmit(payload);
    };

    return (
        <View style={styles.container}>
            <Text style={styles.label}>Как работает приложение?</Text>
            <Text style={styles.hint}>Оцените, насколько удобно им пользоваться</Text>
            <View style={styles.starsContainer}>
                {[1, 2, 3, 4, 5].map((star) => (
                    <RatingStarSvg
                        key={star}
                        filled={star <= rating}
                        width={32}
                        height={32}
                        color={colors.primary}
                        onPress={handleStarPress}
                        starValue={star}
                    />
                ))}
            </View>
            {rating > 0 && (
                <Text style={styles.ratingCaption}>{RATING_HINTS[rating]}</Text>
            )}
            {errors.rating && (
                <Text style={styles.errorText}>{errors.rating}</Text>
            )}

            {APP_WISH_QUESTIONS.map((question) => {
                const value = answers[question.key] || '';
                return (
                    <View key={question.key}>
                        <Text style={[styles.label, styles.questionLabel]}>
                            {question.label}
                        </Text>
                        <TextInput
                            style={[
                                styles.commentInput,
                                errors[question.key] && styles.commentInputError,
                            ]}
                            value={value}
                            onChangeText={(text) => handleAnswerChange(question.key, text)}
                            onFocus={onCommentFocus}
                            placeholder={question.placeholder}
                            placeholderTextColor={colors.textTertiary}
                            keyboardAppearance={colors.keyboardAppearance}
                            multiline
                            numberOfLines={4}
                            maxLength={1000}
                            textAlignVertical="top"
                        />
                        {errors[question.key] && (
                            <Text style={styles.errorText}>{errors[question.key]}</Text>
                        )}
                        {value.length > 0 && (
                            <Text style={styles.charCount}>{value.length}/1000</Text>
                        )}
                    </View>
                );
            })}

            <View style={styles.buttonsContainer}>
                {onCancel && (
                    <CustomButton
                        title="Отмена"
                        onPress={onCancel}
                        outlined={true}
                        color={colors.textSecondary}
                        style={styles.cancelButton}
                    />
                )}
                <CustomButton
                    title={submitting ? 'Отправка...' : submitLabel}
                    onPress={handleSubmit}
                    outlined={false}
                    color={colors.primary}
                    activeColor={colors.menuItemActiveText}
                    disabled={submitting}
                    style={styles.submitButton}
                />
            </View>
        </View>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    container: {
        padding: normalize(4),
    },
    label: {
        fontSize: normalizeFont(16),
        fontWeight: '600',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        marginBottom: normalize(8),
    },
    hint: {
        fontSize: normalizeFont(13),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        marginBottom: normalize(12),
    },
    questionLabel: {
        marginTop: normalize(20),
    },
    starsContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: normalize(8),
        gap: normalize(8),
    },
    ratingCaption: {
        fontSize: normalizeFont(14),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        textAlign: 'center',
        marginBottom: normalize(4),
    },
    commentInput: {
        borderWidth: 1,
        borderColor: isDark ? colors.border : colors.inputBorder,
        borderRadius: normalize(12),
        padding: normalize(12),
        fontSize: normalizeFont(15),
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        minHeight: normalize(88),
        backgroundColor: isDark ? colors.background : colors.inputBackground,
        ...(isDark && {
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 1 },
            shadowOpacity: 0.3,
            shadowRadius: 2,
        }),
    },
    commentInputError: {
        borderColor: colors.error,
    },
    errorText: {
        fontSize: normalizeFont(13),
        color: colors.error,
        fontFamily: FontFamily.sFProText,
        marginTop: normalize(4),
    },
    charCount: {
        fontSize: normalizeFont(12),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        marginTop: normalize(4),
        textAlign: 'right',
    },
    buttonsContainer: {
        flexDirection: 'row',
        gap: normalize(12),
        marginTop: normalize(20),
    },
    cancelButton: {
        flex: 1,
    },
    submitButton: {
        flex: 1,
    },
});
