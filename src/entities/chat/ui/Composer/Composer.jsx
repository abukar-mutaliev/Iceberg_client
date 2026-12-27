import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  Pressable,
  Text,
  StyleSheet,
  Platform,
  Modal,
  Alert,
  Keyboard,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import * as Contacts from 'expo-contacts';
import * as DocumentPicker from 'expo-document-picker';
import { useSelector } from 'react-redux';
import { useTheme } from '@shared/theme/ThemeProvider';
import { canSendChatVideo } from '@entities/chat/lib/canSendChatVideo';
import {
  CHAT_VIDEO_MAX_DURATION_SEC,
  CHAT_VIDEO_MAX_BYTES,
  CHAT_VIDEO_NOTE_MAX_BYTES,
} from '@entities/chat/lib/chatVideoLimits';
import { prepareChatImages } from '@entities/chat/lib/prepareChatImage';
import { isVideoAsset, resolveLibraryAssetUri } from './lib/resolveLibraryAsset';
import { VideoNoteRecorder } from '../VideoNoteRecorder';

// Hooks
import { useComposerState } from './hooks/useComposerState';
import { useComposerTyping } from './hooks/useComposerTyping';
import { useComposerSend } from './hooks/useComposerSend';
import { useComposerKeyboard } from './hooks/useComposerKeyboard';
import { useComposerMedia } from './hooks/useComposerMedia';
import { useComposerGallery } from './hooks/useComposerGallery';

// Components
import { AttachmentPreview } from '../AttachmentPreview';
import { VoiceRecorder } from '../VoiceRecorder';
import { PollCreationModal } from '../PollCreationModal';
import { ReplyPreview } from '../ReplyPreview';
import { FullEmojiPicker } from '../FullEmojiPicker';
import { ContactPicker } from '../ContactPicker/ContactPicker';
import { PermissionInfoModal } from './components/PermissionInfoModal';
import { RoutePostComposerModal } from './components/RoutePostComposerModal';
import { AttachmentSheet } from './components/AttachmentSheet';
import { AttachIcon } from '@shared/ui/Icon/AttachIcon';
import { CameraIcon } from '@shared/ui/Icon/CameraIcon';
import { audioManager } from '@entities/chat/lib/audioManager';

const isImageMime = (mime = '', name = '') =>
  String(mime).startsWith('image/') || /\.(jpe?g|png|webp|heic|gif)$/i.test(name);

const isVideoMime = (mime = '', name = '') =>
  String(mime).startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(name);

// ============ MEMOIZED COMPONENTS ============

const ComposerModals = memo(({
  isRecording,
  showPollModal,
  showContactPicker,
  onCancelRecording,
  onSendVoice,
  onClosePollModal,
  onCloseContactPicker,
  onCreatePoll,
  onSelectContact,
  roomId,
  styles,
}) => (
  <>
    <Modal
      visible={isRecording}
      transparent={true}
      animationType="fade"
      onRequestClose={onCancelRecording}
    >
      <View style={styles.recordingModalOverlay}>
        <VoiceRecorder
          onSend={onSendVoice}
          onCancel={onCancelRecording}
          roomId={roomId}
        />
      </View>
    </Modal>

    <PollCreationModal
      visible={showPollModal}
      onClose={onClosePollModal}
      onSubmit={onCreatePoll}
    />

    <ContactPicker
      visible={showContactPicker}
      onClose={onCloseContactPicker}
      onSelect={onSelectContact}
    />
  </>
));

// ============ MAIN COMPONENT ============

export const Composer = memo(({
  roomId,
  ensureRoomId,
  onTyping,
  replyTo,
  onCancelReply,
  disabled = false,
  participantsById,
  participants,
  autoFocus = false,
  maxImages = 10,
  allowRoutePost = false,
  onRouteSent,
}) => {
  const { colors, isDark } = useTheme();
  const currentUser = useSelector((state) => state.auth?.user);
  const allowVideoSend = canSendChatVideo(currentUser);
  const [showVideoNoteRecorder, setShowVideoNoteRecorder] = useState(false);
  const cameraLongPressRef = useRef(false);
  const lastKeyboardHeightRef = useRef(0);
  const sheetHeightAnim = useRef(new Animated.Value(0)).current;
  const { height: windowHeight } = useWindowDimensions();
  const [sheetExpanded, setSheetExpanded] = useState(false);

  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  // ============ STATE ============

  const state = useComposerState(disabled);
  const [permissionModalVisible, setPermissionModalVisible] = useState(false);
  const [permissionType, setPermissionType] = useState('photos');
  const [showContactPicker, setShowContactPicker] = useState(false);
  const [showRouteComposer, setShowRouteComposer] = useState(false);

  const {
    text,
    setText,
    files,
    captions,
    onRemoveFile,
    isRecording,
    setIsRecording,
    showAttachmentMenu,
    setShowAttachmentMenu,
    showPollModal,
    setShowPollModal,
    showEmojiPicker,
    setShowEmojiPicker,
    isKeyboardVisible,
    setIsKeyboardVisible,
    setPendingAction,
    isSendingRef,
    typingTimeoutRef,
    textInputRef,
    isSwitchingToKeyboardRef,
    isSwitchingToEmojiRef,
    canSend,
    showVoiceButton,
    clearForm,
  } = state;

  // ============ TYPING ============

  const typing = useComposerTyping({
    roomId,
    onTyping,
    typingTimeoutRef,
    disabled,
  });

  // ============ SEND ============

  const send = useComposerSend({
    roomId,
    ensureRoomId,
    replyTo,
    onCancelReply,
    isSendingRef,
    stopTyping: typing.stopTyping,
  });

  // ============ KEYBOARD ============

  const keyboard = useComposerKeyboard({
    textInputRef,
    autoFocus,
    showEmojiPicker,
    setShowEmojiPicker,
    showAttachmentMenu,
    setShowAttachmentMenu,
    setIsKeyboardVisible,
    isSwitchingToKeyboardRef,
    isSwitchingToEmojiRef,
    disabled,
  });

  useEffect(() => {
    if (keyboard.keyboardHeight > 0) {
      lastKeyboardHeightRef.current = keyboard.keyboardHeight;
    }
  }, [keyboard.keyboardHeight]);

  const collapsedPanelHeight = Math.max(
    lastKeyboardHeightRef.current,
    Math.round(windowHeight * 0.46),
    360,
  );
  const expandedPanelHeight = Math.max(
    collapsedPanelHeight + 96,
    Math.round(windowHeight * 0.82),
  );
  const panelHeight = sheetExpanded ? expandedPanelHeight : collapsedPanelHeight;

  useEffect(() => {
    if (!showAttachmentMenu) {
      setSheetExpanded(false);
    }
  }, [showAttachmentMenu]);

  useEffect(() => {
    Animated.timing(sheetHeightAnim, {
      toValue: showAttachmentMenu ? panelHeight : 0,
      duration: 220,
      useNativeDriver: false,
    }).start();
  }, [panelHeight, sheetHeightAnim, showAttachmentMenu]);

  // ============ PERMISSION HANDLERS ============

  const handleShowPermissionModal = useCallback((type) => {
    setPermissionType(type);
    setPermissionModalVisible(true);
  }, []);

  const handleClosePermissionModal = useCallback(() => {
    setPermissionModalVisible(false);
  }, []);

  // ============ MEDIA ============

  const media = useComposerMedia({
    disabled,
    setFiles: state.setFiles,
    setShowAttachmentMenu,
    setPendingAction,
    setShowPollModal,
    onShowPermissionModal: handleShowPermissionModal,
    maxImages,
  });

  const gallery = useComposerGallery({
    enabled: showAttachmentMenu,
    allowVideo: allowVideoSend,
  });

  const selectedGalleryIds = useMemo(() => {
    const ids = new Set();
    files.forEach((file) => {
      if (file.galleryId) ids.add(file.galleryId);
    });
    return ids;
  }, [files]);

  const runAfterPanelClose = useCallback((action) => {
    setShowAttachmentMenu(false);
    setTimeout(action, Platform.OS === 'ios' ? 80 : 40);
  }, [setShowAttachmentMenu]);

  const handleExpandSheet = useCallback(() => {
    setSheetExpanded(true);
  }, []);

  const handleCollapseSheet = useCallback(() => {
    setSheetExpanded(false);
  }, []);

  const handleCloseSheet = useCallback(() => {
    setShowAttachmentMenu(false);
  }, [setShowAttachmentMenu]);

  // ============ HANDLERS ============

  const handleChangeText = useCallback((value) => {
    typing.handleTextChange(setText, text, value);
  }, [typing, setText, text]);

  const handleSend = useCallback(() => {
    setShowAttachmentMenu(false);
    send.handleSend(text, files, captions, clearForm);
  }, [send, text, files, captions, clearForm, setShowAttachmentMenu]);

  const handleEmojiSelect = useCallback((emoji) => {
    setText((prevText) => prevText + emoji);
  }, [setText]);

  const handleAttachPress = useCallback(() => {
    if (disabled) return;

    if (showAttachmentMenu) {
      setShowAttachmentMenu(false);
      isSwitchingToKeyboardRef.current = true;
      textInputRef.current?.focus();
      setTimeout(() => {
        isSwitchingToKeyboardRef.current = false;
      }, 300);
      return;
    }

    setShowEmojiPicker(false);
    textInputRef.current?.blur();
    Keyboard.dismiss();
    setShowAttachmentMenu(true);
  }, [
    disabled,
    showAttachmentMenu,
    setShowAttachmentMenu,
    setShowEmojiPicker,
    textInputRef,
    isSwitchingToKeyboardRef,
  ]);

  const handleStartRecording = useCallback(async () => {
    if (disabled) return;

    try {
      const currentPermission = await getRecordingPermissionsAsync();

      if (currentPermission.granted) {
        try {
          await audioManager.stopAll();
        } catch (_) {}
        setIsRecording(true);
        return;
      }

      const permission = await requestRecordingPermissionsAsync();
      if (permission.granted) {
        try {
          await audioManager.stopAll();
        } catch (_) {}
        setIsRecording(true);
        return;
      }

      setPermissionType('microphone');
      setPermissionModalVisible(true);
    } catch (error) {
      console.error('Ошибка при проверке разрешения микрофона:', error);
    }
  }, [disabled, setIsRecording]);

  const handleCancelRecording = useCallback(() => {
    setIsRecording(false);
  }, [setIsRecording]);

  const handleSendVoice = useCallback(async (voiceData) => {
    setIsRecording(false);
    await send.sendVoiceMessage(voiceData);
  }, [setIsRecording, send]);

  const sendPickedVideo = useCallback(async (video) => {
    if (!allowVideoSend || !video) return;
    if (video.duration && video.duration > CHAT_VIDEO_MAX_DURATION_SEC) {
      Alert.alert('Видео', 'Можно отправить видео длительностью до 10 минут');
      return;
    }
    if (video.size && video.size > CHAT_VIDEO_MAX_BYTES) {
      Alert.alert('Видео', 'Видео слишком большое');
      return;
    }
    await send.sendVideoMessage(video, 'VIDEO', text.trim());
    state.clearForm?.();
  }, [allowVideoSend, send, text, state]);

  const handleSendVideoNote = useCallback(async (videoData) => {
    setShowVideoNoteRecorder(false);
    if (!videoData?.uri) return;
    if (videoData.duration && videoData.duration > CHAT_VIDEO_MAX_DURATION_SEC) {
      Alert.alert('Видеосообщение', 'Можно отправить видеокружок длительностью до 10 минут');
      return;
    }
    if (videoData.size && videoData.size > CHAT_VIDEO_NOTE_MAX_BYTES) {
      Alert.alert('Видеосообщение', 'Видеосообщение слишком большое');
      return;
    }
    await send.sendVideoMessage(videoData, 'VIDEO_NOTE');
  }, [send]);

  const handleOpenVideoNote = useCallback(() => {
    if (disabled || !allowVideoSend) return;
    setShowAttachmentMenu(false);
    setShowEmojiPicker(false);
    Keyboard.dismiss();
    setShowVideoNoteRecorder(true);
  }, [allowVideoSend, disabled, setShowAttachmentMenu, setShowEmojiPicker]);

  const handleCameraPress = useCallback(() => {
    if (cameraLongPressRef.current) {
      cameraLongPressRef.current = false;
      return;
    }
    media.takePhoto();
  }, [media]);

  const handleCameraLongPress = useCallback(() => {
    cameraLongPressRef.current = true;
    handleOpenVideoNote();
  }, [handleOpenVideoNote]);

  const handleCreatePoll = useCallback(async (pollData) => {
    setShowPollModal(false);
    await send.sendPollMessage(pollData);
  }, [setShowPollModal, send]);

  const handlePollPress = useCallback(() => {
    runAfterPanelClose(() => setShowPollModal(true));
  }, [runAfterPanelClose, setShowPollModal]);

  const handleContactPress = useCallback(async () => {
    setShowAttachmentMenu(false);

    try {
      const { status: currentStatus } = await Contacts.getPermissionsAsync();

      if (currentStatus === 'granted') {
        setShowContactPicker(true);
      } else if (currentStatus === 'undetermined') {
        const permission = await Contacts.requestPermissionsAsync();
        if (permission.granted) {
          setShowContactPicker(true);
        } else {
          setPermissionType('contacts');
          setPermissionModalVisible(true);
        }
      } else {
        setPermissionType('contacts');
        setPermissionModalVisible(true);
      }
    } catch (error) {
      console.error('Ошибка при проверке разрешения контактов:', error);
    }
  }, [setShowAttachmentMenu]);

  const handleSelectContact = useCallback(async (contactUser) => {
    setShowContactPicker(false);
    await send.sendContactMessage(contactUser);
  }, [send]);

  const handleCloseContactPicker = useCallback(() => {
    setShowContactPicker(false);
  }, []);

  const handleRoutePress = useCallback(() => {
    runAfterPanelClose(() => setShowRouteComposer(true));
  }, [runAfterPanelClose]);

  const handleRouteSubmit = useCallback(async ({ routes, file, text: routeText }) => {
    const batch = Array.isArray(routes) && routes.length
      ? routes
      : (file && routeText ? [{ file, text: routeText }] : []);
    if (!batch.length) return;
    setShowRouteComposer(false);
    batch.forEach((route) => {
      send.sendImageMessages([route.file], route.text);
    });
    const texts = batch.map((route) => route.text).filter(Boolean);
    setTimeout(() => onRouteSent?.(texts), 280);
  }, [onRouteSent, send]);

  const handleGalleryPress = useCallback(() => {
    runAfterPanelClose(() => {
      media.pickImages({
        allowVideo: allowVideoSend,
        onPickVideo: sendPickedVideo,
      });
    });
  }, [allowVideoSend, media, runAfterPanelClose, sendPickedVideo]);

  const handlePanelCameraPress = useCallback(() => {
    runAfterPanelClose(() => media.takePhoto());
  }, [media, runAfterPanelClose]);

  const handleDocumentPress = useCallback(async () => {
    setShowAttachmentMenu(false);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      const mime = asset.mimeType || '';
      const name = asset.name || '';

      if (isImageMime(mime, name)) {
        const prepared = await prepareChatImages([{
          uri: asset.uri,
          name: name || `document_${Date.now()}.jpg`,
          type: mime || 'image/jpeg',
          mimeType: mime || 'image/jpeg',
          size: asset.size,
        }]);
        state.setFiles((prev) => [...prev, ...prepared]);
        return;
      }

      if (isVideoMime(mime, name)) {
        await sendPickedVideo({
          uri: asset.uri,
          mimeType: mime || 'video/mp4',
          type: mime || 'video/mp4',
          size: asset.size,
        });
        return;
      }

      Alert.alert('Документ', 'Сейчас можно отправить изображение или видео. Другие типы файлов пока не поддерживаются.');
    } catch (error) {
      console.error('Ошибка при выборе документа:', error);
    }
  }, [sendPickedVideo, setShowAttachmentMenu, state]);

  const handleSelectGalleryAsset = useCallback(async (asset) => {
    if (disabled || !asset?.uri) return;

    if (isVideoAsset(asset)) {
      if (!allowVideoSend) {
        Alert.alert('Видео', 'Отправка видео недоступна');
        return;
      }
      const localUri = await resolveLibraryAssetUri(asset);
      if (!localUri) {
        Alert.alert('Видео', 'Не удалось открыть выбранное видео');
        return;
      }
      await sendPickedVideo({
        uri: localUri,
        mimeType: 'video/mp4',
        type: 'video/mp4',
        duration: Math.round(asset.duration || 0),
        width: asset.width,
        height: asset.height,
      });
      setShowAttachmentMenu(false);
      return;
    }

    const alreadySelected = files.find((file) => file.galleryId === asset.id);
    if (alreadySelected) {
      state.setFiles((prev) => prev.filter((file) => file.galleryId !== asset.id));
      return;
    }

    if (files.length >= maxImages) {
      Alert.alert('Галерея', `Можно прикрепить не больше ${maxImages} фото`);
      return;
    }

    try {
      const localUri = await resolveLibraryAssetUri(asset);
      const prepared = await prepareChatImages([{
        uri: localUri || asset.uri,
        name: asset.filename || `photo_${Date.now()}.jpg`,
        type: 'image/jpeg',
        mimeType: 'image/jpeg',
      }]);
      state.setFiles((prev) => [
        ...prev,
        ...prepared.map((file) => ({
          ...file,
          galleryId: asset.id,
          galleryUri: asset.uri,
        })),
      ]);
    } catch (error) {
      console.error('Ошибка при выборе фото из галереи:', error);
    }
  }, [allowVideoSend, disabled, files, maxImages, sendPickedVideo, setShowAttachmentMenu, state]);

  const attachmentActions = useMemo(() => {
    const items = [
      { key: 'gallery', icon: 'images', color: '#53BDEB', label: 'Галерея', onPress: handleGalleryPress },
      { key: 'camera', icon: 'camera', color: '#F15C6D', label: 'Камера', onPress: handlePanelCameraPress },
      { key: 'contact', icon: 'person', color: '#53BDEB', label: 'Контакт', onPress: handleContactPress },
      { key: 'document', icon: 'document-text', color: '#7F66FF', label: 'Документ', onPress: handleDocumentPress },
      { key: 'poll', icon: 'stats-chart', color: '#FFBC38', label: 'Опрос', onPress: handlePollPress },
    ];
    if (allowRoutePost) {
      items.push({ key: 'route', icon: 'bus', color: '#00A884', label: 'Маршрут', onPress: handleRoutePress });
    }
    return items;
  }, [
    allowRoutePost,
    handleContactPress,
    handleDocumentPress,
    handleGalleryPress,
    handlePanelCameraPress,
    handlePollPress,
    handleRoutePress,
  ]);

  // ============ COMPUTED VALUES ============

  const inputPlaceholder = useMemo(() => {
    return files.length > 0 ? 'Подпись...' : 'Сообщение';
  }, [files.length]);

  const inputStyle = useMemo(() => (
    [
      styles.input,
      files.length > 0 && styles.inputWithAttachments,
      disabled && styles.inputDisabled,
    ]
  ), [files.length, disabled, styles.input, styles.inputDisabled, styles.inputWithAttachments]);

  const attachIconColor = disabled
    ? (isDark ? colors.textTertiary : '#CCCCCC')
    : (isDark ? colors.textSecondary : '#8696A0');

  // ============ RENDER ============

  return (
    <View style={styles.container}>
      {files.length > 0 && (
        <AttachmentPreview
          files={files}
          onRemove={onRemoveFile}
        />
      )}

      <View style={styles.row}>
        <View style={styles.inputContainer}>
          {replyTo && (
            <View style={styles.replyContainer}>
              <ReplyPreview
                replyTo={replyTo}
                onCancel={onCancelReply}
                isInMessage={false}
                currentUserId={state.currentUserId}
                participantsById={participantsById}
                participants={participants}
              />
            </View>
          )}

          <View style={styles.inputWrapper}>
            {!disabled && (
              <TouchableOpacity
                onPress={keyboard.toggleEmojiPicker}
                style={styles.emojiBtn}
                disabled={disabled}
              >
                <Ionicons
                  name={showEmojiPicker && !isKeyboardVisible ? 'keypad-outline' : 'happy-outline'}
                  size={24}
                  color={disabled
                    ? (isDark ? colors.textTertiary : '#CCCCCC')
                    : (showEmojiPicker && !isKeyboardVisible
                      ? (isDark ? colors.primary : '#00A884')
                      : (isDark ? colors.textSecondary : '#8696A0'))}
                />
              </TouchableOpacity>
            )}

            <TextInput
              ref={textInputRef}
              style={inputStyle}
              placeholder={inputPlaceholder}
              value={text}
              onChangeText={handleChangeText}
              onBlur={typing.handleBlur}
              onFocus={keyboard.handleInputFocus}
              multiline
              scrollEnabled={true}
              placeholderTextColor={isDark ? colors.textTertiary : '#8696A0'}
              keyboardAppearance={isDark ? 'dark' : 'light'}
              editable={!disabled}
            />

            {!disabled && (
              <View style={styles.rightButtons}>
                <TouchableOpacity
                  onPress={handleAttachPress}
                  style={styles.attachBtn}
                  disabled={disabled}
                >
                  {showAttachmentMenu ? (
                    <Ionicons name="keypad-outline" size={22} color={isDark ? colors.primary : '#00A884'} />
                  ) : (
                    <AttachIcon size={22} color={attachIconColor} />
                  )}
                </TouchableOpacity>
                <Pressable
                  onPress={handleCameraPress}
                  onLongPress={handleCameraLongPress}
                  delayLongPress={320}
                  style={styles.cameraBtn}
                  disabled={disabled}
                >
                  <CameraIcon size={22} color={attachIconColor} />
                </Pressable>
              </View>
            )}
          </View>
        </View>

        {showVoiceButton ? (
          <TouchableOpacity onPress={handleStartRecording} style={styles.voiceBtn}>
            <Ionicons name="mic" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={handleSend}
            disabled={!canSend}
            style={[styles.sendBtn, !canSend && styles.sendBtnDisabled]}
          >
            <Ionicons name="send" size={18} color="#FFFFFF" />
          </TouchableOpacity>
        )}
      </View>

      <AttachmentSheet
        visible={showAttachmentMenu}
        heightAnim={sheetHeightAnim}
        expanded={sheetExpanded}
        onExpand={handleExpandSheet}
        onCollapse={handleCollapseSheet}
        onClose={handleCloseSheet}
        actions={attachmentActions}
        assets={gallery.assets}
        loading={gallery.loading}
        loadingMore={gallery.loadingMore}
        unavailable={gallery.unavailable}
        selectedIds={selectedGalleryIds}
        onSelectAsset={handleSelectGalleryAsset}
        onLoadMore={gallery.loadMore}
        onOpenSystemGallery={handleGalleryPress}
        disabled={disabled}
      />

      <ComposerModals
        isRecording={isRecording}
        showPollModal={showPollModal}
        showContactPicker={showContactPicker}
        onCancelRecording={handleCancelRecording}
        onSendVoice={handleSendVoice}
        onClosePollModal={() => setShowPollModal(false)}
        onCloseContactPicker={handleCloseContactPicker}
        onCreatePoll={handleCreatePoll}
        onSelectContact={handleSelectContact}
        roomId={roomId}
        styles={styles}
      />

      <VideoNoteRecorder
        visible={showVideoNoteRecorder}
        onCancel={() => setShowVideoNoteRecorder(false)}
        onSend={handleSendVideoNote}
      />

      <FullEmojiPicker
        visible={showEmojiPicker}
        onClose={() => {}}
        onEmojiSelect={handleEmojiSelect}
      />

      <PermissionInfoModal
        visible={permissionModalVisible}
        onClose={handleClosePermissionModal}
        type={permissionType}
      />

      <RoutePostComposerModal
        visible={showRouteComposer}
        onClose={() => setShowRouteComposer(false)}
        onSubmit={handleRouteSubmit}
      />
    </View>
  );
});

// ============ STYLES ============

const createStyles = (colors, isDark) => StyleSheet.create({
  container: {
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    paddingBottom: Platform.OS === 'ios' ? 8 : 4,
  },
  replyContainer: {
    backgroundColor: isDark ? colors.surfaceElevated : '#F0F0F0',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: isDark ? colors.divider : '#E0E0E0',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  inputContainer: {
    flex: 1,
    backgroundColor: isDark ? '#1F2C34' : 'rgba(255, 255, 255, 0.96)',
    borderRadius: 24,
    marginRight: 8,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: isDark ? 0.35 : 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    minHeight: 48,
  },
  emojiBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 120,
    paddingHorizontal: 8,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8,
    fontSize: 16,
    lineHeight: 20,
    color: isDark ? colors.textPrimary : '#000000',
    textAlignVertical: 'center',
  },
  inputWithAttachments: {
    maxHeight: 84,
  },
  inputDisabled: {
    opacity: 0.5,
    backgroundColor: isDark ? colors.surface : '#f5f5f5',
  },
  rightButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 6,
  },
  attachBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: isDark ? colors.primary : '#00A884',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0.4 : 0.2,
    shadowRadius: 3,
    elevation: 3,
  },
  sendBtnDisabled: {
    backgroundColor: isDark ? colors.surfaceElevated : 'rgba(176, 190, 197, 0.8)',
  },
  voiceBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: isDark ? colors.primary : '#00A884',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: isDark ? 0.4 : 0.2,
    shadowRadius: 3,
    elevation: 3,
  },
  recordingModalOverlay: {
    flex: 1,
    backgroundColor: isDark ? 'rgba(0, 0, 0, 0.7)' : 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
});

export default Composer;
