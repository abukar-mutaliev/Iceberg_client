import React, { memo, useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { TouchableOpacity as GestureTouchableOpacity } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import { ReplyPreview } from '../ReplyPreview';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';

export const Avatar = ({uri, onPress}) => {
    const styles = useMessageStyles();
    const imageSource = uri ? {uri} : null;
    const content = imageSource ? (
        <Image source={imageSource} style={styles.avatarImage} resizeMode="cover"/>
    ) : (
        <View style={styles.avatarPlaceholder}>
            <Text style={styles.avatarPlaceholderText}>👤</Text>
        </View>
    );

    if (!onPress) {
        return <View style={styles.avatar}>{content}</View>;
    }

    return (
        <GestureTouchableOpacity
            style={styles.avatar}
            onPress={onPress}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
            {content}
        </GestureTouchableOpacity>
    );
};

export const StatusTicks = memo(({status, light = false}) => {
    const styles = useMessageStyles();
    const tickStyle = light ? styles.tickLight : null;
    if (status === 'SENDING') {
        return (
            <View style={styles.ticksContainer}>
                <Text style={[styles.tick, styles.tickSending, tickStyle]}>✓</Text>
            </View>
        );
    }
    
    if (status === 'FAILED') {
        return (
            <View style={styles.ticksContainer}>
                <Text style={[styles.tick, styles.tickFailed]}>❌</Text>
            </View>
        );
    }
    
    if (status === 'read' || status === 'READ') {
        return (
            <View style={styles.ticksContainer}>
                <Text style={[styles.tick, styles.tickRead]}>✓</Text>
                <Text style={[styles.tick, styles.tickRead, styles.secondTick]}>✓</Text>
            </View>
        );
    }
    
    if (status === 'DELIVERED') {
        return (
            <View style={styles.ticksContainer}>
                <Text style={[styles.tick, tickStyle]}>✓</Text>
                <Text style={[styles.tick, styles.secondTick, tickStyle]}>✓</Text>
            </View>
        );
    }
    
    if (status === 'SENT') {
        return (
            <View style={styles.ticksContainer}>
                <Text style={[styles.tick, tickStyle]}>✓</Text>
                <Text style={[styles.tick, styles.secondTick, tickStyle]}>✓</Text>
            </View>
        );
    }

    return (
        <View style={styles.ticksContainer}>
            <Text style={[styles.tick, tickStyle]}>✓</Text>
        </View>
    );
});

export const MessageTimeFooter = memo(({time, status, isOwn, style}) => {
    const styles = useMessageStyles();
    if (!time) return null;

    return (
        <View style={[styles.messageFooter, style]}>
            <Text style={styles.timestamp}>{time}</Text>
            {isOwn && <StatusTicks status={status}/>}
        </View>
    );
});

// ============= КОМПОНЕНТ ОПРОСА =============


export const BubbleContainer = ({
    isOwn,
    showAvatar,
    avatarUri,
    children,
    status,
    time,
    text,
    hasImage,
    isSelectionMode = false,
    isSelected = false,
    isHighlighted = false,
    isPressed = false,
    isContextMenuActive = false,
    hasContextMenu = false,
    canDelete = false,
    onToggleSelection,
    onLongPress,
    onPress,
    onAvatarPress,
    replyTo,
    onReplyPress,
    onReply,
    currentUserId,
    showSenderName = false,
    senderName = null,
    senderId = null,
    senderNameColor = '#667781',
    onSenderNamePress = null,
    isForwarded = false,
    participantsById = null,
    participants = null,
    suppressFooter = false,
    compactMedia = false
}) => {
    const styles = useMessageStyles();
    const mutedIconColor = useMutedIconColor();
    const containerRef = useRef(null);

    const handleLongPress = useCallback(() => {
        if (onLongPress && containerRef.current) {
            containerRef.current.measureInWindow((x, y, width, height) => {
                onLongPress({ x: x + width / 2, y: y + height / 2 });
            });
        } else if (onLongPress) {
            onLongPress();
        }
    }, [onLongPress]);

    const handlePress = useCallback(() => {
        if (isSelectionMode && onToggleSelection) {
            onToggleSelection();
        } else if (onPress && !isSelectionMode) {
            onPress();
        }
    }, [onToggleSelection, onPress, isSelectionMode]);

    // Для голосовых сообщений отключаем перехват нажатий в BubbleContainer
    const isVoiceMessage = text === '' && !hasImage && !replyTo;
    const canPress = isSelectionMode || (hasContextMenu && !isVoiceMessage) || (onPress && !isSelectionMode);

    const handleAvatarPressInternal = useCallback(() => {
        if (onAvatarPress && !isSelectionMode) {
            onAvatarPress(senderId);
        }
    }, [onAvatarPress, isSelectionMode, senderId]);

    return (
        <View
            style={[
                styles.messageContainer,
                isOwn ? styles.ownMessageContainer : styles.otherMessageContainer,
                isSelectionMode && isSelected && styles.selectedMessageContainer,
                !isSelectionMode && isContextMenuActive && (isOwn ? styles.contextMenuActiveContainerOwn : styles.contextMenuActiveContainerOther),
                isPressed && !isSelectionMode && (isOwn ? styles.pressedBubbleOwn : styles.pressedBubbleOther)
            ]}
        >
            {isSelectionMode && isSelected && (
                <View
                    pointerEvents="none"
                    style={styles.selectedMessageBackground}
                />
            )}

            {!isOwn && showAvatar && (
                <View style={styles.avatarContainer}>
                    <Avatar
                        uri={avatarUri}
                        onPress={onAvatarPress ? handleAvatarPressInternal : undefined}
                    />
                </View>
            )}

            {!isOwn && !showAvatar && <View style={styles.avatarSpacer}/>}

            <TouchableOpacity
                ref={containerRef}
                style={[
                    styles.bubblePressArea,
                    isOwn && styles.ownBubblePressArea,
                ]}
                onLongPress={handleLongPress}
                delayLongPress={150}
                onPress={canPress ? handlePress : undefined}
                activeOpacity={canPress ? 0.7 : 1}
                disabled={false}
            >
            <View style={[styles.bubbleWrapper, isOwn && styles.ownBubbleWrapper]}>
                    <View
                    style={[
                        styles.bubble, 
                        isOwn ? styles.ownBubble : styles.otherBubble,
                        hasImage && styles.mediaBubble,
                        compactMedia && styles.videoBubble,
                        isHighlighted && styles.highlightedBubble,
                        isPressed && !isSelectionMode && (isOwn ? styles.pressedBubbleInnerOwn : styles.pressedBubbleInnerOther)
                    ]}
                >
                    <View style={styles.messageContent}>
                        {showSenderName && senderName && !isOwn && senderId && onSenderNamePress && (
                            <TouchableOpacity
                                onPress={() => onSenderNamePress(senderId)}
                                activeOpacity={0.7}
                            >
                                <Text style={[styles.senderName, { color: senderNameColor }]} numberOfLines={1}>
                                    {senderName}
                                </Text>
                            </TouchableOpacity>
                        )}
                        {showSenderName && senderName && !isOwn && (!senderId || !onSenderNamePress) && (
                            <Text style={[styles.senderName, { color: senderNameColor }]} numberOfLines={1}>
                                {senderName}
                            </Text>
                        )}
                        
                        {isForwarded && (
                            <View style={styles.forwardedLabel}>
                                <Ionicons name="arrow-redo" size={14} color={mutedIconColor} />
                                <Text style={styles.forwardedLabelText}>Переслано</Text>
                            </View>
                        )}
                        
                        {replyTo && (
                                <ReplyPreview
                                replyTo={replyTo}
                                onPress={() => onReplyPress?.(replyTo)}
                                isInMessage={true}
                                currentUserId={currentUserId}
                                participantsById={participantsById}
                                participants={participants}
                            />
                        )}
                        
                        {suppressFooter ? (
                            children
                        ) : (
                            <>
                                <View style={styles.textContainer}>
                                    {children}
                                </View>
                                {time && (
                                    <MessageTimeFooter
                                        time={time}
                                        status={status}
                                        isOwn={isOwn}
                                    />
                                )}
                            </>
                        )}
                    </View>

                    {isOwn ? (
                        <View style={styles.ownTailContainer}>
                            <View style={styles.ownTailTriangle}/>
                        </View>
                    ) : (
                        <View style={styles.otherTailContainer}>
                            <View style={styles.otherTailTriangle}/>
                        </View>
                    )}
                </View>
            </View>
            </TouchableOpacity>
        </View>
    );
};

// ============= КОМПОНЕНТ ТЕКСТОВОГО СООБЩЕНИЯ =============

