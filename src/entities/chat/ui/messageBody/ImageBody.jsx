import React, { useEffect, useState } from 'react';
import { View, Text, Image, TouchableOpacity } from 'react-native';
import { getImageUrl } from '@shared/api/api';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import { CachedImage } from '../CachedImage/CachedImage';
import {
    useMessageStyles,
    IMAGE_GRID_WIDTH,
    MEDIA_BUBBLE_RADIUS,
    getCachedChatImageSize,
    rememberChatImageSize,
    getFittedChatImageSize,
} from '../messageBubble.styles';
import { StatusTicks, MessageTimeFooter, BubbleContainer } from './chrome';

const resolveMeasureUri = (path) => {
    if (!path) return null;
    if (
        path.startsWith('file://')
        || path.startsWith('content://')
        || path.startsWith('ph://')
        || path.startsWith('assets-library://')
    ) {
        return path;
    }
    return getImageUrl(path) || path;
};

const readAttachmentSize = (attachment) => {
    const width = Number(attachment?.width);
    const height = Number(attachment?.height);
    if (width > 0 && height > 0) {
        return { width, height };
    }
    return getCachedChatImageSize(attachment?.path);
};

export const ImageMessage = ({
    attachments = [],
    caption,
    isOwn,
    time,
    status,
    avatarUri,
    showAvatar,
    onImagePress,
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
    showSenderName = false,
    senderName = null,
    senderId = null,
    senderNameColor = '#667781',
    onSenderNamePress = null,
    isForwarded = false
}) => {
    const styles = useMessageStyles();
    const imageCount = attachments.length;
    const hasCaption = Boolean(caption?.trim());
    const hasMediaHeader = Boolean(
        replyTo
        || isForwarded
        || (showSenderName && senderName && !isOwn)
    );
    const singleAttachment = imageCount === 1 ? attachments[0] : null;
    const [naturalSize, setNaturalSize] = useState(() => readAttachmentSize(singleAttachment));

    useEffect(() => {
        if (imageCount !== 1 || !singleAttachment?.path) {
            setNaturalSize(null);
            return undefined;
        }

        const knownSize = readAttachmentSize(singleAttachment);
        if (knownSize) {
            rememberChatImageSize(singleAttachment.path, knownSize.width, knownSize.height);
            setNaturalSize(knownSize);
            return undefined;
        }

        setNaturalSize(null);

        const measureUri = resolveMeasureUri(singleAttachment.path);
        if (!measureUri) return undefined;

        let cancelled = false;
        Image.getSize(
            measureUri,
            (width, height) => {
                if (cancelled || !width || !height) return;
                rememberChatImageSize(singleAttachment.path, width, height);
                setNaturalSize({ width, height });
            },
            () => {},
        );

        return () => {
            cancelled = true;
        };
    }, [imageCount, singleAttachment?.path, singleAttachment?.width, singleAttachment?.height]);

    const fittedSize = getFittedChatImageSize(naturalSize?.width, naturalSize?.height);
    const mediaWidth = imageCount === 1 ? fittedSize.width : IMAGE_GRID_WIDTH;

    const handleSingleImageLoad = (event) => {
        const source = event?.nativeEvent?.source;
        const width = Number(source?.width);
        const height = Number(source?.height);
        if (!singleAttachment?.path || !width || !height) return;
        rememberChatImageSize(singleAttachment.path, width, height);
        setNaturalSize((prev) => (
            prev?.width === width && prev?.height === height ? prev : { width, height }
        ));
    };
    
    // Определяем размеры сетки в зависимости от количества изображений (максимум 4)
    const getGridLayout = (count) => {
        if (count === 1) return { rows: 1, cols: 1 };
        if (count === 2) return { rows: 1, cols: 2 };
        if (count === 3) return { rows: 2, cols: 2 }; // 2 вверху, 1 внизу
        if (count >= 4) return { rows: 2, cols: 2 }; // Максимум 4 изображения в сетке
        return { rows: 2, cols: 2 };
    };
    
    const { rows, cols } = getGridLayout(imageCount);
    const containerWidth = IMAGE_GRID_WIDTH;
    const gap = 2;
    const imageSize = Math.max(1, Math.floor((containerWidth - (gap * (cols - 1))) / cols));
    const topRadius = hasMediaHeader ? 0 : MEDIA_BUBBLE_RADIUS;
    const bottomRadius = hasCaption ? 0 : MEDIA_BUBBLE_RADIUS;
    // Хвостик продолжает фото, поэтому угол со стороны хвостика без скругления.
    const topLeftRadius = !hasMediaHeader && !isOwn ? 0 : topRadius;
    const topRightRadius = !hasMediaHeader && isOwn ? 0 : topRadius;
    
    // Функция для определения позиции изображения в сетке
    const getImageStyle = (index) => {
        const row = Math.floor(index / cols);
        const col = index % cols;
        const isFirstRow = row === 0;
        const isLastRow = row === rows - 1;
        const isFirstCol = col === 0;
        const isLastCol = col === cols - 1;
        
        // Для 3 изображений: первое занимает 2 колонки вверху
        if (imageCount === 3 && index === 0) {
            return {
                width: imageSize * 2 + gap,
                height: imageSize,
                marginRight: gap,
                marginBottom: gap,
                borderTopLeftRadius: topLeftRadius,
                borderTopRightRadius: topRightRadius,
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
            };
        }
        
        // Для 3 изображений: второе и третье внизу
        if (imageCount === 3 && index > 0) {
            const borderRadius = {
                borderTopLeftRadius: 0,
                borderTopRightRadius: 0,
                borderBottomLeftRadius: index === 1 ? bottomRadius : 0,
                borderBottomRightRadius: index === 2 ? bottomRadius : 0,
            };
            return {
                width: imageSize,
                height: imageSize,
                marginRight: index === 1 ? gap : 0,
                marginBottom: 0,
                ...borderRadius,
            };
        }
        
        // Для остальных случаев
        const isLastInRow = isLastCol;
        
        // Определяем скругления углов
        let borderRadius = {};
        if (isFirstRow && isFirstCol) {
            borderRadius.borderTopLeftRadius = topLeftRadius;
        }
        if (isFirstRow && isLastCol) {
            borderRadius.borderTopRightRadius = topRightRadius;
        }
        if (isLastRow && isFirstCol) {
            borderRadius.borderBottomLeftRadius = bottomRadius;
        }
        if (isLastRow && isLastCol) {
            borderRadius.borderBottomRightRadius = bottomRadius;
        }
        
        return {
            width: imageSize,
            height: imageSize,
            marginRight: isLastInRow ? 0 : gap,
            marginBottom: isLastRow ? 0 : gap,
            ...borderRadius,
        };
    };
    
    // Показываем счетчик для изображений больше 4
    const remainingCount = imageCount > 4 ? imageCount - 4 : 0;

    const tailImage = (() => {
        if (hasMediaHeader || imageCount === 0) return null;
        if (imageCount === 1) {
            return {
                uri: resolveMeasureUri(attachments[0]?.path),
                width: fittedSize.width,
                height: fittedSize.height,
            };
        }
        if (imageCount === 3) {
            return {
                uri: resolveMeasureUri(attachments[0]?.path),
                width: imageSize * 2 + gap,
                height: imageSize,
            };
        }
        const cornerIndex = isOwn ? Math.min(1, imageCount - 1) : 0;
        return {
            uri: resolveMeasureUri(attachments[cornerIndex]?.path),
            width: imageSize,
            height: imageSize,
        };
    })();

    const renderImages = () => {
        if (imageCount === 1) {
            const attachment = attachments[0];
            const singleImageRadius = {
                borderTopLeftRadius: topLeftRadius,
                borderTopRightRadius: topRightRadius,
                borderBottomLeftRadius: bottomRadius,
                borderBottomRightRadius: bottomRadius,
            };

            return (
                <TouchableOpacity
                    onPress={() => onImagePress?.(attachment.path)}
                    activeOpacity={0.8}
                    style={[
                        styles.singleImageWrapper,
                        singleImageRadius,
                        { width: fittedSize.width, height: fittedSize.height },
                    ]}
                >
                    <CachedImage
                        source={{uri: attachment.path}}
                        style={[styles.messageImage, styles.singleMessageImage, singleImageRadius]}
                        resizeMode="cover"
                        onLoad={handleSingleImageLoad}
                    />
                </TouchableOpacity>
            );
        }

        return (
            <View style={styles.imageGrid}>
                {attachments.slice(0, 4).map((attachment, index) => {
                    const imageStyle = getImageStyle(index);
                    const { borderTopLeftRadius, borderTopRightRadius, borderBottomLeftRadius, borderBottomRightRadius, ...containerStyle } = imageStyle;
                    return (
                        <TouchableOpacity
                            key={attachment.id || index}
                            onPress={() => onImagePress?.(attachment.path)}
                            activeOpacity={0.8}
                            style={[styles.imageWrapper, containerStyle]}
                        >
                            <CachedImage
                                source={{uri: attachment.path}}
                                style={[
                                    styles.messageImage,
                                    {
                                        width: imageStyle.width,
                                        height: imageStyle.height,
                                        borderTopLeftRadius: borderTopLeftRadius || 0,
                                        borderTopRightRadius: borderTopRightRadius || 0,
                                        borderBottomLeftRadius: borderBottomLeftRadius || 0,
                                        borderBottomRightRadius: borderBottomRightRadius || 0,
                                    }
                                ]}
                                resizeMode="cover"
                            />
                            {index === 3 && remainingCount > 0 && (
                                <View style={styles.imageOverlay}>
                                    <Text style={styles.imageOverlayText}>+{remainingCount}</Text>
                                </View>
                            )}
                        </TouchableOpacity>
                    );
                })}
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
                text=""
                hasImage={true}
                suppressFooter={true}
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
                contentWidth={mediaWidth}
                tailImage={tailImage}
            >
                <View
                    style={[
                        styles.imageContainer,
                        {
                            width: mediaWidth,
                            borderTopLeftRadius: topLeftRadius,
                            borderTopRightRadius: topRightRadius,
                            borderBottomLeftRadius: hasCaption ? MEDIA_BUBBLE_RADIUS : bottomRadius,
                            borderBottomRightRadius: hasCaption ? MEDIA_BUBBLE_RADIUS : bottomRadius,
                        },
                    ]}
                >
                    <View style={[styles.imageGridWrapper, { width: mediaWidth }]}>
                        {renderImages()}
                        {!hasCaption && time && (
                            <View style={styles.imageTimeOverlay} pointerEvents="none">
                                <Text style={[styles.timestamp, styles.imageOverlayTimestamp]}>{time}</Text>
                                {isOwn && <StatusTicks status={status} overlay/>}
                            </View>
                        )}
                    </View>
                    {hasCaption && (
                        <>
                            <View style={styles.imageCaptionContainer}>
                                <Text style={styles.messageText}>{caption}</Text>
                            </View>
                            <MessageTimeFooter
                                time={time}
                                status={status}
                                isOwn={isOwn}
                                style={styles.imageMessageFooter}
                            />
                        </>
                    )}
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
