import React from 'react';
import { View } from 'react-native';
import { CachedVoice } from '../CachedVoice';
import { MessageErrorActions } from '../MessageErrorActions';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import { BubbleContainer } from './chrome';
import { TextMessage } from './TextBody';

export const VoiceBody = ({
    message,
    isOwn,
    time,
    status,
    avatarUri,
    showAvatar,
    isSelectionMode,
    isSelected,
    isHighlighted,
    isPressed,
    isContextMenuActive,
    hasContextMenu,
    canDelete,
    onToggleSelection,
    onLongPress,
    onPress,
    onAvatarPress,
    onReplyPress,
    onReply,
    currentUserId,
    showSenderName,
    senderName,
    senderId,
    senderNameColor,
    onSenderNamePress,
    isForwarded,
    onAddReaction,
    onRetryMessage,
    onCancelMessage,
    isRetrying,
    styles,
}) => {
    const voiceAttachment = message?.attachments?.find(att => att.type === 'VOICE');

    if (!voiceAttachment) {
        return (
            <TextMessage
                text="[Голосовое сообщение недоступно]"
                isOwn={isOwn}
                time={time}
                status={status}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                isHighlighted={isHighlighted}
                isPressed={isPressed}
                isContextMenuActive={isContextMenuActive}
                hasContextMenu={hasContextMenu}
                canDelete={canDelete}
                onToggleSelection={onToggleSelection}
                onLongPress={onLongPress}
                onPress={onPress}
                onAvatarPress={onAvatarPress}
                replyTo={message.replyTo}
                onReplyPress={onReplyPress}
                onReply={() => onReply?.(message)}
                currentUserId={currentUserId}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            />
        );
    }

    return (
        <>
            <BubbleContainer
                isOwn={isOwn}
                time={''}
                status={''}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                text={''}
                hasImage={false}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                isHighlighted={isHighlighted}
                isPressed={isPressed}
                isContextMenuActive={isContextMenuActive}
                hasContextMenu={hasContextMenu}
                canDelete={canDelete}
                onToggleSelection={onToggleSelection}
                onLongPress={onLongPress}
                onPress={onPress}
                onAvatarPress={onAvatarPress}
                replyTo={message.replyTo}
                onReplyPress={onReplyPress}
                onReply={() => onReply?.(message)}
                currentUserId={currentUserId}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            >
                <CachedVoice
                    messageId={message.id}
                    attachment={voiceAttachment}
                    isOwnMessage={isOwn}
                    time={time}
                    status={status}
                />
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

            {isOwn && message.status === 'FAILED' && message.isRetryable && (
                <MessageErrorActions
                    message={message}
                    onRetry={() => onRetryMessage?.(message)}
                    onCancel={() => onCancelMessage?.(message)}
                    isRetrying={isRetrying}
                />
            )}
        </>
    );
};
