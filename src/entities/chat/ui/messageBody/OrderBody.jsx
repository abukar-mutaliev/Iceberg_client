import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import { formatAmount } from '@shared/lib/orderUtils';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';
import { Avatar, StatusTicks, MessageTimeFooter, BubbleContainer } from './chrome';

export const OrderMessage = ({
    order,
    orderId,
    isOwn,
    time,
    status,
    onOpenOrder,
    avatarUri,
    showAvatar,
    isSelectionMode,
    isSelected,
    isPressed = false,
    isContextMenuActive,
    canDelete,
    onToggleSelection,
    onLongPress,
    onPress,
    onAvatarPress,
    replyTo,
    onReplyPress,
    onReply,
    currentUserId,
    message,
    onAddReaction,
    showSenderName = false,
    senderName = null,
    senderId = null,
    senderNameColor = '#667781',
    onSenderNamePress = null,
    isForwarded = false
}) => {
    const styles = useMessageStyles();
    const finalOrderId = orderId || order?.orderId || order?.id;
    const title = order?.orderNumber ? `Заказ ${order.orderNumber}` : 'Заказ';
    const statusLabel = order?.statusLabel || order?.status || '';
    const amountLabel = order?.totalAmount != null ? formatAmount(order.totalAmount) : '';
    const itemsCount = Number(order?.itemsCount);
    const itemsLabel = Number.isFinite(itemsCount) && itemsCount > 0
        ? `${itemsCount} поз.`
        : '';

    return (
        <>
            <BubbleContainer
                isOwn={isOwn}
                time={time}
                status={status}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                text={''}
                hasImage={false}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                isPressed={isPressed}
                isContextMenuActive={isContextMenuActive}
                canDelete={canDelete}
                onToggleSelection={onToggleSelection}
                onLongPress={onLongPress}
                onPress={onPress}
                onAvatarPress={onAvatarPress}
                replyTo={replyTo}
                onReplyPress={onReplyPress}
                onReply={onReply}
                currentUserId={currentUserId}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            >
                <TouchableOpacity
                    style={styles.orderCard}
                    activeOpacity={0.8}
                    onPress={() => {
                        if (finalOrderId && onOpenOrder) {
                            onOpenOrder(finalOrderId);
                        }
                    }}
                >
                    <View style={styles.orderCardHeader}>
                        <Ionicons name="receipt-outline" size={18} color={styles.orderCardTitle.color} />
                        <Text style={styles.orderCardTitle} numberOfLines={1}>{title}</Text>
                    </View>
                    {!!statusLabel && (
                        <Text style={styles.orderCardStatus} numberOfLines={1}>{statusLabel}</Text>
                    )}
                    <Text style={styles.orderCardMeta} numberOfLines={1}>
                        {[amountLabel, itemsLabel].filter(Boolean).join(' · ')}
                    </Text>
                    <Text style={styles.orderCardHint}>Открыть заказ</Text>
                </TouchableOpacity>
            </BubbleContainer>
            {message?.reactions && message.reactions.length > 0 && (
                <View style={[styles.reactionsWrapper, isOwn ? styles.reactionsWrapperOwn : styles.reactionsWrapperOther]}>
                    <MessageReactions
                        reactions={message.reactions}
                        currentUserId={currentUserId}
                        messageId={message.id}
                        onReactionPress={onAddReaction}
                        onReactionLongPress={onAddReaction}
                    />
                </View>
            )}
        </>
    );
};

