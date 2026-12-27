import React, { memo, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MessageErrorActions } from './MessageErrorActions';
import { MessageReactions } from './ReactionPicker/MessageReactions';
import { getImageUrl } from '@shared/api/api';
import { getAssistantSenderName } from '@entities/chat/lib/isAssistantRoom';
import { parseAppSurveyMessage } from '@entities/chat/lib/appSurveyMessage';
import { useMessageStyles } from './messageBubble.styles';
import { BubbleContainer } from './messageBody/chrome';
import { PollMessage } from './messageBody/PollBody';
import { TextMessage } from './messageBody/TextBody';
import { ImageMessage } from './messageBody/ImageBody';
import { ProductMessage } from './messageBody/ProductBody';
import { OrderMessage } from './messageBody/OrderBody';
import { WarehouseMessage } from './messageBody/WarehouseBody';
import { ContactMessage } from './messageBody/ContactBody';
import { StopMessage } from './messageBody/StopBody';
import { SystemMessage } from './messageBody/SystemBody';
import { VoiceBody } from './messageBody/VoiceBody';
import { VideoBody } from './messageBody/VideoBody';

export const MessageBubble = memo(({
                                       message,
                                       currentUserId,
                                       onOpenProduct,
                                       onOpenStop,
                                       onOpenWarehouse,
                                       onOpenOrder,
                                       onOpenContact,
                                       onImagePress,
                                       showAvatar = true,
                                       incomingAvatarUri,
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
                                       onRetryMessage,
                                       onCancelMessage,
                                       isRetrying = false,
                                       onAvatarPress,
                                       onContactDriver,
                                       onReply,
                                       onReplyPress,
                                       onAddReaction,
                                       onRemoveReaction,
                                       onShowReactionPicker,
                                       roomType = null,
                                       participants = [],
                                       participantsById = null,
                                       onSenderNamePress = null,
                                       // Модалка опроса живёт в features/help: её передаёт экран чата.
                                       renderAppSurveyModal = null
                                   }) => {
    const styles = useMessageStyles();
    const [surveyOpen, setSurveyOpen] = useState(false);
    const senderId = message?.senderId ?? message?.sender?.id;
    const isOwn = senderId != null && currentUserId != null
        && Number(senderId) === Number(currentUserId);
    const createdAt = message?.createdAt ? new Date(message.createdAt) : null;
    const time = createdAt ? createdAt.toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit'
    }) : '';

    // Нормализуем статус к верхнему регистру для StatusTicks компонента
    const rawStatus = message?.status || 'SENT';
    const status = typeof rawStatus === 'string' ? rawStatus.toUpperCase() : 'SENT';

    const avatarUriBase = message?.sender?.avatar
        || message?.sender?.image
        || message?.senderAvatar
        || message?.user?.avatar
        || message?.user?.image;
    // Нормализуем URL аватара через getImageUrl (включая замену старых IP-адресов)
    const normalizedAvatarUri = avatarUriBase ? getImageUrl(avatarUriBase) : null;
    const normalizedIncomingAvatarUri = incomingAvatarUri ? getImageUrl(incomingAvatarUri) : null;
    const avatarUri = normalizedAvatarUri || (!isOwn ? normalizedIncomingAvatarUri : null);

    // Функция для генерации цвета на основе ID пользователя (детерминированная)
    const getColorForUserId = (userId) => {
        if (!userId) return '#667781'; // Серый по умолчанию
        
        // Список цветов для имен участников (приглушенные насыщенные цвета для читаемости на белом фоне)
        const colors = [
            '#D32F2F', // Красный
            '#1976D2', // Синий
            '#388E3C', // Зеленый
            '#7B1FA2', // Фиолетовый
            '#F57C00', // Оранжевый
            '#0097A7', // Циан
            '#C2185B', // Розовый
            '#5D4037', // Коричневый
            '#455A64', // Сине-серый
            '#E64A19', // Глубокий оранжевый
            '#00796B', // Бирюзовый
            '#512DA8', // Темно-фиолетовый
            '#1565C0', // Темно-синий
            '#2E7D32', // Темно-зеленый
            '#AD1457', // Темно-розовый
        ];
        
        // Генерируем индекс на основе ID пользователя
        const hash = String(userId).split('').reduce((acc, char) => {
            return ((acc << 5) - acc) + char.charCodeAt(0);
        }, 0);
        
        const index = Math.abs(hash) % colors.length;
        return colors[index];
    };

    // Функция для получения имени отправителя (для групп и каналов)
    const getSenderName = () => {
        // Показываем имя только для входящих сообщений в группах и каналах
        if (isOwn) return null;
        
        const roomTypeUpper = roomType ? String(roomType).toUpperCase().trim() : '';
        if (roomTypeUpper !== 'GROUP' && roomTypeUpper !== 'BROADCAST') {
            return null;
        }

        const assistantName = getAssistantSenderName(message?.sender);
        if (assistantName) return assistantName;

        // Проверяем данные из message.sender
        if (message?.sender) {
            const sender = message.sender;
            const name = sender.client?.name ||
                         sender.admin?.name ||
                         sender.employee?.name ||
                         sender.supplier?.contactPerson ||
                         sender.driver?.name ||
                         sender.email?.split('@')[0] ||
                         sender.name;

            if (name) return name;
        }

        // Ищем дополнительные данные в массиве participants
        if (participants && Array.isArray(participants) && message?.senderId) {
            const participant = participants.find(p =>
                (p?.userId ?? p?.user?.id ?? p?.id) === message.senderId
            );

            if (participant) {
                const user = participant.user || participant;
                const name = user.client?.name ||
                             user.admin?.name ||
                             user.employee?.name ||
                             user.supplier?.contactPerson ||
                             user.driver?.name ||
                             user.email?.split('@')[0] ||
                             user.name;

                if (name) return name;
            }
        }

        // Fallback
        if (message?.sender?.email) {
            return message.sender.email.split('@')[0];
        }

        return null;
    };

    const senderName = getSenderName();
    const showSenderName = Boolean(senderName);
    const senderNameColor = getColorForUserId(senderId);
    const isForwarded = Boolean(message?.originalMessageId || message?.isForwarded || message?.forwardedFrom || message?.forwardedFromId);

    if (message.type === 'SYSTEM') {
        return (
            <SystemMessage
                text={message?.content || ''}
                time={time}
            />
        );
    }

    if (message.type === 'IMAGE') {
        // Проверяем разные возможные поля для подписи
        let caption = message?.content || message?.text || message?.caption;

        // Если подпись не найдена в основных полях, проверяем attachments
        if (!caption && message?.attachments && Array.isArray(message.attachments)) {
            for (const attachment of message.attachments) {
                if (attachment.caption || attachment.description || attachment.text) {
                    caption = attachment.caption || attachment.description || attachment.text;
                    break;
                }
            }
        }

        return (
            <>
                <ImageMessage
                    attachments={message.attachments || []}
                    caption={caption}
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    onImagePress={onImagePress}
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
                    message={message}
                    onAddReaction={onAddReaction}
                    showSenderName={showSenderName}
                    senderName={senderName}
                    senderId={senderId}
                    senderNameColor={senderNameColor}
                    onSenderNamePress={onSenderNamePress}
                    isForwarded={isForwarded}
                />
                
                {/* Показываем кнопки retry/cancel только для своих сообщений */}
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
    }

    if (message.type === 'VIDEO' || message.type === 'VIDEO_NOTE') {
        return (
            <VideoBody
                message={message}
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
                onReplyPress={onReplyPress}
                onReply={onReply}
                currentUserId={currentUserId}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
                onAddReaction={onAddReaction}
                onRetryMessage={onRetryMessage}
                onCancelMessage={onCancelMessage}
                isRetrying={isRetrying}
                styles={styles}
            />
        );
    }

    if (message.type === 'VOICE') {
        return (
            <VoiceBody
                message={message}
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
                onReplyPress={onReplyPress}
                onReply={onReply}
                currentUserId={currentUserId}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
                onAddReaction={onAddReaction}
                onRetryMessage={onRetryMessage}
                onCancelMessage={onCancelMessage}
                isRetrying={isRetrying}
                styles={styles}
            />
        );
    }

    if (message.type === 'ORDER') {
        let orderData = null;
        try {
            if (message?.content) {
                orderData = JSON.parse(message.content);
            }
        } catch (error) {
            orderData = null;
        }

        const finalOrderId = message?.orderId || orderData?.orderId;

        if (!orderData && !finalOrderId) {
            return (
                <BubbleContainer
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    text={'Заказ'}
                    hasImage={false}
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    isHighlighted={isHighlighted}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
                    canDelete={canDelete}
                    onToggleSelection={onToggleSelection}
                    onLongPress={onLongPress}
                    onPress={onPress}
                    onAvatarPress={onAvatarPress}
                    replyTo={message.replyTo}
                    onReplyPress={onReplyPress}
                    onReply={() => onReply?.(message)}
                    currentUserId={currentUserId}
                >
                    <Text style={styles.messageText}>Заказ</Text>
                </BubbleContainer>
            );
        }

        return (
            <OrderMessage
                order={orderData || { orderId: finalOrderId }}
                orderId={finalOrderId}
                isOwn={isOwn}
                time={time}
                status={status}
                onOpenOrder={onOpenOrder}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                isPressed={isPressed}
                isContextMenuActive={isContextMenuActive}
                canDelete={canDelete}
                onToggleSelection={onToggleSelection}
                onLongPress={onLongPress}
                onPress={onPress}
                onAvatarPress={onAvatarPress}
                replyTo={message.replyTo}
                onReplyPress={onReplyPress}
                onReply={() => onReply?.(message)}
                currentUserId={currentUserId}
                message={message}
                onAddReaction={onAddReaction}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            />
        );
    }

    if (message.type === 'PRODUCT') {
        // Получаем данные о товаре из content (JSON строка)
        let productData = null;
        let productId = message?.productId;

        try {
            // Сначала пробуем получить из content (новый способ)
            if (message?.content) {
                productData = JSON.parse(message.content);
            }
            // Если не получилось, пробуем из product (старый способ)
            else if (message?.product) {
                productData = message.product;
            }

            if (productData?.product) {
                productData = productData.product;
            } else if (productData?.data?.product) {
                productData = productData.data.product;
            } else if (productData?.item?.product) {
                productData = productData.item.product;
            }
        } catch (error) {
            // Ошибка парсинга обрабатывается через fallback UI
            // Fallback: показываем сообщение об ошибке
            return (
                <BubbleContainer
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    text={'Ошибка отображения товара'}
                    hasImage={false}
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    isHighlighted={isHighlighted}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
                    canDelete={canDelete}
                    onToggleSelection={onToggleSelection}
                    onLongPress={onLongPress}
                    onPress={onPress}
                    onAvatarPress={onAvatarPress}
                    replyTo={message.replyTo}
                    onReplyPress={onReplyPress}
                    onReply={() => onReply?.(message)}
                    currentUserId={currentUserId}
                >
                    <Text style={styles.messageText}>Ошибка отображения товара</Text>
                </BubbleContainer>
            );
        }

        // Если данных о товаре нет, показываем сообщение об ошибке
        if (!productData && !productId) {
            return (
                <BubbleContainer
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    text={'Данные о товаре не найдены'}
                    hasImage={false}
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    isHighlighted={isHighlighted}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
                    canDelete={canDelete}
                    onToggleSelection={onToggleSelection}
                    onLongPress={onLongPress}
                    onPress={onPress}
                    onAvatarPress={onAvatarPress}
                    replyTo={message.replyTo}
                    onReplyPress={onReplyPress}
                    onReply={() => onReply?.(message)}
                    currentUserId={currentUserId}
                >
                    <Text style={styles.messageText}>Данные о товаре не найдены</Text>
                </BubbleContainer>
            );
        }

        // Используем productId из productData если он есть, иначе из message
        const finalProductId = productId || productData?.productId || productData?.id;

        return (
            <ProductMessage
                product={productData || {}}
                productId={finalProductId}
                isOwn={isOwn}
                time={time}
                status={status}
                onOpenProduct={onOpenProduct}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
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
                message={message}
                onAddReaction={onAddReaction}
                onShowReactionPicker={onShowReactionPicker}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            />
        );
    }

    if (message.type === 'POLL') {
        return (
            <PollMessage
                message={message}
                isOwn={isOwn}
                time={time}
                status={status}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                isPressed={isPressed}
                isContextMenuActive={isContextMenuActive}
                hasContextMenu={hasContextMenu}
                canDelete={canDelete}
                onToggleSelection={onToggleSelection}
                onLongPress={onLongPress}
                onPress={onPress}
                onAvatarPress={onAvatarPress}
                currentUserId={currentUserId}
                replyTo={message.replyTo}
                onReplyPress={onReplyPress}
                onReply={() => onReply?.(message)}
                onAddReaction={onAddReaction}
                onShowReactionPicker={onShowReactionPicker}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            />
        );
    }

    if (message.type === 'STOP') {
        // Получаем данные об остановке из content (JSON строка)
        let stopData = null;
        let stopId = null;

        try {
            // Сначала пробуем получить из relation stop (приоритет)
            if (message?.stop) {
                stopData = message.stop;
                stopId = stopData?.id || message?.stopId;
            }
            // Если не получилось, пробуем из content
            else if (message?.content) {
                stopData = JSON.parse(message.content);
                stopId = stopData?.stopId || message?.stopId;
            }
        } catch (error) {
            // Ошибка парсинга обрабатывается через fallback UI
            return (
                <BubbleContainer
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    text={'Ошибка отображения остановки'}
                    hasImage={false}
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    isHighlighted={isHighlighted}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
                    canDelete={canDelete}
                    onToggleSelection={onToggleSelection}
                    onLongPress={onLongPress}
                    onPress={onPress}
                    onAvatarPress={onAvatarPress}
                    replyTo={message.replyTo}
                    onReplyPress={onReplyPress}
                    onReply={() => onReply?.(message)}
                    currentUserId={currentUserId}
                >
                    <Text style={styles.messageText}>Ошибка отображения остановки</Text>
                </BubbleContainer>
            );
        }

        // Если данных об остановке нет, показываем сообщение об ошибке
        if (!stopData) {
            return (
                <BubbleContainer
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    text={'Данные об остановке не найдены'}
                    hasImage={false}
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    isHighlighted={isHighlighted}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
                    canDelete={canDelete}
                    onToggleSelection={onToggleSelection}
                    onLongPress={onLongPress}
                    onPress={onPress}
                    onAvatarPress={onAvatarPress}
                    replyTo={message.replyTo}
                    onReplyPress={onReplyPress}
                    onReply={() => onReply?.(message)}
                    currentUserId={currentUserId}
                >
                    <Text style={styles.messageText}>Данные об остановке не найдены</Text>
                </BubbleContainer>
            );
        }

        return (
            <StopMessage
                stop={stopData}
                stopId={stopId}
                isOwn={isOwn}
                time={time}
                status={status}
                onOpenStop={onOpenStop}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                isPressed={isPressed}
                isContextMenuActive={isContextMenuActive}
                hasContextMenu={hasContextMenu}
                canDelete={canDelete}
                onToggleSelection={onToggleSelection}
                onLongPress={onLongPress}
                onPress={onPress}
                onAvatarPress={onAvatarPress}
                onContactDriver={onContactDriver}
                replyTo={message.replyTo}
                onReplyPress={onReplyPress}
                onReply={() => onReply?.(message)}
                currentUserId={currentUserId}
                message={message}
                onAddReaction={onAddReaction}
                onShowReactionPicker={onShowReactionPicker}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            />
        );
    }

    if (message.type === 'WAREHOUSE') {
        // Получаем данные о складе из content (JSON строка)
        let warehouseData = null;
        let warehouseId = null;

        try {
            // Сначала пробуем получить из relation warehouse (приоритет)
            if (message?.warehouse) {
                warehouseData = message.warehouse;
                warehouseId = warehouseData?.id || message?.warehouseId;
            }
            // Если не получилось, пробуем из content
            else if (message?.content) {
                warehouseData = JSON.parse(message.content);
                warehouseId = warehouseData?.id || message?.warehouseId;
            }
        } catch (error) {
            // Ошибка парсинга обрабатывается через fallback UI
            return (
                <BubbleContainer
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    text={'Ошибка отображения склада'}
                    hasImage={false}
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    isHighlighted={isHighlighted}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
                    canDelete={canDelete}
                    onToggleSelection={onToggleSelection}
                    onLongPress={onLongPress}
                    onPress={onPress}
                    onAvatarPress={onAvatarPress}
                    replyTo={message.replyTo}
                    onReplyPress={onReplyPress}
                    onReply={() => onReply?.(message)}
                    currentUserId={currentUserId}
                >
                    <Text style={styles.messageText}>Ошибка отображения склада</Text>
                </BubbleContainer>
            );
        }

        // Если данных о складе нет, показываем сообщение об ошибке
        if (!warehouseData) {
            return (
                <BubbleContainer
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    text={'Данные о складе не найдены'}
                    hasImage={false}
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    isHighlighted={isHighlighted}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
                    canDelete={canDelete}
                    onToggleSelection={onToggleSelection}
                    onLongPress={onLongPress}
                    onPress={onPress}
                    onAvatarPress={onAvatarPress}
                    replyTo={message.replyTo}
                    onReplyPress={onReplyPress}
                    onReply={() => onReply?.(message)}
                    currentUserId={currentUserId}
                >
                    <Text style={styles.messageText}>Данные о складе не найдены</Text>
                </BubbleContainer>
            );
        }

        return (
            <WarehouseMessage
                warehouse={warehouseData}
                warehouseId={warehouseId}
                isOwn={isOwn}
                time={time}
                status={status}
                onOpenWarehouse={onOpenWarehouse}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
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
                message={message}
                onAddReaction={onAddReaction}
                onShowReactionPicker={onShowReactionPicker}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            />
        );
    }

    if (message.type === 'CONTACT') {
        // Получаем данные о контакте из content (JSON строка)
        let contactData = null;
        let contactUserId = null;

        try {
            // Сначала пробуем получить из relation contact (приоритет)
            if (message?.contact) {
                contactData = message.contact;
                contactUserId = contactData?.userId || message?.contactUserId;
            }
            // Если не получилось, пробуем из content
            else if (message?.content) {
                if (typeof message.content === 'string') {
                    contactData = JSON.parse(message.content);
                } else if (typeof message.content === 'object') {
                    contactData = message.content;
                }
                contactUserId = contactData?.userId || message?.contactUserId;
            }
        } catch (error) {
            // Ошибка парсинга обрабатывается через fallback UI
            return (
                <BubbleContainer
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    text={'Ошибка отображения контакта'}
                    hasImage={false}
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    isHighlighted={isHighlighted}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
                    canDelete={canDelete}
                    onToggleSelection={onToggleSelection}
                    onLongPress={onLongPress}
                    onPress={onPress}
                    onAvatarPress={onAvatarPress}
                    replyTo={message.replyTo}
                    onReplyPress={onReplyPress}
                    onReply={() => onReply?.(message)}
                    currentUserId={currentUserId}
                >
                    <Text style={styles.messageText}>Ошибка отображения контакта</Text>
                </BubbleContainer>
            );
        }

        // Fallback: если есть relation contactUser, используем его
        if (contactData && !contactData.avatar && message?.contactUser?.avatar) {
            contactData.avatar = message.contactUser.avatar;
        }

        // Если данных о контакте нет, показываем сообщение об ошибке
        if (!contactData) {
            return (
                <BubbleContainer
                    isOwn={isOwn}
                    time={time}
                    status={status}
                    avatarUri={avatarUri}
                    showAvatar={showAvatar}
                    text={'Данные о контакте не найдены'}
                    hasImage={false}
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    isHighlighted={isHighlighted}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
                    canDelete={canDelete}
                    onToggleSelection={onToggleSelection}
                    onLongPress={onLongPress}
                    onPress={onPress}
                    onAvatarPress={onAvatarPress}
                    replyTo={message.replyTo}
                    onReplyPress={onReplyPress}
                    onReply={() => onReply?.(message)}
                    currentUserId={currentUserId}
                >
                    <Text style={styles.messageText}>Данные о контакте не найдены</Text>
                </BubbleContainer>
            );
        }

        return (
            <ContactMessage
                contact={contactData}
                contactUserId={contactUserId}
                isOwn={isOwn}
                time={time}
                status={status}
                onOpenContact={onOpenContact}
                avatarUri={avatarUri}
                showAvatar={showAvatar}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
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
                message={message}
                onAddReaction={onAddReaction}
                onShowReactionPicker={onShowReactionPicker}
                showSenderName={showSenderName}
                senderName={senderName}
                senderId={senderId}
                senderNameColor={senderNameColor}
                onSenderNamePress={onSenderNamePress}
                isForwarded={isForwarded}
            />
        );
    }

    const surveyPayload = parseAppSurveyMessage(message);
    if (surveyPayload) {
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
                    isHighlighted={isHighlighted}
                    isPressed={isPressed}
                    isContextMenuActive={isContextMenuActive}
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
                    <TouchableOpacity
                        style={styles.orderCard}
                        activeOpacity={0.8}
                        onPress={() => {
                            if (isSelectionMode) {
                                onToggleSelection?.();
                                return;
                            }
                            setSurveyOpen(true);
                        }}
                    >
                        <View style={styles.orderCardHeader}>
                            <Ionicons name="chatbubble-ellipses-outline" size={18} color={styles.orderCardTitle.color} />
                            <Text style={styles.orderCardTitle} numberOfLines={1}>
                                {surveyPayload.title || 'Ваши пожелания'}
                            </Text>
                        </View>
                        <Text style={styles.orderCardMeta}>
                            {surveyPayload.subtitle || 'Как работает приложение, чем довольны и что стоит изменить'}
                        </Text>
                        <Text style={styles.orderCardHint}>Пройти опрос</Text>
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
                {surveyOpen && renderAppSurveyModal
                    ? renderAppSurveyModal({ onClose: () => setSurveyOpen(false) })
                    : null}
            </>
        );
    }

    const rawText = typeof message?.content === 'string' ? message.content : '';
    const assistantName = getAssistantSenderName(message?.sender);
    const legacyPrefix = assistantName ? `${assistantName}: ` : '';
    const text = legacyPrefix && rawText.startsWith(legacyPrefix)
        ? rawText.slice(legacyPrefix.length)
        : rawText;

    return (
        <TextMessage
            text={text}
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
            message={message}
            onAddReaction={onAddReaction}
            onRemoveReaction={onRemoveReaction}
            onShowReactionPicker={onShowReactionPicker}
            showSenderName={showSenderName}
            senderName={senderName}
            senderId={senderId}
            senderNameColor={senderNameColor}
            onSenderNamePress={onSenderNamePress}
            isForwarded={isForwarded}
                />
    );
}, (prevProps, nextProps) => {
    // Если isContextMenuActive изменился, всегда перерисовываем компонент
    if (prevProps.isContextMenuActive !== nextProps.isContextMenuActive) {
        return false; // Перерисовываем компонент
    }
    
    // Проверяем изменения реакций
    const prevReactions = prevProps.message?.reactions || [];
    const nextReactions = nextProps.message?.reactions || [];
    const prevReactionsTimestamp = prevProps.message?._reactionsUpdated;
    const nextReactionsTimestamp = nextProps.message?._reactionsUpdated;
    const prevPollTimestamp = prevProps.message?._pollUpdated;
    const nextPollTimestamp = nextProps.message?._pollUpdated;
    
    // Сравниваем по timestamp если он есть
    if (prevReactionsTimestamp !== nextReactionsTimestamp) {
        return false; // Перерисовываем компонент
    }

    if (prevPollTimestamp !== nextPollTimestamp) {
        return false; // Перерисовываем компонент
    }
    
    const reactionsChanged = prevReactions.length !== nextReactions.length ||
        JSON.stringify(prevReactions) !== JSON.stringify(nextReactions);
    
    if (reactionsChanged) {
        return false; // Перерисовываем компонент
    }
    
    // Проверяем изменения senderId для перерисовки при изменении отправителя
    const prevSenderId = prevProps.message?.senderId || prevProps.message?.sender?.id;
    const nextSenderId = nextProps.message?.senderId || nextProps.message?.sender?.id;
    
    const shouldSkipRender = (
        prevProps.message?.id === nextProps.message?.id &&
        prevProps.message?.status === nextProps.message?.status &&
        prevProps.message?.uploadProgress === nextProps.message?.uploadProgress &&
        prevProps.message?.originalMessageId === nextProps.message?.originalMessageId &&
        prevProps.currentUserId === nextProps.currentUserId &&
        prevProps.showAvatar === nextProps.showAvatar &&
        prevProps.incomingAvatarUri === nextProps.incomingAvatarUri &&
        prevProps.isSelectionMode === nextProps.isSelectionMode &&
        prevProps.isSelected === nextProps.isSelected &&
        prevProps.isHighlighted === nextProps.isHighlighted &&
        prevProps.canDelete === nextProps.canDelete &&
        prevSenderId === nextSenderId &&
        prevProps.reactionsRenderTick === nextProps.reactionsRenderTick &&
        prevProps.roomType === nextProps.roomType &&
        prevProps.participants === nextProps.participants
    );
    
    return shouldSkipRender;
});

export default MessageBubble;
