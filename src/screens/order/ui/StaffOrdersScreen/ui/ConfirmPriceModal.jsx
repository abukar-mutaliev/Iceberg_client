import React, { useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Modal,
    ScrollView,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import { ConfirmOrderPricePanel } from '@features/order/confirmOrderPrice/ui/ConfirmOrderPricePanel';

const ON_PRIMARY_COLOR = '#FFFFFF';

export const ConfirmPriceModal = ({
    visible,
    order,
    loading,
    onClose,
    onConfirmed,
}) => {
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const closeIconColor = isDark ? 'rgba(255, 255, 255, 0.75)' : colors.textTertiary;

    return (
        <Modal
            visible={visible}
            animationType="slide"
            transparent
            onRequestClose={onClose}
        >
            <KeyboardAvoidingView
                style={styles.overlay}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            >
                <View style={styles.sheet}>
                    <View style={styles.header}>
                        <Text style={styles.title}>Взвешивание и итоговая цена</Text>
                        <TouchableOpacity
                            onPress={onClose}
                            style={styles.closeButton}
                            activeOpacity={0.7}
                            disabled={loading}
                        >
                            <Icon name="close" size={24} color={closeIconColor} />
                        </TouchableOpacity>
                    </View>

                    {loading || !order ? (
                        <View style={styles.loader}>
                            <ActivityIndicator size="large" color={colors.primary} />
                        </View>
                    ) : (
                        <ScrollView
                            style={styles.body}
                            contentContainerStyle={styles.bodyContent}
                            keyboardShouldPersistTaps="handled"
                            showsVerticalScrollIndicator={false}
                        >
                            <ConfirmOrderPricePanel
                                order={order}
                                onConfirmed={onConfirmed}
                            />
                        </ScrollView>
                    )}
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: isDark ? 'rgba(0, 0, 0, 0.65)' : (colors.overlay || 'rgba(0, 0, 0, 0.5)'),
        justifyContent: 'flex-end',
    },
    sheet: {
        maxHeight: '92%',
        backgroundColor: colors.background,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        overflow: 'hidden',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 14,
        backgroundColor: isDark ? colors.cardBackground : colors.surface,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
    },
    title: {
        flex: 1,
        fontSize: 17,
        fontWeight: '700',
        color: isDark ? ON_PRIMARY_COLOR : colors.textPrimary,
        marginRight: 12,
    },
    closeButton: {
        width: 36,
        height: 36,
        alignItems: 'center',
        justifyContent: 'center',
    },
    loader: {
        minHeight: 180,
        alignItems: 'center',
        justifyContent: 'center',
    },
    body: {
        flexGrow: 0,
    },
    bodyContent: {
        paddingTop: 12,
        paddingBottom: 28,
    },
});
