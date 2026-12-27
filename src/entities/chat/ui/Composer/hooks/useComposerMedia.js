import { useCallback } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { prepareChatImages } from '@entities/chat/lib/prepareChatImage';
import { CHAT_VIDEO_MAX_DURATION_SEC } from '@entities/chat/lib/chatVideoLimits';
import { isVideoAsset } from '../lib/resolveLibraryAsset';

// asset.type у пикера — это 'image' | 'video', не MIME.
// asset.fileName на iOS часто остаётся .HEIC после конвертации в JPEG.
const normalizePickedImage = (asset, index) => {
  const mime = String(asset.mimeType || '').toLowerCase();
  const isPng = mime === 'image/png';
  const isWebp = mime === 'image/webp';
  const ext = isPng ? 'png' : isWebp ? 'webp' : 'jpg';
  const type = isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg';
  return {
    uri: asset.uri,
    name: `photo_${Date.now()}_${index}.${ext}`,
    type,
    mimeType: type,
    size: asset.fileSize,
  };
};

/**
 * Хук для работы с медиа (изображения, камера, голосовые сообщения)
 * Обрабатывает выбор изображений из галереи, съемку фото
 * Соответствует требованиям Apple: запрашивает разрешение по действию пользователя,
 * а экран настроек показывается только после отказа
 */
export const useComposerMedia = ({
  disabled,
  setFiles,
  setShowAttachmentMenu,
  setPendingAction,
  setShowPollModal,
  onShowPermissionModal,
  maxImages = 10,
}) => {
  // ============ PICK IMAGES ============
  
  const pickImages = useCallback(async ({ allowVideo = false, onPickVideo } = {}) => {
    if (disabled) return;
    
    try {
      if (Platform.OS === 'android') {
        // Android 13+: используем системный Photo Picker без READ_MEDIA_IMAGES/VIDEO.
        // Широкий доступ к галерее запрещен Google Play для редкого выбора фото.
      } else {
        // PHPicker на iOS открывается и без полного доступа к медиатеке.
        const currentPermission = await ImagePicker.getMediaLibraryPermissionsAsync();
        if (currentPermission.status !== 'granted' && currentPermission.accessPrivileges !== 'limited') {
          const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (permissionResult.status !== 'granted' && permissionResult.accessPrivileges !== 'limited') {
            if (onShowPermissionModal) {
              onShowPermissionModal('photos');
            }
            return;
          }
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: allowVideo ? ['images', 'videos'] : 'images',
        allowsMultipleSelection: true,
        selectionLimit: maxImages,
        quality: 0.9,
        videoMaxDuration: CHAT_VIDEO_MAX_DURATION_SEC,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const videoAsset = result.assets.find((asset) => isVideoAsset(asset));
        if (videoAsset && typeof onPickVideo === 'function') {
          const durationSec = videoAsset.duration ? Math.round(videoAsset.duration / 1000) : 0;
          await onPickVideo({
            uri: videoAsset.uri,
            mimeType: videoAsset.mimeType || 'video/mp4',
            type: videoAsset.mimeType || 'video/mp4',
            size: videoAsset.fileSize,
            duration: durationSec,
            width: videoAsset.width,
            height: videoAsset.height,
          });
        }

        const imageAssets = result.assets.filter((asset) => !isVideoAsset(asset));
        if (imageAssets.length > 0) {
          const selected = imageAssets.map((asset, index) => normalizePickedImage(asset, index));
          const prepared = await prepareChatImages(selected);
          setFiles((prev) => [...prev, ...prepared]);
        }
      }
    } catch (e) {
      console.error('❌ Ошибка при выборе изображений:', e);
    }
  }, [disabled, setFiles, onShowPermissionModal, maxImages]);

  // ============ TAKE PHOTO ============
  
  const takePhoto = useCallback(async () => {
    if (disabled) return;
    
    try {
      if (Platform.OS === 'android') {
        // На Android: автоматический запрос разрешения (как раньше)
        const { status: currentStatus } = await ImagePicker.getCameraPermissionsAsync();
        
        if (currentStatus !== 'granted') {
          const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
          
          if (permissionResult.status !== 'granted') {
            return;
          }
        }
      } else {
        // iOS: сначала запрашиваем разрешение, и только после отказа показываем экран настроек
        const { status: currentStatus } = await ImagePicker.getCameraPermissionsAsync();
        if (currentStatus !== 'granted') {
          const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
          if (permissionResult.status !== 'granted') {
            if (onShowPermissionModal) {
              onShowPermissionModal('camera');
            }
            return;
          }
        }
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: 'images',
        quality: 0.9,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const selected = result.assets.map((asset, index) => normalizePickedImage(asset, index));
        const prepared = await prepareChatImages(selected);
        setFiles((prev) => [...prev, ...prepared]);
      }
    } catch (e) {
      console.error('❌ Ошибка при съемке фото:', e);
    }
  }, [disabled, setFiles, onShowPermissionModal]);

  // ============ HANDLE ATTACHMENT MENU ============
  
  const handleAttachmentMenuClose = useCallback(() => {
    setShowAttachmentMenu(false);
    
    // iOS: используем onDismiss callback через pendingAction
    if (Platform.OS === 'ios') {
      // pendingAction обрабатывается в компоненте через onDismiss
      return;
    }
    
    // Android: можем выполнить действие сразу
    // pendingAction обрабатывается в компоненте
  }, [setShowAttachmentMenu]);

  const handleGalleryPress = useCallback(() => {
    if (Platform.OS === 'ios') {
      setPendingAction('gallery');
      setShowAttachmentMenu(false);
    } else {
      setShowAttachmentMenu(false);
      setTimeout(() => pickImages(), 50);
    }
  }, [setPendingAction, setShowAttachmentMenu, pickImages]);

  const handleCameraPress = useCallback(() => {
    if (Platform.OS === 'ios') {
      setPendingAction('camera');
      setShowAttachmentMenu(false);
    } else {
      setShowAttachmentMenu(false);
      setTimeout(() => takePhoto(), 50);
    }
  }, [setPendingAction, setShowAttachmentMenu, takePhoto]);

  const handlePollPress = useCallback(() => {
    if (Platform.OS === 'ios') {
      setPendingAction('poll');
      setShowAttachmentMenu(false);
    } else {
      setShowAttachmentMenu(false);
      setShowPollModal(true);
    }
  }, [setPendingAction, setShowAttachmentMenu, setShowPollModal]);

  const pickVideo = useCallback(async () => {
    if (disabled) return;

    try {
      if (Platform.OS !== 'android') {
        const currentPermission = await ImagePicker.getMediaLibraryPermissionsAsync();
        if (currentPermission.status !== 'granted' && currentPermission.accessPrivileges !== 'limited') {
          const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (permissionResult.status !== 'granted' && permissionResult.accessPrivileges !== 'limited') {
            if (onShowPermissionModal) {
              onShowPermissionModal('photos');
            }
            return null;
          }
        }
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        allowsMultipleSelection: false,
        videoMaxDuration: CHAT_VIDEO_MAX_DURATION_SEC,
        quality: 0.8,
      });

      if (result.canceled || !result.assets?.[0]) return null;
      const asset = result.assets[0];
      const durationSec = asset.duration ? Math.round(asset.duration / 1000) : 0;
      return {
        uri: asset.uri,
        mimeType: asset.mimeType || 'video/mp4',
        type: asset.mimeType || 'video/mp4',
        size: asset.fileSize,
        duration: durationSec,
        width: asset.width,
        height: asset.height,
      };
    } catch (e) {
      console.error('❌ Ошибка при выборе видео:', e);
      return null;
    }
  }, [disabled, onShowPermissionModal]);

  const handleVideoPress = useCallback(() => {
    if (Platform.OS === 'ios') {
      setPendingAction('video');
      setShowAttachmentMenu(false);
    } else {
      setShowAttachmentMenu(false);
    }
  }, [setPendingAction, setShowAttachmentMenu]);

  const handleVideoNotePress = useCallback(() => {
    if (Platform.OS === 'ios') {
      setPendingAction('videoNote');
      setShowAttachmentMenu(false);
    } else {
      setShowAttachmentMenu(false);
    }
  }, [setPendingAction, setShowAttachmentMenu]);

  return {
    pickImages,
    takePhoto,
    pickVideo,
    handleAttachmentMenuClose,
    handleGalleryPress,
    handleCameraPress,
    handlePollPress,
    handleVideoPress,
    handleVideoNotePress,
  };
};

