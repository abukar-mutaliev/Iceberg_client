import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { StopCard } from '@entities/stop/ui/StopCard';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';
import { Avatar, StatusTicks, MessageTimeFooter, BubbleContainer } from './chrome';

export const StopMessage = ({
    stop,
    stopId,
    isOwn,
    time,
    status,
    onOpenStop,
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
    onContactDriver,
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
    const transformedStop = {
        stopId: stop.stopId || stop.id || stopId,
        address: stop.address,
        startTime: stop.startTime,
        endTime: stop.endTime,
        photo: stop.photo || null, // Убеждаемся, что photo передается
        mapLocation: stop.mapLocation,
        description: stop.description,
        truckModel: stop.truckModel,
        truckNumber: stop.truckNumber,
        district: stop.district,
        // Добавляем данные о водителе
        driver: stop.driver,
        driverName: stop.driverName || stop.driver?.name,
        driverPhone: stop.driverPhone || stop.driver?.phone,
        driverUserId: stop.driverUserId || stop.driver?.userId
    };

    // Используем stopId из transformedStop для навигации
    const finalStopId = transformedStop.stopId || stopId;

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
                <View style={styles.stopCardContainer}>
                    <StopCard
                        stop={transformedStop}
                        onPress={() => {
                            if (finalStopId && onOpenStop) {
                                onOpenStop(finalStopId);
                            }
                        }}
                        width={250}
                        compact={true}
                        showContactButton={!isOwn}
                        onContactDriver={onContactDriver}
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

