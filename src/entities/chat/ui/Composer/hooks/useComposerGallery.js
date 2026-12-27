import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { getPermissionsAsync, requestPermissionsAsync } from 'expo-media-library';
import { getAssetsAsync, MediaType, SortBy } from 'expo-media-library/legacy';
import { createVideoPreview, isVideoAsset, resolveLibraryAssetUri } from '../lib/resolveLibraryAsset';

const PAGE_SIZE = 48;

const normalizeAsset = (asset) => ({
  id: asset.id,
  uri: asset.uri,
  mediaType: isVideoAsset(asset) ? 'video' : (asset.mediaType || 'photo'),
  duration: asset.duration || 0,
  width: asset.width,
  height: asset.height,
  filename: asset.filename,
  creationTime: asset.creationTime || 0,
  previewUri: asset.previewUri,
  previewSource: asset.previewSource,
});

const mergeRecentAssets = (photos = [], videos = []) => {
  const byId = new Map();
  [...photos, ...videos].forEach((asset) => {
    if (!asset?.id) return;
    const previous = byId.get(asset.id);
    const next = normalizeAsset(asset);
    byId.set(asset.id, {
      ...next,
      previewUri: asset.previewUri || previous?.previewUri,
      previewSource: asset.previewSource || previous?.previewSource,
    });
  });
  return Array.from(byId.values()).sort((a, b) => (b.creationTime || 0) - (a.creationTime || 0));
};

const resolvePreviewSources = async (items, requestId, requestIdRef, setAssets) => {
  if (Platform.OS !== 'ios' || !items.length) return;

  const queue = [...items];
  const workers = Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (queue.length) {
      const item = queue.shift();
      if (!item || requestIdRef.current !== requestId) return;

      const localUri = await resolveLibraryAssetUri(item);
      let previewSource = { uri: item.uri };

      if (item.mediaType === 'video') {
        const thumbnail = await createVideoPreview(localUri || item.uri);
        if (thumbnail) previewSource = thumbnail;
      } else if (localUri) {
        previewSource = { uri: localUri };
      }

      if (requestIdRef.current !== requestId) return;
      setAssets((prev) => prev.map((asset) => (
        asset.id === item.id
          ? { ...asset, previewUri: localUri, previewSource }
          : asset
      )));
    }
  });

  await Promise.all(workers);
};

/**
 * Загружает недавние фото и видео для сетки вложений как в WhatsApp.
 * На Android без READ_MEDIA_* запрос может не сработать — тогда UI показывает запасной выбор через системный пикер.
 */
export const useComposerGallery = ({ enabled, allowVideo }) => {
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const cursorRef = useRef(null);
  const videoCursorRef = useRef(null);
  const photoHasNextRef = useRef(false);
  const videoHasNextRef = useRef(false);
  const requestIdRef = useRef(0);

  const ensurePermission = useCallback(async () => {
    try {
      const current = await getPermissionsAsync(false, allowVideo ? ['photo', 'video'] : ['photo']);
      if (current.granted || current.accessPrivileges === 'limited') {
        return true;
      }
      if (current.status === 'denied' && current.canAskAgain === false) {
        return false;
      }
      const requested = await requestPermissionsAsync(false, allowVideo ? ['photo', 'video'] : ['photo']);
      return Boolean(requested.granted || requested.accessPrivileges === 'limited');
    } catch (error) {
      console.log('useComposerGallery: нет доступа к медиатеке', error?.message || error);
      return false;
    }
  }, [allowVideo]);

  const loadPage = useCallback(async ({ reset = false } = {}) => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    if (reset) {
      setLoading(true);
      cursorRef.current = null;
      videoCursorRef.current = null;
      photoHasNextRef.current = false;
      videoHasNextRef.current = false;
    } else {
      setLoadingMore(true);
    }

    try {
      const allowed = await ensurePermission();
      if (!allowed) {
        if (requestIdRef.current !== requestId) return;
        setUnavailable(true);
        setAssets([]);
        setHasNextPage(false);
        return;
      }

      let photoPage = { assets: [], hasNextPage: false, endCursor: cursorRef.current };
      if (reset || photoHasNextRef.current) {
        photoPage = await getAssetsAsync({
          first: PAGE_SIZE,
          after: reset ? undefined : cursorRef.current || undefined,
          mediaType: MediaType.photo,
          sortBy: [[SortBy.creationTime, false]],
        });
      }

      let videoPage = { assets: [], hasNextPage: false, endCursor: videoCursorRef.current };
      if (allowVideo && (reset || videoHasNextRef.current)) {
        videoPage = await getAssetsAsync({
          first: PAGE_SIZE,
          after: reset ? undefined : videoCursorRef.current || undefined,
          mediaType: MediaType.video,
          sortBy: [[SortBy.creationTime, false]],
        });
      }

      if (requestIdRef.current !== requestId) return;

      const nextAssets = mergeRecentAssets(photoPage.assets || [], videoPage.assets || []);
      setUnavailable(false);
      setAssets((prev) => (reset ? nextAssets : mergeRecentAssets(prev, nextAssets)));
      photoHasNextRef.current = Boolean(photoPage.hasNextPage);
      videoHasNextRef.current = Boolean(videoPage.hasNextPage);
      setHasNextPage(photoHasNextRef.current || videoHasNextRef.current);
      cursorRef.current = photoPage.endCursor || null;
      videoCursorRef.current = videoPage.endCursor || null;

      resolvePreviewSources(nextAssets, requestId, requestIdRef, setAssets).catch((error) => {
        console.log('useComposerGallery: не удалось подготовить превью', error?.message || error);
      });
    } catch (error) {
      console.log('useComposerGallery: не удалось загрузить галерею', {
        platform: Platform.OS,
        message: error?.message || error,
      });
      if (requestIdRef.current !== requestId) return;
      setUnavailable(true);
      if (reset) setAssets([]);
      setHasNextPage(false);
    } finally {
      if (requestIdRef.current === requestId) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [allowVideo, ensurePermission]);

  useEffect(() => {
    if (!enabled) return undefined;
    loadPage({ reset: true });
    return undefined;
  }, [enabled, loadPage]);

  const loadMore = useCallback(() => {
    if (!enabled || loading || loadingMore || !hasNextPage || unavailable) return;
    loadPage({ reset: false });
  }, [enabled, hasNextPage, loadPage, loading, loadingMore, unavailable]);

  return {
    assets,
    loading,
    loadingMore,
    hasNextPage,
    unavailable,
    loadMore,
    reload: () => loadPage({ reset: true }),
  };
};
