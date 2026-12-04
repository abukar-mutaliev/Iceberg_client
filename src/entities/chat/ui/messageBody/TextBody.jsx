import React, { memo, useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';
import { Avatar, StatusTicks, MessageTimeFooter, BubbleContainer } from './chrome';

export const TextMessage = ({
    text,
    isOwn,
    time,
    status,
    avatarUri,
    showAvatar,
    isSelectionMode,
    isSelected,
    isHighlighted,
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
    onRemoveReaction,
    onShowReactionPicker,
    showSenderName = false,
    senderName = null,
    senderId = null,
    senderNameColor = '#667781',
    onSenderNamePress = null,
    isForwarded = false
}) => {
    const styles = useMessageStyles();
    const MAX_TEXT_LENGTH = 1000;
    
    // ИСПРАВЛЕНИЕ: используем только id сообщения для ключа
    const messageId = message?.id || 'unknown';
    
    // Локальное состояние для раскрытия текста
    const [isExpanded, setIsExpanded] = useState(false);
    
    // ИСПРАВЛЕНИЕ: проверяем нужна ли кнопка на основе длины текста
    const needsExpandButton = text && text.length > MAX_TEXT_LENGTH;
    
    // ИСПРАВЛЕНИЕ: сбрасываем состояние только при смене сообщения
    useEffect(() => {
        setIsExpanded(false);
    }, [messageId]);

    const handleExpandPress = useCallback((e) => {
        if (e && e.stopPropagation) {
            e.stopPropagation();
        }
        setIsExpanded(true);
    }, []);

    const renderTextContent = () => {
        // Если текст короткий или уже раскрыт - показываем полностью
        if (!needsExpandButton || isExpanded) {
            return <Text style={styles.messageText}>{text}</Text>;
        }

        // Обрезаем текст и показываем кнопку
        const truncatedText = text.substring(0, MAX_TEXT_LENGTH);
        
        return (
            <View>
                <Text style={styles.messageText}>
                    {truncatedText}
                    {!isExpanded && '...'}
                </Text>
                {!isExpanded && (
                    <TouchableOpacity
                        onPress={handleExpandPress}
                        activeOpacity={0.7}
                        style={styles.expandButton}
                        hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
                    >
                        <Text style={styles.expandButtonText}>Далее</Text>
                    </TouchableOpacity>
                )}
            </View>
        );
    };

    return (
        <>
            <BubbleContainer
                isOwn={isOwn}
                time={time}
                status={status}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                text={text}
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
                {renderTextContent()}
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

// ============= ОСТАЛЬНЫЕ КОМПОНЕНТЫ СООБЩЕНИЙ =============

// Фиксированная ширина блока изображений: процентные ширины внутри
// пузырька с автоподбором размера дают непредсказуемый layout (переполнение
// экрана, съезжающий текст), поэтому считаем ширину от экрана один раз.
