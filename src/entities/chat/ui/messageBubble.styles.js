import { useMemo } from 'react';
import { StyleSheet, Dimensions } from 'react-native';
import { useTheme } from '@shared/theme/ThemeProvider';


// Максимальная ширина текстового пузырька в px (не % — иначе Yoga ломает перенос).
export const getBubbleMaxWidth = () => Math.floor(Dimensions.get('window').width * 0.75);
export const getBubbleContentMaxWidth = () => getBubbleMaxWidth() - 14;

// Фото без рамки занимает ту же ширину, что и текстовый пузырёк.
export const IMAGE_GRID_WIDTH = getBubbleMaxWidth();
export const MEDIA_BUBBLE_RADIUS = 16;

const imageSizeCache = new Map();

export const rememberChatImageSize = (uri, width, height) => {
    if (!uri || !width || !height) return;
    imageSizeCache.set(uri, { width, height });
};

export const getCachedChatImageSize = (uri) => (uri ? imageSizeCache.get(uri) || null : null);

// Пузырёк подстраивается под пропорции фото и не выходит за лимиты экрана.
export const getFittedChatImageSize = (srcWidth, srcHeight) => {
    const screen = Dimensions.get('window');
    const maxWidth = IMAGE_GRID_WIDTH;
    const maxHeight = Math.min(
        Math.floor(screen.height * 0.72),
        Math.floor(maxWidth * 1.7),
    );
    const minWidth = 132;
    const minHeight = 96;

    if (!srcWidth || !srcHeight) {
        return {
            width: maxWidth,
            height: Math.round(maxWidth * 0.75),
        };
    }

    const ratio = srcWidth / srcHeight;
    let width = maxWidth;
    let height = width / ratio;

    if (height > maxHeight) {
        height = maxHeight;
        width = height * ratio;
    }

    if (width > maxWidth) {
        width = maxWidth;
        height = width / ratio;
    }

    if (width < minWidth && height <= maxHeight) {
        const scale = minWidth / width;
        width = minWidth;
        height = Math.min(maxHeight, height * scale);
    }

    if (height < minHeight && width <= maxWidth) {
        const scale = minHeight / height;
        height = minHeight;
        width = Math.min(maxWidth, width * scale);
    }

    return {
        width: Math.max(1, Math.round(width)),
        height: Math.max(1, Math.round(height)),
    };
};

const createStyles = (colors, isDark) => StyleSheet.create({
    messageContainer: {
        width: '100%',
        flexDirection: 'row',
        marginVertical: 0,
        alignItems: 'flex-start',
        marginHorizontal: -8,
        paddingHorizontal: 6,
        paddingVertical: 2,
        position: 'relative',
    },
    pollContainer: {
        padding: 8,
        paddingTop: 6,
        minWidth: 220,
        maxWidth: '100%',
    },
    pollQuestion: {
        fontSize: 15,
        fontWeight: '600',
        color: isDark ? colors.textPrimary : '#000',
        marginBottom: 10,
        lineHeight: 19,
    },
    pollHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 12,
        paddingBottom: 10,
        borderBottomWidth: 1,
        borderBottomColor: isDark ? colors.divider : '#E0E0E0',
    },
    pollHeaderIcon: {
        marginTop: 2,
    },
    pollHeaderText: {
        fontSize: 12,
        color: isDark ? colors.textSecondary : '#666',
        marginLeft: 6,
        flex: 1,
        lineHeight: 16,
    },
    pollOption: {
        backgroundColor: 'transparent',
        borderRadius: 6,
        paddingVertical: 8,
        paddingHorizontal: 10,
        marginBottom: 6,
        position: 'relative',
        overflow: 'visible',
    },
    pollOptionVoted: {
        backgroundColor: 'transparent',
    },
    pollOptionLeftBar: {
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        width: 3,
        backgroundColor: '#00C853',
        borderRadius: 1.5,
    },
    pollOptionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        zIndex: 1,
    },
    pollOptionRadio: {
        width: 18,
        height: 18,
        borderRadius: 9,
        borderWidth: 2,
        borderColor: '#8696A0',
        marginRight: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'transparent',
    },
    pollOptionRadioVoted: {
        borderColor: '#00C853',
        backgroundColor: '#00C853',
    },
    pollOptionContent: {
        flex: 1,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },
    pollOptionText: {
        flex: 1,
        fontSize: 14.5,
        color: isDark ? colors.textPrimary : '#000',
        lineHeight: 18,
    },
    pollOptionTextVoted: {
        fontWeight: '500',
        color: isDark ? colors.textPrimary : '#000',
    },
    pollOptionVoteCount: {
        fontSize: 13,
        color: isDark ? colors.textSecondary : '#8696A0',
        marginLeft: 8,
        fontWeight: '400',
    },
    pollOptionVoteCountVoted: {
        color: '#00C853',
        fontWeight: '600',
    },
    pollFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 8,
        paddingTop: 6,
    },
    pollFooterText: {
        fontSize: 12,
        color: isDark ? colors.textSecondary : '#8696A0',
        marginLeft: 4,
    },
    ownMessageContainer: {
        justifyContent: 'flex-end',
    },
    otherMessageContainer: {
        justifyContent: 'flex-start',
    },
    selectedMessageContainer: {
    },
    selectedMessageBackground: {
        position: 'absolute',
        top: 1,
        bottom: 1,
        left: 0,
        right: 0,
        backgroundColor: 'rgba(37, 211, 102, 0.18)',
        borderRadius: 0,
    },

    // Аватар ВВЕРХУ
    avatarContainer: {
        marginRight: 8,
        marginTop: 0,
    },
    avatar: {
        width: 32,
        height: 32,
        borderRadius: 16,
        backgroundColor: isDark ? colors.surfaceElevated : '#E0E0E0',
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
    },
    avatarImage: {
        width: 32,
        height: 32,
        borderRadius: 16,
    },
    avatarPlaceholder: {
        width: 32,
        height: 32,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: isDark ? colors.surfaceElevated : '#E0E0E0',
        borderRadius: 16,
    },
    avatarPlaceholderText: {
        fontSize: 16,
        color: isDark ? colors.textSecondary : '#666666',
    },
    avatarSpacer: {
        width: 40,
    },
    bubblePressArea: {
        flex: 1,
        flexShrink: 1,
    },
    // Зона нажатия — вся строка, как у входящих: удержание на свободном месте
    // слева от своего пузырька тоже выделяет сообщение. Ширину пузырька ограничивает bubbleWrapper.
    ownBubblePressArea: {
        alignItems: 'flex-end',
    },

    // Пузырь
    bubbleWrapper: {
        maxWidth: getBubbleMaxWidth(),
        alignItems: 'flex-start',
        position: 'relative',
        overflow: 'visible',
    },
    ownBubbleWrapper: {
        alignItems: 'flex-end',
        alignSelf: 'flex-end',
    },
    bubble: {
        paddingHorizontal: 7,
        paddingVertical: 5,
        borderRadius: 7.5,
        overflow: 'visible',
        position: 'relative',
        shadowColor: 'rgba(0, 0, 0, 0.13)',
        shadowOffset: {
            width: 0,
            height: 1,
        },
        shadowOpacity: 1,
        shadowRadius: 0.5,
        elevation: 1,
    },
    ownBubble: {
        backgroundColor: isDark ? '#005C4B' : '#DCF8C6',
    },
    otherBubble: {
        backgroundColor: isDark ? colors.surfaceElevated : '#FFFFFF',
    },
    ownBubbleTailSide: {
        borderTopRightRadius: 0,
    },
    otherBubbleTailSide: {
        borderTopLeftRadius: 0,
    },
    mediaBubble: {
        paddingHorizontal: 0,
        paddingVertical: 0,
        paddingBottom: 0,
        borderRadius: MEDIA_BUBBLE_RADIUS,
    },
    mediaMessageContent: {
        alignSelf: 'stretch',
    },
    mediaHeader: {
        paddingHorizontal: 8,
        paddingTop: 6,
        paddingBottom: 4,
    },
    videoBubble: {
        paddingHorizontal: 3,
        paddingVertical: 3,
        paddingBottom: 3,
    },
    noteHeaderBubble: {
        paddingHorizontal: 7,
        paddingVertical: 5,
        marginBottom: 4,
        maxWidth: 220,
    },
    bareMediaBody: {
        alignItems: 'center',
    },
    highlightedBubble: {
        backgroundColor: isDark ? '#3D3820' : '#FFF9C4', // Светло-желтый цвет для выделения
        shadowColor: '#FBC02D',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.3,
        shadowRadius: 4,
        elevation: 3,
    },
    contextMenuActiveContainerOwn: {
        backgroundColor: 'rgba(34, 197, 94, 0.15)', // Зеленоватое выделение для своих сообщений
    },
    contextMenuActiveContainerOther: {
        backgroundColor: 'rgba(34, 197, 94, 0.15)', // Зеленоватое выделение для чужих сообщений
    },
    pressedBubbleOwn: {
        opacity: 0.85,
    },
    pressedBubbleOther: {
        opacity: 0.85,
    },
    pressedBubbleInnerOwn: {
        backgroundColor: isDark ? '#004A3C' : '#C8E6A0', // Более темный зеленый для своих сообщений при нажатии
    },
    pressedBubbleInnerOther: {
        backgroundColor: isDark ? colors.border : '#E8E8E8', // Более темный белый для чужих сообщений при нажатии
    },

    // Контент
    messageContent: {
        maxWidth: getBubbleContentMaxWidth(),
    },
    textContainer: {
        maxWidth: getBubbleContentMaxWidth(),
    },
    textMessageContainer: {
        position: 'relative',
    },
    textWithButtonContainer: {
        // Контейнер для текста и кнопки
    },
    buttonRow: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        marginTop: 4,
        marginBottom: 2,
        zIndex: 10,
    },
    messageTextWrapper: {
        flex: 1,
        minWidth: 0,
    },
    messageText: {
        fontSize: 16,
        lineHeight: 19,
        color: isDark ? colors.textPrimary : '#000000',
        flexShrink: 0,
    },
    expandButtonInline: {
        backgroundColor: 'transparent',
        paddingHorizontal: 8,
        paddingVertical: 4,
    },
    expandButtonText: {
        fontSize: 16,
        color: isDark ? colors.primary : '#8966A0',
        fontWeight: '500',
        lineHeight: 19,
    },

    // Футер с временем (для длинных сообщений)
    messageFooter: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'flex-end',
        marginTop: 2,
        minHeight: 15,
    },
    timestamp: {
        fontSize: 11,
        color: isDark ? colors.textSecondary : '#8696A0',
        marginRight: 3,
        lineHeight: 11,
    },

    // Галочки статуса - УМЕНЬШЕНЫ И ВЫРОВНЕНЫ С ВРЕМЕНЕМ
    ticksContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        position: 'relative',
        width: 12, // уменьшено с 16
        height: 10, // уменьшено с 12
        justifyContent: 'center',
    },
    tick: {
        fontSize: 12, // уменьшено с 16
        color: isDark ? colors.textSecondary : '#8696A0',
        fontWeight: '600',
        lineHeight: 11, // выровнено для центрирования с текстом времени
        position: 'absolute',
        textAlignVertical: 'center',
    },
    secondTick: {
        left: 4, // уменьшено с 6
    },
    tickRead: {
        color: '#4FC3F7',
    },
    tickOverlay: {
        color: '#FFFFFF',
    },
    tickOverlayRead: {
        color: '#B3E5FC',
    },
    tickLight: {
        color: '#FFFFFF',
    },
    tickSending: {
        color: '#B0B0B0', // Серый для отправки (как в WhatsApp)
        fontSize: 10,
        opacity: 0.7,
    },
    tickFailed: {
        color: '#F44336', // Красный для ошибки
        fontSize: 12,
    },

    tailContainer: {
        position: 'absolute',
        top: 0,
        width: 8,
        height: 12,
        zIndex: 4,
        elevation: 4,
    },
    ownTailContainer: {
        right: -7,
    },
    otherTailContainer: {
        left: -7,
    },

    // Изображения
    imageContainer: {
        overflow: 'hidden',
        borderRadius: MEDIA_BUBBLE_RADIUS,
    },
    imageGridWrapper: {
        position: 'relative',
    },
    imageGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        width: IMAGE_GRID_WIDTH,
        alignContent: 'flex-start',
    },
    imageWrapper: {
        position: 'relative',
        overflow: 'hidden',
    },
    singleImageWrapper: {
        overflow: 'hidden',
    },
    singleMessageImage: {
        width: '100%',
        height: '100%',
    },
    messageImage: {
        backgroundColor: isDark ? colors.surface : '#F0F0F0',
    },
    imageOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    imageOverlayText: {
        color: '#FFFFFF',
        fontSize: 24,
        fontWeight: 'bold',
    },
    imageCaptionContainer: {
        paddingHorizontal: 8,
        paddingTop: 6,
        paddingBottom: 0,
        backgroundColor: 'transparent',
    },
    imageMessageFooter: {
        marginTop: 0,
        minHeight: 0,
        paddingTop: 0,
        paddingBottom: 4,
        paddingHorizontal: 8,
    },
    imageTimeOverlay: {
        position: 'absolute',
        right: 6,
        bottom: 6,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
        borderRadius: 10,
        paddingHorizontal: 6,
        paddingVertical: 2,
    },
    imageOverlayTimestamp: {
        color: '#FFFFFF',
    },

    // Системные сообщения
    systemMessageContainer: {
        marginVertical: 8,
        paddingHorizontal: 6,
        alignItems: 'center',
    },
    systemMessageBubble: {
        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.1)',
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 6,
        maxWidth: '80%',
        alignItems: 'center',
    },
    systemMessageText: {
        fontSize: 12,
        color: isDark ? colors.textSecondary : '#666666',
        textAlign: 'center',
        fontWeight: '400',
    },
    systemMessageTime: {
        fontSize: 10,
        color: isDark ? colors.textTertiary : '#999999',
        marginTop: 2,
    },

    productCardContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        width: 250,
    },
    stopCardContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        width: 250,
    },
    warehouseCardContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        width: 250,
    },
    orderCard: {
        width: 230,
        borderRadius: 12,
        paddingVertical: 10,
        paddingHorizontal: 12,
        backgroundColor: isDark ? colors.surfaceElevated : '#F4F7FB',
    },
    orderCardHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 4,
    },
    orderCardTitle: {
        flex: 1,
        marginLeft: 6,
        fontSize: 15,
        fontWeight: '700',
        color: isDark ? colors.textPrimary : '#1A2140',
    },
    orderCardStatus: {
        fontSize: 13,
        fontWeight: '600',
        color: colors.primary,
        marginBottom: 2,
    },
    orderCardMeta: {
        fontSize: 13,
        color: isDark ? colors.textSecondary : '#4B5563',
    },
    orderCardHint: {
        marginTop: 8,
        fontSize: 12,
        fontWeight: '600',
        color: colors.primary,
    },
    contactCardContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 12,
        backgroundColor: isDark ? colors.surface : '#F5F5F5',
        borderRadius: 12,
        width: 250,
    },
    contactAvatar: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: isDark ? colors.surfaceElevated : '#E0E0E0',
    },
    contactAvatarPlaceholder: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: isDark ? colors.surfaceElevated : '#E0E0E0',
        alignItems: 'center',
        justifyContent: 'center',
    },
    contactAvatarPlaceholderText: {
        fontSize: 24,
    },
    contactInfo: {
        flex: 1,
        marginLeft: 12,
    },
    contactName: {
        fontSize: 16,
        fontWeight: '600',
        color: isDark ? colors.textPrimary : '#000',
        marginBottom: 2,
    },
    contactRole: {
        fontSize: 14,
        color: isDark ? colors.textSecondary : '#8696A0',
        marginBottom: 6,
    },
    contactDetailRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 4,
    },
    contactDetailText: {
        fontSize: 13,
        color: isDark ? colors.textSecondary : '#8696A0',
        marginLeft: 6,
    },
    reactionsWrapper: {
        marginTop: -6, // Поднимаем реакции чтобы они заходили на пузырек
        marginBottom: 4,
        marginHorizontal: -8,
        paddingHorizontal: 6,
        zIndex: 10,
        width: '100%',
    },
    reactionsWrapperOwn: {
        alignItems: 'flex-end',
        paddingRight: 8,
    },
    reactionsWrapperOther: {
        alignItems: 'flex-start',
        paddingLeft: 48,
    },
    senderName: {
        fontSize: 13,
        fontWeight: '600',
        marginBottom: 2,
        marginTop: 0,
    },
    forwardedLabel: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 4,
        marginTop: 2,
    },
    forwardedLabelText: {
        fontSize: 12.5,
        color: isDark ? colors.textSecondary : '#8696A0',
        marginLeft: 4,
        fontWeight: '400',
    },
    deletedProductContainer: {
        width: 250,
        padding: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: isDark ? colors.surface : '#F5F5F5',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: isDark ? colors.divider : '#E0E0E0',
        borderStyle: 'dashed',
    },
    deletedProductIcon: {
        marginBottom: 8,
    },
    deletedProductText: {
        fontSize: 14,
        fontWeight: '500',
        color: isDark ? colors.textTertiary : '#999',
        textAlign: 'center',
        marginBottom: 4,
    },
    deletedProductName: {
        fontSize: 12,
        color: isDark ? colors.textSecondary : '#666',
        textAlign: 'center',
        fontStyle: 'italic',
    },
});

export const useMessageStyles = () => {
    const {colors, isDark} = useTheme();
    return useMemo(() => createStyles(colors, isDark), [colors, isDark]);
};

export const useMutedIconColor = () => {
    const {colors, isDark} = useTheme();
    return isDark ? colors.textSecondary : '#8696A0';
};
