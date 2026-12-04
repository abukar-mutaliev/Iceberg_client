import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import { CachedImage } from '../CachedImage/CachedImage';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';
import { Avatar, StatusTicks, MessageTimeFooter, BubbleContainer } from './chrome';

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
                borderTopLeftRadius: 13,
                borderTopRightRadius: 13,
                borderBottomLeftRadius: 0,
                borderBottomRightRadius: 0,
            };
        }
        
        // Для 3 изображений: второе и третье внизу
        if (imageCount === 3 && index > 0) {
            const borderRadius = {
                borderTopLeftRadius: 0,
                borderTopRightRadius: 0,
                borderBottomLeftRadius: hasCaption ? 0 : (index === 1 ? 0 : 13),
                borderBottomRightRadius: hasCaption ? 0 : (index === 2 ? 13 : 0),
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
            borderRadius.borderTopLeftRadius = 13;
        }
        if (isFirstRow && isLastCol) {
            borderRadius.borderTopRightRadius = 13;
        }
        if (isLastRow && isFirstCol) {
            borderRadius.borderBottomLeftRadius = hasCaption ? 0 : 13;
        }
        if (isLastRow && isLastCol) {
            borderRadius.borderBottomRightRadius = hasCaption ? 0 : 13;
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

    const renderImages = () => {
        if (imageCount === 1) {
            const attachment = attachments[0];
            const singleImageRadius = {
                borderTopLeftRadius: 13,
                borderTopRightRadius: 13,
                borderBottomLeftRadius: hasCaption ? 0 : 13,
                borderBottomRightRadius: hasCaption ? 0 : 13,
            };

            return (
                <TouchableOpacity
                    onPress={() => onImagePress?.(attachment.path)}
                    activeOpacity={0.8}
                    style={[styles.singleImageWrapper, singleImageRadius]}
                >
                    <CachedImage
                        source={{uri: attachment.path}}
                        style={[styles.messageImage, styles.singleMessageImage, singleImageRadius]}
                        resizeMode="cover"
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
            >
                <View style={styles.imageContainer}>
                    <View style={styles.imageGridWrapper}>
                        {renderImages()}
                        {!hasCaption && time && (
                            <View style={styles.imageTimeOverlay} pointerEvents="none">
                                <Text style={[styles.timestamp, styles.imageOverlayTimestamp]}>{time}</Text>
                                {isOwn && <StatusTicks status={status}/>}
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

