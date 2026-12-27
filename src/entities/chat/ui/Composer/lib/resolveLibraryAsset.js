import { Platform } from 'react-native';
import { getAssetInfoAsync } from 'expo-media-library/legacy';
import { createVideoPlayer } from 'expo-video';

const videoPreviewCache = new Map();

export const isVideoAsset = (asset) => {
  const mediaType = String(asset?.mediaType || asset?.type || '').toLowerCase();
  const mime = String(asset?.mimeType || '').toLowerCase();
  if (mediaType === 'video' || mediaType === 'pairedvideo') return true;
  if (mime.startsWith('video/')) return true;
  return Number(asset?.duration) > 0 && mediaType !== 'photo' && mediaType !== 'image';
};

const waitForPlayerReady = (player, timeoutMs = 8000) => new Promise((resolve, reject) => {
  if (player.status === 'readyToPlay') {
    resolve();
    return;
  }

  const startedAt = Date.now();
  const timer = setInterval(() => {
    if (player.status === 'readyToPlay') {
      clearInterval(timer);
      resolve();
      return;
    }
    if (player.status === 'error' || Date.now() - startedAt > timeoutMs) {
      clearInterval(timer);
      reject(new Error('Не удалось подготовить превью видео'));
    }
  }, 40);
});

export const createVideoPreview = async (uri) => {
  if (!uri) return null;
  if (videoPreviewCache.has(uri)) return videoPreviewCache.get(uri);

  const player = createVideoPlayer({ uri });
  try {
    await waitForPlayerReady(player);
    const [thumbnail] = await player.generateThumbnailsAsync(0.1, { maxWidth: 240 });
    if (thumbnail) {
      videoPreviewCache.set(uri, thumbnail);
      return thumbnail;
    }
    return null;
  } catch (error) {
    console.log('createVideoPreview: не удалось сделать кадр', error?.message || error);
    return null;
  } finally {
    player.release?.();
  }
};

export const resolveLibraryAssetUri = async (asset) => {
  if (!asset) return null;
  if (Platform.OS !== 'ios') return asset.uri || null;

  try {
    const info = await getAssetInfoAsync(asset.id || asset.uri, {
      shouldDownloadFromNetwork: true,
    });
    return info?.localUri || asset.uri || null;
  } catch (error) {
    console.log('resolveLibraryAssetUri: не удалось получить локальный файл', error?.message || error);
    return asset.uri || null;
  }
};
