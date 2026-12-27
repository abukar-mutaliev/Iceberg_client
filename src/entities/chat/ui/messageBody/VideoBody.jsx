import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet, ActivityIndicator, Image, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { getImageUrl } from '@shared/api/api';
import { MessageErrorActions } from '../MessageErrorActions';
import { MessageReactions } from '../ReactionPicker/MessageReactions';
import { BubbleContainer, StatusTicks } from './chrome';
import { TextMessage } from './TextBody';
import { chatCacheService } from '@entities/chat/lib/chatCacheService';

const formatDuration = (seconds) => {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(total / 60);
  const secs = String(total % 60).padStart(2, '0');
  return `${mins}:${secs}`;
};

const fitVideoBubble = (sourceWidth, sourceHeight) => {
  const maxWidth = Math.min(280, Math.floor(Dimensions.get('window').width * 0.72));
  const maxHeight = 380;
  const minWidth = 168;
  const width = Number(sourceWidth) > 0 ? Number(sourceWidth) : 16;
  const height = Number(sourceHeight) > 0 ? Number(sourceHeight) : 9;
  const ratio = width / height;

  let bubbleWidth = maxWidth;
  let bubbleHeight = Math.round(bubbleWidth / ratio);
  if (bubbleHeight > maxHeight) {
    bubbleHeight = maxHeight;
    bubbleWidth = Math.round(bubbleHeight * ratio);
  }
  if (bubbleWidth < minWidth) {
    bubbleWidth = minWidth;
    bubbleHeight = Math.min(maxHeight, Math.round(bubbleWidth / ratio));
  }
  return { width: bubbleWidth, height: bubbleHeight };
};

const VideoPlayerModal = ({ uri, visible, onClose }) => {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
    instance.play();
  });

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={styles.modal}>
        <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
          <Ionicons name="close" size={28} color="#fff" />
        </TouchableOpacity>
        {uri ? (
          <VideoView player={player} style={styles.fullscreen} contentFit="contain" nativeControls />
        ) : (
          <ActivityIndicator color="#fff" />
        )}
      </View>
    </Modal>
  );
};

export const VideoBody = ({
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
  styles: bubbleStyles,
}) => {
  const attachment = message?.attachments?.find((att) => att.type === 'VIDEO' || att.type === message.type);
  const [open, setOpen] = useState(false);
  const [playUri, setPlayUri] = useState(null);
  const [measuredSize, setMeasuredSize] = useState(null);
  const isNote = message?.type === 'VIDEO_NOTE';
  const isSending = message?.status === 'SENDING';

  const poster = useMemo(() => {
    const raw = attachment?.thumbnailPath || attachment?.path;
    return raw ? getImageUrl(raw) : null;
  }, [attachment]);

  useEffect(() => {
    if (isNote || (attachment?.width && attachment?.height) || !poster) return undefined;
    let cancelled = false;
    Image.getSize(
      poster,
      (width, height) => {
        if (!cancelled) setMeasuredSize({ width, height });
      },
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, [attachment?.width, attachment?.height, isNote, poster]);

  const bubbleSize = useMemo(() => {
    if (isNote) return { width: 200, height: 200 };
    return fitVideoBubble(
      attachment?.width || measuredSize?.width,
      attachment?.height || measuredSize?.height
    );
  }, [attachment?.height, attachment?.width, isNote, measuredSize]);

  const openPlayer = async () => {
    if (!attachment?.path) return;
    const remote = getImageUrl(attachment.path);
    const cached = await chatCacheService.cacheVideo(remote).catch(() => remote);
    setPlayUri(cached || remote);
    setOpen(true);
  };

  if (!attachment) {
    return (
      <TextMessage
        text={isNote ? '[Видеосообщение недоступно]' : '[Видео недоступно]'}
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
        time={time}
        status={status}
        avatarUri={avatarUri}
        showAvatar={showAvatar}
        text=""
        hasImage
        compactMedia
        suppressFooter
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
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={openPlayer}
          style={[
            isNote ? styles.noteWrap : styles.videoWrap,
            { width: bubbleSize.width, height: bubbleSize.height },
          ]}
        >
          {poster ? (
            <Image
              source={{ uri: poster }}
              style={{ width: bubbleSize.width, height: bubbleSize.height }}
              resizeMode="cover"
            />
          ) : (
            <View style={[styles.posterFallback, { width: bubbleSize.width, height: bubbleSize.height }]} />
          )}
          {!isSending && (
            <View style={styles.playBadge}>
              <Ionicons name="play" size={22} color="#fff" />
            </View>
          )}
          <Text style={styles.duration}>{formatDuration(attachment.duration)}</Text>
          {isSending && (
            <View style={styles.sendingMask}>
              <ActivityIndicator color="#fff" />
            </View>
          )}
          {time ? (
            <View style={styles.metaOverlay} pointerEvents="none">
              <Text style={styles.metaTime}>{time}</Text>
              {isOwn && (isSending ? (
                <Ionicons name="time-outline" size={13} color="#fff" />
              ) : (
                <StatusTicks status={status} light />
              ))}
            </View>
          ) : null}
        </TouchableOpacity>
        {attachment.caption ? (
          <Text style={styles.caption}>{attachment.caption}</Text>
        ) : null}
      </BubbleContainer>

      {message?.reactions && message.reactions.length > 0 && (
        <View style={[bubbleStyles.reactionsWrapper, isOwn ? bubbleStyles.reactionsWrapperOwn : bubbleStyles.reactionsWrapperOther]}>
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

      {open && playUri ? (
        <VideoPlayerModal uri={playUri} visible={open} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
};

const styles = StyleSheet.create({
  videoWrap: {
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#111',
  },
  noteWrap: {
    borderRadius: 100,
    overflow: 'hidden',
    backgroundColor: '#111',
    alignSelf: 'center',
  },
  posterFallback: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#1f2c34',
  },
  playBadge: {
    position: 'absolute',
    alignSelf: 'center',
    top: '42%',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  duration: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    color: '#fff',
    fontSize: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  metaOverlay: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
    gap: 3,
  },
  metaTime: {
    color: '#fff',
    fontSize: 11,
    lineHeight: 13,
  },
  sendingMask: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  caption: {
    color: '#111',
    paddingHorizontal: 6,
    paddingTop: 6,
    paddingBottom: 2,
  },
  modal: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
  },
  fullscreen: {
    width: '100%',
    height: '80%',
  },
  closeBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 2,
  },
});
