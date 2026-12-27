import React, { memo, useState, useCallback, useRef, useEffect, useMemo, useId } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { TouchableOpacity as GestureTouchableOpacity } from 'react-native-gesture-handler';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, Image as SvgImage, Mask, Path } from 'react-native-svg';
import { useTheme } from '@shared/theme/ThemeProvider';
import { ReplyPreview } from '../ReplyPreview';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';

const TAIL_WIDTH = 8;
const TAIL_HEIGHT = 12;
const OUTGOING_TAIL_PATH = 'M0 0H7.62C7.94 0 8 0.12 8 0.42C8 1.62 7.78 2.78 7.05 4.05C5.55 6.55 2.65 9.15 0 12V0Z';
const INCOMING_TAIL_PATH = 'M8 0H0.38C0.06 0 0 0.12 0 0.42C0 1.62 0.22 2.78 0.95 4.05C2.45 6.55 5.35 9.15 8 12V0Z';

const BubbleTail = memo(({ isOwn, fill, image }) => {
    const styles = useMessageStyles();
    const maskId = `bubbleTail${String(useId()).replace(/[^a-zA-Z0-9]/g, '')}`;
    const path = isOwn ? OUTGOING_TAIL_PATH : INCOMING_TAIL_PATH;
    const imageUri = image?.uri;
    const imageWidth = Number(image?.width) || 0;
    const imageHeight = Number(image?.height) || 0;
    const showImageTail = Boolean(imageUri && imageWidth > 0 && imageHeight > 0);

    return (
        <View
            pointerEvents="none"
            style={[styles.tailContainer, isOwn ? styles.ownTailContainer : styles.otherTailContainer]}
        >
            <Svg width={TAIL_WIDTH} height={TAIL_HEIGHT} viewBox={`0 0 ${TAIL_WIDTH} ${TAIL_HEIGHT}`}>
                <Defs>
                    <Mask id={maskId}>
                        <Path d={path} fill="#FFFFFF"/>
                    </Mask>
                </Defs>
                <Path d={path} fill={fill}/>
                {showImageTail && (
                    <SvgImage
                        href={{ uri: imageUri }}
                        x={isOwn ? TAIL_WIDTH - imageWidth : 0}
                        y={0}
                        width={imageWidth}
                        height={imageHeight}
                        preserveAspectRatio="xMidYMid slice"
                        mask={`url(#${maskId})`}
                    />
                )}
            </Svg>
        </View>
    );
});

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

export const StatusTicks = memo(({status, overlay = false, light = false}) => {
    const styles = useMessageStyles();
    const overlayTick = overlay || light ? (light ? styles.tickLight : styles.tickOverlay) : null;
    const overlayRead = overlay ? styles.tickOverlayRead : (light ? styles.tickLight : null);

    if (status === 'SENDING') {
        return (
            <View style={styles.ticksContainer}>
                <Text style={[styles.tick, styles.tickSending, overlayTick]}>✓</Text>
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
                <Text style={[styles.tick, styles.tickRead, overlayRead]}>✓</Text>
                <Text style={[styles.tick, styles.tickRead, styles.secondTick, overlayRead]}>✓</Text>
            </View>
        );
    }
    
    if (status === 'DELIVERED') {
        return (
            <View style={styles.ticksContainer}>
                <Text style={[styles.tick, overlayTick]}>✓</Text>
                <Text style={[styles.tick, styles.secondTick, overlayTick]}>✓</Text>
            </View>
        );
    }
    
    if (status === 'SENT') {
        return (
            <View style={styles.ticksContainer}>
                <Text style={[styles.tick, overlayTick]}>✓</Text>
                <Text style={[styles.tick, styles.secondTick, overlayTick]}>✓</Text>
            </View>
        );
    }

    return (
        <View style={styles.ticksContainer}>
            <Text style={[styles.tick, overlayTick]}>✓</Text>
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
    contentWidth = null,
    tailImage = null,
    compactMedia = false,
    bareMedia = false
}) => {
    const styles = useMessageStyles();
    const mutedIconColor = useMutedIconColor();
    const { colors, isDark } = useTheme();
    const containerRef = useRef(null);
    const tailFill = (() => {
        if (isHighlighted) return isDark ? '#3D3820' : '#FFF9C4';
        if (isPressed && !isSelectionMode) {
            if (isOwn) return isDark ? '#004A3C' : '#C8E6A0';
            return isDark ? colors.border : '#E8E8E8';
        }
        if (isOwn) return isDark ? '#005C4B' : '#DCF8C6';
        return isDark ? colors.surfaceElevated : '#FFFFFF';
    })();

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
    const hasMediaHeader = Boolean(
        hasImage && (
            replyTo
            || isForwarded
            || (showSenderName && senderName && !isOwn)
        )
    );

    const mediaHeader = hasMediaHeader ? (
        <View style={styles.mediaHeader}>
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
        </View>
    ) : null;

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
                {bareMedia ? (
                    <>
                        {hasMediaHeader ? (
                            <>
                                <View
                                    style={[
                                        styles.bubble,
                                        isOwn ? styles.ownBubble : styles.otherBubble,
                                        styles.noteHeaderBubble,
                                        isOwn ? styles.ownBubbleTailSide : styles.otherBubbleTailSide,
                                        isHighlighted && styles.highlightedBubble,
                                        isPressed && !isSelectionMode && (isOwn ? styles.pressedBubbleInnerOwn : styles.pressedBubbleInnerOther)
                                    ]}
                                >
                                    {mediaHeader}
                                </View>
                                <BubbleTail
                                    isOwn={isOwn}
                                    fill={tailFill}
                                />
                            </>
                        ) : null}
                        <View style={styles.bareMediaBody}>
                            {children}
                        </View>
                    </>
                ) : (
                    <>
                        <View
                            style={[
                                styles.bubble,
                                isOwn ? styles.ownBubble : styles.otherBubble,
                                hasImage && styles.mediaBubble,
                                compactMedia && styles.videoBubble,
                                isOwn ? styles.ownBubbleTailSide : styles.otherBubbleTailSide,
                                isHighlighted && styles.highlightedBubble,
                                isPressed && !isSelectionMode && (isOwn ? styles.pressedBubbleInnerOwn : styles.pressedBubbleInnerOther)
                            ]}
                        >
                            <View
                                style={[
                                    hasImage ? styles.mediaMessageContent : styles.messageContent,
                                    hasImage && contentWidth ? { width: contentWidth } : null,
                                ]}
                            >
                                {mediaHeader}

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
                        </View>
                        <BubbleTail
                            isOwn={isOwn}
                            fill={tailFill}
                            image={hasImage && !hasMediaHeader ? tailImage : null}
                        />
                    </>
                )}
            </View>
            </TouchableOpacity>
        </View>
    );
};

// ============= КОМПОНЕНТ ТЕКСТОВОГО СООБЩЕНИЯ =============

