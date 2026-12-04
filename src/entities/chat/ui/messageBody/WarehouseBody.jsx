import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { WarehouseCard } from '@entities/warehouse/ui/WarehouseCard';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';
import { Avatar, StatusTicks, MessageTimeFooter, BubbleContainer } from './chrome';

export const WarehouseMessage = ({
    warehouse,
    warehouseId,
    isOwn,
    time,
    status,
    onOpenWarehouse,
    avatarUri,
    showAvatar,
    isSelectionMode,
    isSelected,
    isPressed = false,
    isContextMenuActive,
    hasContextMenu,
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
    // Преобразуем данные склада в нужный формат
    const transformedWarehouse = {
        id: warehouse.id || warehouseId || warehouse.warehouseId,
        name: warehouse.name || 'Склад',
        address: warehouse.address || '',
        district: warehouse.district || null,
        image: warehouse.image || null,
        isActive: warehouse.isActive !== false,
        maxDeliveryRadius: warehouse.maxDeliveryRadius,
        latitude: warehouse.latitude,
        longitude: warehouse.longitude,
        workingHours: warehouse.workingHours || null,
        autoManageStatus: warehouse.autoManageStatus || false
    };

    const finalWarehouseId = transformedWarehouse.id || warehouseId;

    if (__DEV__) {
        console.log('[WarehouseMessage] Warehouse image source', {
            warehouseId: finalWarehouseId,
            rawWarehouseImage: warehouse.image,
            transformedImage: transformedWarehouse.image,
            messageId: message?.id,
        });
    }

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
                <View style={styles.warehouseCardContainer}>
                    <WarehouseCard
                        warehouse={transformedWarehouse}
                        onPress={() => {
                            console.log('🔵 WarehouseMessage: onPress called', {
                                finalWarehouseId,
                                hasOnOpenWarehouse: !!onOpenWarehouse,
                                warehouse: transformedWarehouse
                            });
                            if (finalWarehouseId && onOpenWarehouse) {
                                onOpenWarehouse(finalWarehouseId);
                            } else {
                                console.warn('⚠️ WarehouseMessage: Cannot navigate', {
                                    hasId: !!finalWarehouseId,
                                    hasHandler: !!onOpenWarehouse
                                });
                            }
                        }}
                        width={250}
                        compact={true}
                    />
                </View>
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

