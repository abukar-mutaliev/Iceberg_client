import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Modal,
    View,
    Text,
    TouchableOpacity,
    TextInput,
    ScrollView,
    Keyboard,
    Platform,
    Dimensions,
    useWindowDimensions
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import { useOrderDetailsStyles } from '@shared/ui/OrderDetailsStyles';
import { CANCEL_ORDER_REASONS, buildCancelReasonText } from '@shared/lib/cancelOrderReasons';

export const CancelOrderReasonModal = ({
    visible,
    orderNumber,
    submitting = false,
    onClose,
    onConfirm
}) => {
    const { colors } = useTheme();
    const styles = useOrderDetailsStyles();
    const localStyles = useMemo(() => createLocalStyles(colors), [colors]);
    const insets = useSafeAreaInsets();
    const { height: windowHeight } = useWindowDimensions();
    const scrollRef = useRef(null);
    const inputFocusedRef = useRef(false);
    const [selectedId, setSelectedId] = useState(null);
    const [customText, setCustomText] = useState('');
    const [keyboardHeight, setKeyboardHeight] = useState(0);

    const scrollToInput = useCallback(() => {
        requestAnimationFrame(() => {
            scrollRef.current?.scrollToEnd({ animated: true });
        });
    }, []);

    useEffect(() => {
        if (visible) {
            setSelectedId(null);
            setCustomText('');
            return undefined;
        }
        setKeyboardHeight(0);
        return undefined;
    }, [visible]);

    useEffect(() => {
        const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
        const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
        const showSub = Keyboard.addListener(showEvent, (event) => {
            setKeyboardHeight(measureKeyboardInset(event));
        });
        const hideSub = Keyboard.addListener(hideEvent, () => {
            setKeyboardHeight(0);
        });
        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, []);

    useEffect(() => {
        if (keyboardHeight <= 0) return undefined;
        const timer = setTimeout(scrollToInput, Platform.OS === 'ios' ? 50 : 120);
        return () => clearTimeout(timer);
    }, [keyboardHeight, scrollToInput]);

    const reason = buildCancelReasonText(selectedId, customText);
    const canSubmit = Boolean(reason) && !submitting;
    const keyboardOpen = keyboardHeight > 0;
    const sheetMaxHeight = keyboardOpen
        ? Math.max(
            240,
            Dimensions.get('screen').height - keyboardHeight - Math.max(insets.top, 12) - 8
        )
        : windowHeight * 0.9;

    const handleConfirm = () => {
        if (!canSubmit) return;
        onConfirm(reason);
    };

    return (
        <Modal
            visible={visible}
            animationType="slide"
            transparent
            statusBarTranslucent
            onRequestClose={submitting ? undefined : onClose}
        >
            <View
                style={[
                    styles.modalOverlay,
                    keyboardOpen && localStyles.overlayWithKeyboard,
                    keyboardOpen && { paddingBottom: keyboardHeight }
                ]}
            >
                <View style={[styles.modalContent, localStyles.sheet, { maxHeight: sheetMaxHeight }]}>
                    <View style={styles.modalHeader}>
                        <Text style={styles.modalTitle}>Почему отменяете заказ?</Text>
                        <Text style={styles.modalSubtitle}>
                            {orderNumber ? `Заказ ${orderNumber}` : 'Выберите причину'}
                        </Text>
                    </View>

                    <ScrollView
                        ref={scrollRef}
                        style={[styles.modalBody, keyboardOpen && localStyles.bodyWithKeyboard]}
                        contentContainerStyle={styles.modalBodyContent}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                        nestedScrollEnabled
                    >
                        {CANCEL_ORDER_REASONS.map((item) => {
                            const selected = selectedId === item.id;
                            return (
                                <TouchableOpacity
                                    key={item.id}
                                    style={[
                                        localStyles.option,
                                        selected && localStyles.optionSelected
                                    ]}
                                    onPress={() => setSelectedId(item.id)}
                                    activeOpacity={0.8}
                                    disabled={submitting}
                                >
                                    <Icon
                                        name={selected ? 'radio-button-checked' : 'radio-button-unchecked'}
                                        size={20}
                                        color={selected ? colors.primary : colors.textSecondary}
                                    />
                                    <Text style={[
                                        localStyles.optionText,
                                        selected && localStyles.optionTextSelected
                                    ]}
                                    >
                                        {item.label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}

                        <View style={styles.commentContainer}>
                            <Text style={styles.commentLabel}>Свой ответ</Text>
                            <TextInput
                                style={styles.commentInput}
                                placeholder="Напишите причину своими словами"
                                placeholderTextColor={colors.textTertiary}
                                value={customText}
                                onChangeText={setCustomText}
                                onFocus={() => {
                                    inputFocusedRef.current = true;
                                    scrollToInput();
                                }}
                                onBlur={() => {
                                    inputFocusedRef.current = false;
                                }}
                                onContentSizeChange={() => {
                                    if (inputFocusedRef.current) scrollToInput();
                                }}
                                multiline
                                numberOfLines={3}
                                maxLength={500}
                                editable={!submitting}
                                keyboardAppearance={colors.keyboardAppearance}
                            />
                            <Text style={styles.commentCounter}>{customText.length}/500</Text>
                        </View>
                    </ScrollView>

                    <View style={styles.modalActions}>
                        <TouchableOpacity
                            style={styles.modalCancelButton}
                            onPress={onClose}
                            disabled={submitting}
                        >
                            <Text style={styles.modalCancelButtonText}>Назад</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[
                                styles.modalConfirmButton,
                                { backgroundColor: colors.error },
                                !canSubmit && styles.modalButtonDisabled
                            ]}
                            onPress={handleConfirm}
                            disabled={!canSubmit}
                        >
                            <Text style={styles.modalConfirmButtonText}>
                                {submitting ? 'Отмена...' : 'Отменить заказ'}
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </Modal>
    );
};

const measureKeyboardInset = (event) => {
    const screenHeight = Dimensions.get('screen').height;
    const screenY = event?.endCoordinates?.screenY;
    const reportedHeight = event?.endCoordinates?.height ?? 0;
    const screenOverlap = typeof screenY === 'number' ? screenHeight - screenY : 0;
    if (screenOverlap > 0 && screenOverlap < screenHeight * 0.7) {
        return screenOverlap;
    }
    return reportedHeight;
};

const createLocalStyles = (colors) => ({
    overlayWithKeyboard: {
        justifyContent: 'flex-end',
        paddingTop: 12
    },
    sheet: {
        flexShrink: 1,
        width: '100%'
    },
    bodyWithKeyboard: {
        flexGrow: 1,
        flexShrink: 1
    },
    option: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 12,
        paddingHorizontal: 12,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        marginBottom: 8
    },
    optionSelected: {
        borderColor: colors.primary,
        backgroundColor: colors.primarySoft || (colors.primary + '14')
    },
    optionText: {
        flex: 1,
        fontSize: 14,
        color: colors.textPrimary,
        fontWeight: '500'
    },
    optionTextSelected: {
        fontWeight: '700'
    }
});
