import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import { getImageUrl } from '@shared/api/api';
import { PROCESSING_ROLE_LABELS } from '@entities/admin/lib/constants';
import { useMessageStyles, useMutedIconColor, IMAGE_GRID_WIDTH } from '../messageBubble.styles';
import { Avatar, StatusTicks, MessageTimeFooter, BubbleContainer } from './chrome';

export const ContactMessage = ({
    contact,
    contactUserId,
    isOwn,
    time,
    status,
    onOpenContact,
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
    const mutedIconColor = useMutedIconColor();
    // Получаем данные контакта
    const contactData = contact || {};
    const finalContactUserId = contactUserId || contactData.userId;
    
    // Получаем имя контакта
    const contactName = contactData.name || 'Пользователь';
    const contactRole = contactData.role || '';
    const contactPhone = contactData.phone || '';
    const contactEmail = contactData.email || '';
    const contactAvatar = contactData.avatar || null;
    
    // Получаем отображаемое название роли
    const getRoleDisplay = () => {
        if (contactRole === 'SUPPLIER') return 'Поставщик';
        if (contactRole === 'CLIENT') return 'Клиент';
        if (contactRole === 'EMPLOYEE') {
            // Для сотрудников показываем должность вместо "Сотрудник"
            // Пробуем получить processingRole из разных источников
            const processingRole = contactData.processingRole || 
                                   contactData.employee?.processingRole || 
                                   (message?.contactUser?.employee?.processingRole) ||
                                   (message?.contact?.employee?.processingRole) ||
                                   null;
            
            if (processingRole && PROCESSING_ROLE_LABELS[processingRole]) {
                return PROCESSING_ROLE_LABELS[processingRole];
            }
            
            // Fallback на "Сотрудник" если должность не определена
            return 'Сотрудник';
        }
        if (contactRole === 'ADMIN') return 'Администратор';
        if (contactRole === 'DRIVER') return 'Водитель';
        return contactRole || '';
    };
    
    const avatarUriFinal = contactAvatar ? getImageUrl(contactAvatar) : null;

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
                    style={styles.contactCardContainer}
                    onPress={() => {
                        if (isSelectionMode && onToggleSelection) {
                            onToggleSelection();
                        } else if (finalContactUserId && onOpenContact) {
                            onOpenContact(finalContactUserId);
                        }
                    }}
                    activeOpacity={0.7}
                    disabled={isSelectionMode}
                >
                    {avatarUriFinal ? (
                        <Image source={{ uri: avatarUriFinal }} style={styles.contactAvatar} />
                    ) : (
                        <View style={styles.contactAvatarPlaceholder}>
                            <Text style={styles.contactAvatarPlaceholderText}>👤</Text>
                        </View>
                    )}
                    <View style={styles.contactInfo}>
                        <Text style={styles.contactName}>{contactName}</Text>
                        {contactRole && (
                            <Text style={styles.contactRole}>{getRoleDisplay()}</Text>
                        )}
                        {contactPhone && (
                            <View style={styles.contactDetailRow}>
                                <Ionicons name="call-outline" size={14} color={mutedIconColor} />
                                <Text style={styles.contactDetailText}>{contactPhone}</Text>
                            </View>
                        )}
                        {contactEmail && (
                            <View style={styles.contactDetailRow}>
                                <Ionicons name="mail-outline" size={14} color={mutedIconColor} />
                                <Text style={styles.contactDetailText}>{contactEmail}</Text>
                            </View>
                        )}
                    </View>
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

