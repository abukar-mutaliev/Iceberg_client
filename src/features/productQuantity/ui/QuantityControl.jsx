import React, {useMemo} from 'react';
import {View, Text, Pressable, StyleSheet, ActivityIndicator, TouchableOpacity} from 'react-native';
import {AndroidShadow} from '@shared/ui/Shadow';
import {MinusIcon, PlusIcon} from '@shared/ui/Icon/DetailScreenIcons';
import {FontFamily, FontSize, Border} from '@app/styles/GlobalStyles';
import {useTheme} from "@app/providers/themeProvider/ThemeProvider";
import {useAuth} from '@entities/auth/hooks/useAuth';
import {useCartAvailability} from '@entities/cart';
import {useToast} from '@shared/ui/Toast';
import {HighlightChange} from '@shared/ui/HighlightChange/HighlightChange';
import {RepostIcon} from "@shared/ui/Icon/Repost";

export const QuantityControl = ({
                                    quantity,
                                    onQuantityChange,
                                    style,
                                    isUpdating = false,
                                    disabled = false,
                                    maxQuantity = 999,
                                    minQuantity = 1,
                                    isInCart = false,
                                    onAddToCart,
                                    onUpdateQuantity,
                                    onRemoveFromCart,
                                    autoCartManagement = false
                                }) => {
    const {colors, isDark} = useTheme();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const {isAuthenticated, currentUser} = useAuth();
    const {isCartAvailable} = useCartAvailability();
    const {showWarning, showError} = useToast();

    const handleChange = async (value) => {
        const currentQuantity = autoCartManagement && !isInCart ? 0 : quantity;
        const newQuantity = Math.max(0, Math.min(maxQuantity, currentQuantity + value));

        if (disabled || isUpdating) return;

        if (autoCartManagement) {
            // Проверяем доступность корзины для текущего пользователя
            if (!isCartAvailable) {
                const userRole = currentUser?.role || 'неизвестна';
                showWarning(
                    `Только клиенты могут добавлять товары в корзину.`,
                    {
                        duration: 4000,
                        position: 'top'
                    }
                );
                return;
            }

            try {
                if (newQuantity === 0 && isInCart) {
                    if (onRemoveFromCart) {
                        await onRemoveFromCart();
                    }
                } else if (newQuantity > 0 && !isInCart) {
                    if (onAddToCart) {
                        await onAddToCart(newQuantity);
                    }
                } else if (newQuantity > 0 && isInCart) {
                    if (onUpdateQuantity) {
                        await onUpdateQuantity(newQuantity);
                    }
                }
            } catch (error) {
                console.error('Ошибка при управлении корзиной:', error);
                
                // Показываем информативное сообщение об ошибке
                if (error.message && error.message.includes('403')) {
                    showError(
                        'Доступ к корзине ограничен. Только клиенты могут добавлять товары.',
                        {
                            duration: 4000,
                            position: 'top'
                        }
                    );
                } else {
                    showError(
                        `Ошибка при работе с корзиной: ${error.message || 'Неизвестная ошибка'}`,
                        {
                            duration: 3000,
                            position: 'top'
                        }
                    );
                }
            }
        } else {
            if (newQuantity !== quantity && newQuantity >= minQuantity) {
                onQuantityChange(newQuantity);
            }
        }
    };

    // Определяем отображаемое количество
    const displayQuantity = autoCartManagement && !isInCart ? 0 : quantity;

    // Учитываем доступность корзины при определении возможности взаимодействия
    const isCartControlAvailable = !autoCartManagement || isCartAvailable;
    const canDecrease = displayQuantity > (autoCartManagement ? 0 : minQuantity) && !isUpdating && isCartControlAvailable;
    const canIncrease = displayQuantity < maxQuantity && !isUpdating && isCartControlAvailable;

    if (disabled) {
        return (
            <View
                style={[styles.container, style]}
                accessibilityRole="text"
                accessibilityLabel="Нет в наличии"
            >
                <View style={styles.outOfStockBadge}>
                    <View style={styles.outOfStockDot} />
                    <Text style={styles.outOfStockText} numberOfLines={2}>
                        Нет в наличии
                    </Text>
                </View>
            </View>
        );
    }

    return (
        <View style={[styles.container, style]}>
            <AndroidShadow
                style={styles.control}
                shadowColor={isDark ? 'rgba(0, 0, 0, 0.35)' : 'rgba(51, 57, 176, 0.08)'}
                borderRadius={Border.br_3xs}
            >
                <View style={[
                    styles.controlInner,
                    {
                        borderColor: !isCartControlAvailable ? colors.border : colors.primary,
                        backgroundColor: !isCartControlAvailable ? colors.surfaceSecondary : colors.cardBackground,
                        opacity: !isCartControlAvailable ? 0.85 : 1
                    }
                ]}>
                    <Pressable
                        style={[
                            styles.button,
                            !canDecrease && styles.disabledButton
                        ]}
                        onPress={() => handleChange(-1)}
                        disabled={!canDecrease}
                    >
                        {isUpdating ? (
                            <ActivityIndicator
                                size="small"
                                color={colors.primary}
                            />
                        ) : (
                            <MinusIcon
                                color={canDecrease ? colors.primary : colors.textTertiary}
                            />
                        )}
                    </Pressable>

                    <View style={styles.quantityContainer}>
                        <HighlightChange value={displayQuantity}>
                            <Text style={[
                                styles.quantityText,
                                {
                                    color: !isCartControlAvailable ? colors.textTertiary : colors.primary
                                }
                            ]}>
                                {displayQuantity}
                            </Text>
                        </HighlightChange>
                        {isUpdating && (
                            <View style={styles.updatingIndicator}>
                                <ActivityIndicator
                                    size="small"
                                    color={colors.primary}
                                />
                            </View>
                        )}
                    </View>

                    <Pressable
                        style={[
                            styles.button,
                            !canIncrease && styles.disabledButton
                        ]}
                        onPress={() => handleChange(1)}
                        disabled={!canIncrease}
                    >
                        <PlusIcon
                            color={canIncrease ? colors.primary : colors.textTertiary}
                        />
                    </Pressable>

                </View>

            </AndroidShadow>
        </View>
    );
};

const createStyles = (colors) => StyleSheet.create({
    container: {},
    control: {
        width: 112,
        height: 52,
    },
    outOfStockBadge: {
        width: 124,
        height: 52,
        paddingHorizontal: 10,
        borderRadius: Border.br_3xs,
        borderWidth: 1,
        borderColor: colors.errorBorder,
        backgroundColor: colors.errorSubtle,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    outOfStockDot: {
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: colors.error,
        marginRight: 6,
    },
    outOfStockText: {
        flexShrink: 1,
        fontFamily: FontFamily.montserratSemiBold,
        fontSize: FontSize.size_xs,
        fontWeight: '600',
        lineHeight: 15,
        color: colors.error,
        textAlign: 'left',
    },
    controlInner: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        borderWidth: 1,
        borderRadius: Border.br_3xs,
        backgroundColor: colors.cardBackground,
    },
    button: {
        width: 30,
        height: 52,
        alignItems: 'center',
        justifyContent: 'center',
    },
    disabledButton: {
        opacity: 0.5,
    },
    quantityContainer: {
        position: 'relative',
        alignItems: 'center',
        justifyContent: 'center',
        minWidth: 40,
        backgroundColor: colors.cardBackground,
    },
    quantityText: {
        fontFamily: FontFamily.montserratMedium,
        fontSize: FontSize.size_md,
        fontWeight: 'bold',
        textAlign: 'center',
    },
    updatingIndicator: {
        position: 'absolute',
        top: -2,
        right: -8,
    },
});