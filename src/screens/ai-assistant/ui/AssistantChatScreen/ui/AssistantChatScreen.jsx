import React, { useCallback, useMemo, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    FlatList,
    TextInput,
    TouchableOpacity,
    ActivityIndicator,
    KeyboardAvoidingView,
    Platform,
    Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useAssistantChatNavigation } from '@features/ai-assistant/hooks/useAssistantChatNavigation';
import { useTheme } from '@shared/theme/ThemeProvider';
import { ChatBackground } from '@entities/chat/ui/ChatBackground';
import { AssistantChatHeader } from '@features/ai-assistant/ui/AssistantChatHeader';
import { AssistantAvatar } from '@entities/chat/ui/AssistantAvatar';
import { useOpenManagerChat } from '@features/help/hooks/useOpenManagerChat';
import { useOpenDeveloperChat } from '@features/help/hooks/useOpenDeveloperChat';
import { useChatKeyboard } from '@entities/chat/hooks/useChatKeyboard';
import { useTabBar } from '@shared/lib/tabBar';
import { getImageUrl } from '@shared/api/api';
import { useAuth } from '@entities/auth/hooks/useAuth';
import { navigateToOrderFromChat } from '@entities/order/lib/orderDetailsNavigation';
import { useAiAssistant } from '@features/ai-assistant/hooks/useAiAssistant';

const resolveProductImage = (product) => {
    if (!product) return null;
    const img = Array.isArray(product.images) ? product.images[0] : (product.image || null);
    return img ? getImageUrl(img) : null;
};

/** Цена за коробку — в ИИ-чате продажа только коробками. */
const resolveBoxPrice = (product) => {
    if (!product) return null;
    const explicitBox = Number(product.boxPrice);
    if (Number.isFinite(explicitBox) && explicitBox > 0) return explicitBox;

    const unit = Number(product.pricePerItem ?? product.price);
    const itemsPerBox = Math.max(1, Number(product.itemsPerBox) || 1);
    if (Number.isFinite(unit) && unit > 0) {
        // Если itemsPerBox неизвестен (=1), price может уже быть за коробку в некоторых экранах —
        // но для каталога price = за штуку; без boxPrice показываем unit * itemsPerBox.
        return unit * itemsPerBox;
    }
    return null;
};

const formatProductPrice = (product) => {
    const value = resolveBoxPrice(product);
    if (value === null || value === undefined) return null;
    const itemsPerBox = Math.max(1, Number(product?.itemsPerBox) || 1);
    const priceStr = `${Number(value).toLocaleString('ru-RU')} ₽`;
    return itemsPerBox > 1
        ? `${priceStr} / коробка (${itemsPerBox} шт.)`
        : `${priceStr} / коробка`;
};

const ASSISTANT_HEADER_HEIGHT = 64;


const getKeyboardComposerLift = (keyboardHeight) => {
    const height = Number(keyboardHeight) || 0;
    if (height <= 0) return 0;
    return Math.max(16, Math.round(height * 0.01));
};


export const AssistantChatScreen = () => {
    const navigation = useNavigation();
    const route = useRoute();
    const { currentUser } = useAuth();
    const roomId = route.params?.roomId ?? null;
    const fromScreen = route.params?.fromScreen ?? null;
    const groupRoomId = route.params?.groupRoomId ?? null;
    const stopId = route.params?.stopId ?? null;
    const warehouseId = route.params?.warehouseId ?? null;
    const [input, setInput] = React.useState('');
    const [attachedProduct, setAttachedProduct] = React.useState(route.params?.product ?? null);
    const [attachedOrders, setAttachedOrders] = React.useState(
        () => (Array.isArray(route.params?.orders) ? route.params.orders.filter((order) => order?.id) : [])
    );
    const listRef = useRef(null);
    const insets = useSafeAreaInsets();
    const { hideTabBar, showTabBar } = useTabBar();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const { messages, sending, loadingHistory, escalationSuggested, developerContactSuggested, sendQuestion, rateAnswer } = useAiAssistant(roomId);
    const { handleGoBack } = useAssistantChatNavigation(
        fromScreen,
        attachedProduct,
        groupRoomId,
        stopId,
        warehouseId,
        attachedOrders[0]?.id ?? null,
    );
    const { openManagerChat, loading: openingManager } = useOpenManagerChat('Assistant');
    const lastClientQuestion = useMemo(() => {
        for (let index = messages.length - 1; index >= 0; index -= 1) {
            const message = messages[index];
            const content = String(message?.content || '').trim();
            if (message?.role === 'user' && content) {
                return content;
            }
        }
        return '';
    }, [messages]);
    const { openDeveloperChat, loading: openingDeveloper } = useOpenDeveloperChat('Assistant');
    const {
        keyboardVisible,
        keyboardHeight,
        androidKeyboardGap,
        keyboardAvoidingBehavior,
        keyboardVerticalOffset,
    } = useChatKeyboard(insets, {
        headerOffset: ASSISTANT_HEADER_HEIGHT,
        androidVerticalOffset: 84,
        enableKeyboardGap: true,
    });

    const keyboardExtraLift = useMemo(
        () => (keyboardVisible ? getKeyboardComposerLift(keyboardHeight) : 0),
        [keyboardVisible, keyboardHeight]
    );

    const resolvedComposerStyle = useMemo(() => {
        if (!keyboardVisible) {
            return { position: 'relative' };
        }
        const extraBottom = (androidKeyboardGap || 0) + keyboardExtraLift;
        return extraBottom > 0
            ? { position: 'relative', marginBottom: extraBottom }
            : { position: 'relative' };
    }, [keyboardVisible, androidKeyboardGap, keyboardExtraLift]);

    useFocusEffect(
        useCallback(() => {
            hideTabBar();
            return () => showTabBar();
        }, [hideTabBar, showTabBar])
    );

    const inputBarBottomPadding = useMemo(() => {
        if (keyboardVisible) return 8;
        return Math.max(insets.bottom, 8);
    }, [keyboardVisible, insets.bottom]);

    const scrollToEnd = useCallback(() => {
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
    }, []);

    const handleOpenProfile = useCallback(() => {
        navigation.navigate('AssistantProfile', {
            roomId,
            fromScreen: 'AssistantChat',
            chatFromScreen: fromScreen,
        });
    }, [navigation, roomId, fromScreen]);

    const handleOpenProduct = useCallback((productId) => {
        if (!productId) return;

        const rootNav = navigation?.getParent?.('AppStack') || navigation?.getParent?.() || navigation;
        const params = {
            productId,
            fromScreen: 'AssistantChat',
            roomId,
        };

        if (rootNav && typeof rootNav.push === 'function') {
            rootNav.push('ProductDetail', params);
            return;
        }

        rootNav.navigate('ProductDetail', params);
    }, [navigation, roomId]);

    const handleSend = useCallback(() => {
        const text = input.trim();
        if (!text || sending) return;
        const attachment = {
            ...(attachedProduct ? { productId: attachedProduct.id, product: attachedProduct } : {}),
            ...(attachedOrders.length > 0 ? { orders: attachedOrders } : {}),
        };
        setInput('');
        setAttachedProduct(null);
        setAttachedOrders([]);
        sendQuestion(text, Object.keys(attachment).length > 0 ? attachment : null);
        scrollToEnd();
    }, [input, sending, attachedProduct, attachedOrders, sendQuestion, scrollToEnd]);

    const handleOpenOrder = useCallback((orderId) => {
        navigateToOrderFromChat(navigation, orderId, currentUser?.role);
    }, [navigation, currentUser?.role]);

    const renderItem = useCallback(({ item }) => {
        const isUser = item.role === 'user';

        if (item.type === 'order') {
            const order = item.order || {};
            const orderId = order.orderId || order.id;
            const title = order.orderNumber ? `Заказ №${order.orderNumber}` : 'Заказ';
            const price = formatProductPrice({ price: order.totalAmount });
            const status = order.statusLabel || null;
            return (
                <View style={[styles.bubbleRow, isUser ? styles.rowUser : styles.rowBot]}>
                    {!isUser ? (
                        <TouchableOpacity
                            style={styles.messageAvatar}
                            onPress={handleOpenProfile}
                            activeOpacity={0.7}
                        >
                            <AssistantAvatar size="small" />
                        </TouchableOpacity>
                    ) : null}
                    <View style={[styles.bubbleWrapper, isUser && styles.bubbleWrapperUser]}>
                        <TouchableOpacity
                            style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot, styles.productBubble]}
                            activeOpacity={0.8}
                            disabled={!orderId}
                            onPress={() => handleOpenOrder(orderId)}
                        >
                            <View style={[styles.productImage, styles.productImagePlaceholder]}>
                                <Icon name="receipt-long" size={22} color={colors.primary} />
                            </View>
                            <View style={styles.productInfo}>
                                <Text style={styles.productName} numberOfLines={2}>{title}</Text>
                                {status ? <Text style={styles.productPrice} numberOfLines={1}>{status}</Text> : null}
                                {price ? <Text style={styles.productPrice}>{price}</Text> : null}
                                <Text style={styles.orderOpenHint}>Открыть заказ</Text>
                            </View>
                        </TouchableOpacity>
                    </View>
                </View>
            );
        }

        if (item.type === 'product') {
            const image = resolveProductImage(item.product);
            const price = formatProductPrice(item.product);
            const productId = item.product?.id || item.product?.productId;
            return (
                <View style={[styles.bubbleRow, isUser ? styles.rowUser : styles.rowBot]}>
                    {!isUser ? (
                        <TouchableOpacity
                            style={styles.messageAvatar}
                            onPress={handleOpenProfile}
                            activeOpacity={0.7}
                        >
                            <AssistantAvatar size="small" />
                        </TouchableOpacity>
                    ) : null}
                    <View style={[styles.bubbleWrapper, isUser && styles.bubbleWrapperUser]}>
                        <TouchableOpacity
                            style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot, styles.productBubble]}
                            onPress={() => handleOpenProduct(productId)}
                            activeOpacity={0.8}
                            disabled={!productId}
                        >
                            {image ? (
                                <Image source={{ uri: image }} style={styles.productImage} resizeMode="cover" />
                            ) : (
                                <View style={[styles.productImage, styles.productImagePlaceholder]}>
                                    <Icon name="image" size={22} color={colors.textTertiary} />
                                </View>
                            )}
                            <View style={styles.productInfo}>
                                <Text style={styles.productName} numberOfLines={2}>
                                    {item.product?.name || 'Товар'}
                                </Text>
                                {price ? <Text style={styles.productPrice}>{price}</Text> : null}
                            </View>
                        </TouchableOpacity>
                    </View>
                </View>
            );
        }

        return (
            <View style={[styles.bubbleRow, isUser ? styles.rowUser : styles.rowBot]}>
                {!isUser ? (
                    <TouchableOpacity
                        style={styles.messageAvatar}
                        onPress={handleOpenProfile}
                        activeOpacity={0.7}
                    >
                        <AssistantAvatar size="small" />
                    </TouchableOpacity>
                ) : null}
                <View style={[styles.bubbleWrapper, isUser && styles.bubbleWrapperUser]}>
                    <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleBot]}>
                        {item.pending ? (
                            <ActivityIndicator size="small" color={colors.primary} />
                        ) : (
                            <Text style={styles.bubbleText}>{item.content}</Text>
                        )}
                        {!isUser && item.relatedOrderId ? (
                            <TouchableOpacity
                                style={styles.openProductButton}
                                onPress={() => handleOpenOrder(item.relatedOrderId)}
                                activeOpacity={0.8}
                            >
                                <Icon name="receipt-long" size={16} color={colors.primary} />
                                <Text style={styles.openProductButtonText}>Открыть заказ</Text>
                                <Icon name="chevron-right" size={18} color={colors.primary} />
                            </TouchableOpacity>
                        ) : null}
                        {!isUser && !item.relatedOrderId && item.relatedProductId ? (
                            <TouchableOpacity
                                style={styles.openProductButton}
                                onPress={() => handleOpenProduct(item.relatedProductId)}
                                activeOpacity={0.8}
                            >
                                <Icon name="shopping-bag" size={16} color={colors.primary} />
                                <Text style={styles.openProductButtonText}>Открыть товар</Text>
                                <Icon name="chevron-right" size={18} color={colors.primary} />
                            </TouchableOpacity>
                        ) : null}
                        {!isUser && !item.pending && !item.error && Number(item.id) > 0 ? (
                            <View style={styles.feedbackRow}>
                                <TouchableOpacity
                                    style={styles.feedbackButton}
                                    onPress={() => rateAnswer(item.id, item.userFeedback === 1 ? 0 : 1)}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    accessibilityLabel="Полезный ответ"
                                >
                                    <Icon
                                        name="thumb-up"
                                        size={18}
                                        color={item.userFeedback === 1 ? '#2E9E4F' : colors.textTertiary}
                                    />
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.feedbackButton}
                                    onPress={() => rateAnswer(item.id, item.userFeedback === -1 ? 0 : -1)}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    accessibilityLabel="Бесполезный ответ"
                                >
                                    <Icon
                                        name="thumb-down"
                                        size={18}
                                        color={item.userFeedback === -1 ? '#E53935' : colors.textTertiary}
                                    />
                                </TouchableOpacity>
                            </View>
                        ) : null}
                        {isUser ? (
                            <View style={styles.ownTailContainer}>
                                <View style={styles.ownTailTriangle} />
                            </View>
                        ) : (
                            <View style={styles.otherTailContainer}>
                                <View style={styles.otherTailTriangle} />
                            </View>
                        )}
                    </View>
                </View>
            </View>
        );
    }, [styles, colors.primary, colors.textTertiary, handleOpenProfile, handleOpenProduct, handleOpenOrder, rateAnswer]);

    return (
        <SafeAreaView style={styles.container} edges={['left', 'right']}>
            <AssistantChatHeader
                onBackPress={handleGoBack}
                onProfilePress={handleOpenProfile}
            />
            <ChatBackground>
                <View style={styles.chatContent}>
                    {loadingHistory && (
                        <View style={styles.historyLoader}>
                            <ActivityIndicator size="small" color={colors.primary} />
                        </View>
                    )}
                    <FlatList
                        ref={listRef}
                        data={messages}
                        keyExtractor={(item) => String(item.id)}
                        renderItem={renderItem}
                        style={styles.flex}
                        contentContainerStyle={styles.listContent}
                        onContentSizeChange={scrollToEnd}
                        keyboardShouldPersistTaps="handled"
                        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
                    />

                    <KeyboardAvoidingView
                        behavior={Platform.OS === 'ios' ? 'padding' : keyboardAvoidingBehavior}
                        keyboardVerticalOffset={keyboardVerticalOffset}
                        enabled={keyboardVisible}
                    >
                        <View style={resolvedComposerStyle}>
                            {escalationSuggested && (
                                <TouchableOpacity
                                    style={styles.escalateButton}
                                    onPress={() => openManagerChat(
                                        attachedOrders.map((order) => order.id),
                                        {
                                            includeAssistantHistory: true,
                                            fromScreen: fromScreen || 'Assistant',
                                            productId: attachedProduct?.id,
                                            question: lastClientQuestion,
                                        }
                                    )}
                                    disabled={openingManager}
                                    activeOpacity={0.8}
                                >
                                    <Icon name="support-agent" size={20} color="#fff" />
                                    <Text style={styles.escalateText}>
                                        {openingManager ? 'Открываем чат...' : 'Передать оператору'}
                                    </Text>
                                </TouchableOpacity>
                            )}

                            {developerContactSuggested && (
                                <TouchableOpacity
                                    style={styles.escalateButton}
                                    onPress={openDeveloperChat}
                                    disabled={openingDeveloper}
                                    activeOpacity={0.8}
                                >
                                    <Icon name="code" size={20} color="#fff" />
                                    <Text style={styles.escalateText}>
                                        {openingDeveloper ? 'Открываем чат...' : 'Написать разработчику'}
                                    </Text>
                                </TouchableOpacity>
                            )}

                            {attachedOrders.length > 0 && (
                                <View style={styles.attachmentChip}>
                                    <View style={[styles.attachmentImage, styles.productImagePlaceholder]}>
                                        <Icon name="receipt-long" size={18} color={colors.primary} />
                                    </View>
                                    <View style={styles.attachmentInfo}>
                                        <Text style={styles.attachmentLabel} numberOfLines={1}>
                                            {attachedOrders.length > 1 ? 'Вопрос о заказах' : 'Вопрос о заказе'}
                                        </Text>
                                        <Text style={styles.attachmentName} numberOfLines={1}>
                                            {attachedOrders
                                                .map((order) => (order.orderNumber ? `№${order.orderNumber}` : `№${order.id}`))
                                                .join(', ')}
                                        </Text>
                                    </View>
                                    <TouchableOpacity
                                        style={styles.attachmentRemove}
                                        onPress={() => setAttachedOrders([])}
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    >
                                        <Icon name="close" size={18} color={colors.textSecondary} />
                                    </TouchableOpacity>
                                </View>
                            )}

                            {attachedProduct && (
                                <View style={styles.attachmentChip}>
                                    {resolveProductImage(attachedProduct) ? (
                                        <Image
                                            source={{ uri: resolveProductImage(attachedProduct) }}
                                            style={styles.attachmentImage}
                                            resizeMode="cover"
                                        />
                                    ) : (
                                        <View style={[styles.attachmentImage, styles.productImagePlaceholder]}>
                                            <Icon name="image" size={18} color={colors.textTertiary} />
                                        </View>
                                    )}
                                    <View style={styles.attachmentInfo}>
                                        <Text style={styles.attachmentLabel} numberOfLines={1}>
                                            Вопрос о товаре
                                        </Text>
                                        <Text style={styles.attachmentName} numberOfLines={1}>
                                            {attachedProduct.name || 'Товар'}
                                        </Text>
                                    </View>
                                    <TouchableOpacity
                                        style={styles.attachmentRemove}
                                        onPress={() => setAttachedProduct(null)}
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    >
                                        <Icon name="close" size={18} color={colors.textSecondary} />
                                    </TouchableOpacity>
                                </View>
                            )}

                            <View style={[styles.inputBar, { paddingBottom: inputBarBottomPadding }]}>
                                <TextInput
                                    style={styles.input}
                                    value={input}
                                    onChangeText={setInput}
                                    placeholder={
                                        attachedProduct
                                            ? 'Спросите что-нибудь о товаре...'
                                            : (attachedOrders.length > 0 ? 'Спросите о заказе...' : 'Напишите вопрос...')
                                    }
                                    placeholderTextColor={colors.textTertiary}
                                    keyboardAppearance={isDark ? 'dark' : 'light'}
                                    multiline
                                    maxLength={4000}
                                    editable={!sending}
                                    onFocus={scrollToEnd}
                                />
                                <TouchableOpacity
                                    style={[styles.sendButton, (!input.trim() || sending) && styles.sendButtonDisabled]}
                                    onPress={handleSend}
                                    disabled={!input.trim() || sending}
                                    activeOpacity={0.8}
                                >
                                    <Icon name="send" size={22} color="#fff" />
                                </TouchableOpacity>
                            </View>
                        </View>
                    </KeyboardAvoidingView>
                </View>
            </ChatBackground>
        </SafeAreaView>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    chatContent: { flex: 1 },
    flex: { flex: 1 },
    listContent: { paddingHorizontal: 8, paddingTop: 8, paddingBottom: 12 },
    historyLoader: { paddingVertical: 12, alignItems: 'center' },

    bubbleRow: { marginBottom: 8, flexDirection: 'row', alignItems: 'flex-end' },
    rowUser: { justifyContent: 'flex-end' },
    rowBot: { justifyContent: 'flex-start' },
    messageAvatar: {
        marginRight: 6,
        marginBottom: 2,
    },

    bubbleWrapper: { maxWidth: '85%', alignItems: 'flex-start' },
    bubbleWrapperUser: { alignItems: 'flex-end' },

    feedbackRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
    },
    feedbackButton: {
        width: 28,
        height: 28,
        marginRight: 8,
        alignItems: 'center',
        justifyContent: 'center',
    },

    bubble: {
        paddingHorizontal: 9,
        paddingVertical: 7,
        borderRadius: 7.5,
        minWidth: 60,
        position: 'relative',
        shadowColor: 'rgba(0, 0, 0, 0.13)',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 1,
        shadowRadius: 0.5,
        elevation: 1,
    },
    bubbleUser: { backgroundColor: isDark ? '#005C4B' : '#DCF8C6' },
    bubbleBot: { backgroundColor: isDark ? colors.surfaceElevated : '#FFFFFF' },
    bubbleText: {
        fontSize: 16,
        lineHeight: 21,
        color: isDark ? colors.textPrimary : '#000000',
    },
    openProductButton: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 8,
        paddingTop: 8,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: isDark ? colors.border : '#E0E0E0',
    },
    openProductButtonText: {
        flex: 1,
        marginLeft: 6,
        fontSize: 14,
        fontWeight: '600',
        color: colors.primary,
    },

    ownTailContainer: {
        position: 'absolute',
        top: 0,
        right: -6,
        width: 20,
        height: 20,
        overflow: 'hidden',
    },
    ownTailTriangle: {
        position: 'absolute',
        bottom: 0,
        right: 0,
        width: 0,
        height: 0,
        borderLeftWidth: 10,
        borderRightWidth: 10,
        borderBottomWidth: 10,
        borderTopWidth: 10,
        borderLeftColor: 'transparent',
        borderRightColor: 'transparent',
        borderBottomColor: isDark ? '#005C4B' : '#DCF8C6',
        borderTopColor: 'transparent',
        transform: [{ rotate: '180deg' }],
    },
    otherTailContainer: {
        position: 'absolute',
        top: 0,
        left: -3,
        width: 20,
        height: 20,
        overflow: 'hidden',
    },
    otherTailTriangle: {
        position: 'absolute',
        bottom: 0,
        left: -1,
        width: 0,
        height: 0,
        borderLeftWidth: 10,
        borderRightWidth: 10,
        borderBottomWidth: 10,
        borderTopWidth: 10,
        borderLeftColor: 'transparent',
        borderRightColor: 'transparent',
        borderBottomColor: isDark ? colors.surfaceElevated : '#FFFFFF',
        borderTopColor: 'transparent',
        transform: [{ rotate: '180deg' }],
    },

    productBubble: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingVertical: 8,
        minWidth: 220,
    },
    productImage: {
        width: 54,
        height: 54,
        borderRadius: 8,
        marginRight: 10,
        backgroundColor: isDark ? colors.surface : '#EFEFEF',
    },
    productImagePlaceholder: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    productInfo: {
        flex: 1,
        justifyContent: 'center',
    },
    productName: {
        fontSize: 15,
        fontWeight: '600',
        color: isDark ? colors.textPrimary : '#000000',
        marginBottom: 2,
    },
    productPrice: {
        fontSize: 14,
        color: isDark ? colors.textSecondary : '#444444',
    },
    orderOpenHint: {
        marginTop: 4,
        fontSize: 13,
        fontWeight: '600',
        color: colors.primary,
    },

    attachmentChip: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: isDark ? colors.surfaceElevated : '#F0F2F5',
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 8,
        marginHorizontal: 12,
        marginBottom: 8,
        borderLeftWidth: 3,
        borderLeftColor: colors.primary,
    },
    attachmentImage: {
        width: 38,
        height: 38,
        borderRadius: 6,
        marginRight: 10,
        backgroundColor: isDark ? colors.surface : '#E4E4E4',
    },
    attachmentInfo: {
        flex: 1,
    },
    attachmentLabel: {
        fontSize: 12,
        color: colors.primary,
        fontWeight: '600',
    },
    attachmentName: {
        fontSize: 14,
        color: colors.textPrimary,
    },
    attachmentRemove: {
        padding: 4,
        marginLeft: 6,
    },

    escalateButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: 'center',
        backgroundColor: colors.primary,
        paddingHorizontal: 18,
        paddingVertical: 10,
        borderRadius: 20,
        marginBottom: 8,
    },
    escalateText: {
        color: '#fff',
        fontSize: 15,
        fontWeight: '600',
        marginLeft: 8,
    },

    inputBar: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: colors.divider,
        backgroundColor: colors.surface,
    },
    input: {
        flex: 1,
        maxHeight: 120,
        minHeight: 40,
        paddingHorizontal: 14,
        paddingTop: 10,
        paddingBottom: 10,
        backgroundColor: isDark ? colors.surfaceElevated : colors.surfaceSecondary,
        borderRadius: 20,
        fontSize: 16,
        color: colors.textPrimary,
    },
    sendButton: {
        marginLeft: 8,
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sendButtonDisabled: { opacity: 0.5 },
});
