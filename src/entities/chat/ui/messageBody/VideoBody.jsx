import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, Modal, StyleSheet, ActivityIndicator, Dimensions, Image as RNImage } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { createVideoPlayer, useVideoPlayer, VideoView } from 'expo-video';
import Svg, { Circle } from 'react-native-svg';
import { getImageUrl } from '@shared/api/api';
import { useTheme } from '@shared/theme/ThemeProvider';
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

const VIDEO_FILE_RE = /\.(mp4|mov|m4v|webm|3gp|mkv|avi)(\?|#|$)/i;
const RING_SIZE = 54;
const RING_STROKE = 3.5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
const NOTE_SIZE = 200;
const NOTE_RING = 3;
const NOTE_INNER = NOTE_SIZE - NOTE_RING * 2;
const LOCAL_URI_RE = /^(file|content|ph|assets-library):/i;
const notePosterCache = new Map();

const isLikelyImageUri = (uri) => {
  if (!uri || typeof uri !== 'string') return false;
  const value = uri.trim();
  if (!value) return false;
  if (VIDEO_FILE_RE.test(value)) return false;
  if (/\/video\//i.test(value) || /video%2f/i.test(value)) return false;
  return true;
};

const resolvePosterUri = (attachment) => {
  if (attachment?.thumbnailPath) {
    return getImageUrl(attachment.thumbnailPath);
  }
  if (isLikelyImageUri(attachment?.path)) {
    return getImageUrl(attachment.path);
  }
  return null;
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

const waitForPlayerReady = (player, timeoutMs = 8000) => new Promise((resolve, reject) => {
  if (player?.status === 'readyToPlay') {
    resolve();
    return;
  }

  let settled = false;
  const finish = (error) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    subscription?.remove?.();
    if (error) reject(error);
    else resolve();
  };

  const subscription = player.addListener?.('statusChange', ({ status }) => {
    if (status === 'readyToPlay') finish();
    if (status === 'error') finish(new Error('video player error'));
  });
  const timer = setTimeout(() => finish(new Error('video player timeout')), timeoutMs);
});

const loadLocalVideoPoster = async (uri) => {
  if (!uri) return null;
  if (notePosterCache.has(uri)) return notePosterCache.get(uri);

  const player = createVideoPlayer({ uri });
  try {
    await waitForPlayerReady(player);
    const thumbnails = await player.generateThumbnailsAsync(0.1, { maxWidth: 480 });
    const thumbnail = thumbnails?.[0] || null;
    if (thumbnail) notePosterCache.set(uri, thumbnail);
    return thumbnail;
  } finally {
    player.release?.();
  }
};

const resolvePlayableVideoUri = async (path) => {
  if (!path) return null;
  if (LOCAL_URI_RE.test(path)) return path;
  const remote = getImageUrl(path);
  if (!remote) return null;
  return chatCacheService.cacheVideo(remote).catch(() => remote);
};

const VideoNoteStill = ({ uri }) => {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
    instance.muted = true;
    instance.pause();
  });

  return (
    <VideoView
      player={player}
      style={styles.notePoster}
      contentFit="cover"
      nativeControls={false}
    />
  );
};

const UploadProgressRing = ({ progress, onCancel }) => {
  const clamped = Math.max(0, Math.min(1, Number(progress) || 0));
  const visibleProgress = Math.max(clamped, 0.04);

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onCancel}
      style={styles.progressWrap}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Svg width={RING_SIZE} height={RING_SIZE}>
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RING_RADIUS}
          stroke="rgba(255,255,255,0.35)"
          strokeWidth={RING_STROKE}
          fill="rgba(0,0,0,0.28)"
        />
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={RING_RADIUS}
          stroke="#fff"
          strokeWidth={RING_STROKE}
          fill="none"
          strokeDasharray={`${RING_LENGTH} ${RING_LENGTH}`}
          strokeDashoffset={RING_LENGTH * (1 - visibleProgress)}
          strokeLinecap="round"
          rotation="-90"
          origin={`${RING_SIZE / 2}, ${RING_SIZE / 2}`}
        />
      </Svg>
      <View style={styles.progressCenter} pointerEvents="none">
        <Ionicons name="close" size={26} color="#fff" />
      </View>
    </TouchableOpacity>
  );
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
  const { isDark } = useTheme();
  const attachment = message?.attachments?.find((att) => att.type === 'VIDEO' || att.type === message.type);
  const [open, setOpen] = useState(false);
  const [playUri, setPlayUri] = useState(null);
  const [measuredSize, setMeasuredSize] = useState(null);
  const [localPoster, setLocalPoster] = useState(null);
  const [posterFailed, setPosterFailed] = useState(false);
  const [previewUri, setPreviewUri] = useState(null);
  const isNote = message?.type === 'VIDEO_NOTE';
  const normalizedStatus = String(status || message?.status || '').toUpperCase();
  const isSending = normalizedStatus === 'SENDING';
  const uploadProgress = Number(message?.uploadProgress) || 0;

  const poster = useMemo(() => {
    if (localPoster) return localPoster;
    if (posterFailed) return null;
    if (isSending && !attachment?.thumbnailPath) return null;
    return resolvePosterUri(attachment);
  }, [attachment, isSending, localPoster, posterFailed]);

  useEffect(() => {
    setLocalPoster(null);
    setPosterFailed(false);
    setPreviewUri(null);
  }, [attachment?.path, attachment?.thumbnailPath]);

  useEffect(() => {
    if (!attachment?.path) return undefined;

    let cancelled = false;
    resolvePlayableVideoUri(attachment.path)
      .then((uri) => {
        if (!cancelled && uri) setPreviewUri(uri);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [attachment?.path]);

  useEffect(() => {
    const hasRemoteThumb = Boolean(attachment?.thumbnailPath) && !posterFailed;
    if (hasRemoteThumb || !attachment?.path) {
      return undefined;
    }

    let cancelled = false;
    resolvePlayableVideoUri(attachment.path)
      .then((uri) => loadLocalVideoPoster(uri))
      .then((thumbnail) => {
        if (!cancelled && thumbnail) setLocalPoster(thumbnail);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [attachment?.path, attachment?.thumbnailPath, posterFailed]);

  useEffect(() => {
    if (isNote || (attachment?.width && attachment?.height) || !poster || typeof poster !== 'string') {
      return undefined;
    }
    let cancelled = false;
    RNImage.getSize(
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
    if (isNote) return { width: NOTE_SIZE, height: NOTE_SIZE };
    return fitVideoBubble(
      attachment?.width || measuredSize?.width,
      attachment?.height || measuredSize?.height
    );
  }, [attachment?.height, attachment?.width, isNote, measuredSize]);

  const openPlayer = async () => {
    if (isSending || !attachment?.path) return;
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
        compactMedia={!isNote}
        bareMedia={isNote}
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
        {isNote ? (
          <View style={[styles.noteColumn, isOwn ? styles.noteColumnOwn : styles.noteColumnOther]}>
            <View
              style={[
                styles.noteRing,
                isOwn ? styles.noteRingOwn : styles.noteRingOther,
                isHighlighted && styles.noteRingHighlighted,
              ]}
            >
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={openPlayer}
                style={styles.noteWrap}
              >
                {previewUri ? (
                  <VideoNoteStill uri={previewUri} />
                ) : (
                  <View style={styles.notePosterFallback} />
                )}
                {poster ? (
                  <Image
                    source={typeof poster === 'string' ? { uri: poster } : poster}
                    style={styles.notePosterOverlay}
                    contentFit="cover"
                    onError={() => setPosterFailed(true)}
                  />
                ) : null}
                {!isSending && (
                  <View style={styles.playBadge}>
                    <Ionicons name="play" size={22} color="#fff" />
                  </View>
                )}
                <Text style={styles.noteDuration}>{formatDuration(attachment.duration)}</Text>
                {isSending && (
                  <View style={[styles.sendingMask, styles.noteSendingMask]}>
                    <UploadProgressRing
                      progress={uploadProgress}
                      onCancel={() => onCancelMessage?.(message)}
                    />
                  </View>
                )}
              </TouchableOpacity>
            </View>
            {time ? (
              <View
                style={[
                  styles.noteMetaPill,
                  isOwn
                    ? (isDark ? styles.noteMetaPillOwnDark : styles.noteMetaPillOwn)
                    : (isDark ? styles.noteMetaPillOtherDark : styles.noteMetaPillOther),
                ]}
                pointerEvents="none"
              >
                <Text style={[styles.noteMetaTime, isDark && styles.noteMetaTimeDark]}>{time}</Text>
                {isOwn && (isSending ? (
                  <Ionicons name="time-outline" size={13} color={isDark ? '#AEBAC1' : '#8696A0'} />
                ) : (
                  <StatusTicks status={status} />
                ))}
              </View>
            ) : null}
          </View>
        ) : (
          <>
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={openPlayer}
              style={[
                styles.videoWrap,
                { width: bubbleSize.width, height: bubbleSize.height },
              ]}
            >
              {poster ? (
                <Image
                  source={typeof poster === 'string' ? { uri: poster } : poster}
                  style={styles.posterImage}
                  contentFit="cover"
                />
              ) : (
                <View style={styles.posterFallback} />
              )}
              {!isSending && (
                <View style={styles.playBadge}>
                  <Ionicons name="play" size={22} color="#fff" />
                </View>
              )}
              <Text style={styles.duration}>{formatDuration(attachment.duration)}</Text>
              {isSending && (
                <View
                  style={[
                    styles.sendingMask,
                    { width: bubbleSize.width, height: bubbleSize.height },
                  ]}
                >
                  <UploadProgressRing
                    progress={uploadProgress}
                    onCancel={() => onCancelMessage?.(message)}
                  />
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
          </>
        )}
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
  noteColumn: {
    alignItems: 'center',
  },
  noteColumnOwn: {
    alignItems: 'flex-end',
  },
  noteColumnOther: {
    alignItems: 'flex-start',
  },
  noteRing: {
    width: NOTE_SIZE,
    height: NOTE_SIZE,
    borderRadius: NOTE_SIZE / 2,
    borderWidth: NOTE_RING,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  noteRingOwn: {
    borderColor: '#25D366',
  },
  noteRingOther: {
    borderColor: '#D1D7DB',
  },
  noteRingHighlighted: {
    borderColor: '#FBC02D',
  },
  noteWrap: {
    width: NOTE_INNER,
    height: NOTE_INNER,
    borderRadius: NOTE_INNER / 2,
    overflow: 'hidden',
    backgroundColor: '#111',
  },
  notePoster: {
    width: NOTE_INNER,
    height: NOTE_INNER,
  },
  notePosterOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  notePosterFallback: {
    width: NOTE_INNER,
    height: NOTE_INNER,
    backgroundColor: '#1f2c34',
  },
  noteDuration: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 10,
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
    zIndex: 5,
  },
  noteSendingMask: {
    ...StyleSheet.absoluteFillObject,
  },
  noteMetaPill: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 3,
    gap: 3,
  },
  noteMetaPillOwn: {
    backgroundColor: '#DCF8C6',
  },
  noteMetaPillOwnDark: {
    backgroundColor: '#005C4B',
  },
  noteMetaPillOther: {
    backgroundColor: '#FFFFFF',
    shadowColor: 'rgba(0, 0, 0, 0.13)',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 1,
    shadowRadius: 0.5,
    elevation: 1,
  },
  noteMetaPillOtherDark: {
    backgroundColor: '#1F2C34',
  },
  noteMetaTime: {
    color: '#8696A0',
    fontSize: 11,
    lineHeight: 13,
  },
  noteMetaTimeDark: {
    color: '#AEBAC1',
  },
  posterImage: {
    ...StyleSheet.absoluteFillObject,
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
    zIndex: 2,
    elevation: 2,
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
    zIndex: 5,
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
    zIndex: 5,
  },
  metaTime: {
    color: '#fff',
    fontSize: 11,
    lineHeight: 13,
  },
  sendingMask: {
    position: 'absolute',
    top: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
    elevation: 4,
  },
  progressWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressCenter: {
    ...StyleSheet.absoluteFillObject,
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
