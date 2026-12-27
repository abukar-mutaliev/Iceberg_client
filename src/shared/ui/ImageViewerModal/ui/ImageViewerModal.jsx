import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import {
  View,
  StyleSheet,
  StatusBar,
  Text,
  ActivityIndicator,
  Image,
  Dimensions,
  Platform,
  Modal,
  FlatList,
  Animated,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PanGestureHandler,
  PinchGestureHandler,
  State,
  FlatList as GestureFlatList,
  GestureHandlerRootView,
  TouchableOpacity,
} from 'react-native-gesture-handler';
import { MoreVertical, Download, ChevronLeft, ChevronRight } from 'lucide-react-native';
import Constants from 'expo-constants';

import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Asset, getPermissionsAsync, requestPermissionsAsync } from 'expo-media-library';
import { saveToLibraryAsync } from 'expo-media-library/legacy';
import * as FileSystem from 'expo-file-system/legacy';

import { getImageUrl } from '@shared/api/api';
import { useCustomAlert } from '@shared/ui/CustomAlert/CustomAlertProvider';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const writableDirectory = () => FileSystem.documentDirectory || FileSystem.cacheDirectory;

const extensionFromUri = (sourceUri) => {
  const cleanUri = String(sourceUri || '').split('?')[0];
  const match = cleanUri.match(/\.([a-z0-9]+)$/i);
  return match ? match[1].toLowerCase() : '';
};

const readFileHeader = async (fileUri) => {
  try {
    const base64Header = await FileSystem.readAsStringAsync(fileUri, {
      encoding: FileSystem.EncodingType.Base64,
      length: 32,
      position: 0,
    });
    return atob(base64Header);
  } catch {
    return '';
  }
};

const detectImageKind = (header) => {
  if (!header) return 'unknown';
  if (header.charCodeAt(0) === 0xff && header.charCodeAt(1) === 0xd8) return 'jpeg';
  if (header.charCodeAt(0) === 0x89 && header.slice(1, 4) === 'PNG') return 'png';
  if (header.startsWith('GIF8')) return 'gif';
  if (header.length >= 12 && header.slice(0, 4) === 'RIFF' && header.slice(8, 12) === 'WEBP') {
    return 'webp';
  }
  if (header.length >= 8 && header.slice(4, 8) === 'ftyp') return 'heic';
  return 'unknown';
};

/**
 * Photos на iPad не импортирует webp и файл из Cache с «чужим» расширением.
 * Для галереи оставляем gif как есть, остальное приводим к обычному JPEG.
 */
const prepareForPhotoLibrary = async (localUri) => {
  const header = await readFileHeader(localUri);
  const kind = detectImageKind(header);
  const extension = extensionFromUri(localUri);

  if (kind === 'gif' || extension === 'gif') {
    if (extension === 'gif') {
      return { uri: localUri, extraCleanup: false };
    }
    const dest = `${writableDirectory()}img_${Date.now()}.gif`;
    await FileSystem.copyAsync({ from: localUri, to: dest });
    return { uri: dest, extraCleanup: true };
  }

  const converted = await manipulateAsync(localUri, [], {
    compress: 0.92,
    format: SaveFormat.JPEG,
  });
  return { uri: converted.uri, extraCleanup: true };
};

/* ───────────────────────────── Overlay ───────────────────────────── */

const ViewerOverlay = ({ 
  images, 
  title, 
  onClose, 
  headerRight, 
  currentIndex,
}) => {
  const insets = useSafeAreaInsets();
  const { showError, showSuccess } = useCustomAlert();

  const [menuVisible, setMenuVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  const uri = images[currentIndex];

  useEffect(() => {
    setMenuVisible(false);
  }, [currentIndex]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  const getTempImagePath = useCallback((sourceUri) => {
    const extension = extensionFromUri(sourceUri);
    const safeExtension = extension ? `.${extension}` : '.jpg';
    return `${writableDirectory()}img_${Date.now()}${safeExtension}`;
  }, []);

  const prepareImageForSaving = useCallback(async (sourceUri) => {
    if (sourceUri.startsWith('file://')) {
      return { localUri: sourceUri, shouldCleanup: false };
    }

    const filePath = getTempImagePath(sourceUri);
    const downloadResult = await FileSystem.downloadAsync(sourceUri, filePath);

    if (!downloadResult?.uri) {
      throw new Error('Не удалось загрузить изображение');
    }

    return { localUri: downloadResult.uri, shouldCleanup: true };
  }, [getTempImagePath]);

  const cleanupTempFile = useCallback(async (fileUri, shouldCleanup) => {
    if (!shouldCleanup || !fileUri?.startsWith('file://')) {
      return;
    }

    try {
      await FileSystem.deleteAsync(fileUri, { idempotent: true });
    } catch (cleanupError) {
      console.log('Ошибка очистки временного файла:', cleanupError);
    }
  }, []);

  const ensureGalleryPermission = useCallback(async () => {
    if (Platform.OS === 'android') {
      return { status: 'granted', granted: true };
    }

    const currentPermission = await getPermissionsAsync(true);

    if (currentPermission.granted || currentPermission.status === 'denied') {
      return currentPermission;
    }

    // На iPad системный диалог доступа, открытый из модалки, часто не появляется.
    // saveToLibraryAsync сам запрашивает разрешение «Добавить фото».
    if (Platform.isPad) {
      return currentPermission;
    }

    return requestPermissionsAsync(true);
  }, []);

  const saveImage = async () => {
    const filesToCleanup = [];

    try {
      if (!uri) {
        throw new Error('Изображение не найдено');
      }

      setLoading(true);
      setMenuVisible(false);
      setNotice(null);

      const preparedImage = await prepareImageForSaving(uri);
      if (preparedImage.shouldCleanup) {
        filesToCleanup.push(preparedImage.localUri);
      }

      let fileToSave = preparedImage.localUri;
      if (Platform.OS === 'ios') {
        try {
          const compatible = await prepareForPhotoLibrary(preparedImage.localUri);
          fileToSave = compatible.uri;
          if (compatible.extraCleanup && compatible.uri !== preparedImage.localUri) {
            filesToCleanup.push(compatible.uri);
          }
        } catch (convertError) {
          console.log('Не удалось перекодировать изображение, сохраняем исходный файл:', convertError);
        }
      }

      await saveToGallery(fileToSave);
    } catch (error) {
      console.error('Ошибка обработки изображения:', error);
      const message = 'Не удалось обработать изображение';
      if (Platform.isPad) {
        setNotice(message);
      }
      showError('Ошибка', message);
    } finally {
      for (const fileUri of filesToCleanup) {
        await cleanupTempFile(fileUri, true);
      }
      setLoading(false);
    }
  };

  const safeTop = Platform.OS === 'ios' ? insets.top : 0;
  const headerHeight = 56 + safeTop;
  const menuTop = headerHeight;

  const saveToGallery = useCallback(async (fileUri) => {
    try {
      if (Constants.appOwnership === 'expo') {
        showError(
          'Недоступно в Expo Go',
          'Сохранение в галерею требует development build. Соберите dev-клиент и запустите его.'
        );
        return;
      }

      const permission = await ensureGalleryPermission();

      if (permission.status === 'denied') {
        const message = 'Для сохранения изображения необходимо разрешение на доступ к галерее';
        if (Platform.isPad) {
          setNotice(message);
        }
        showError('Разрешение не предоставлено', message);
        return;
      }

      await new Promise(resolve => setTimeout(resolve, 100));

      const fileInfo = await FileSystem.getInfoAsync(fileUri);
      if (!fileInfo.exists || !fileInfo.size) {
        throw new Error('Временный файл не найден');
      }

      if (Platform.OS === 'ios') {
        // UIImageWriteToSavedPhotosAlbum читает байты внутри приложения.
        // Asset.create отдаёт Photos путь в Cache — на iPad это отклоняется.
        await saveToLibraryAsync(fileUri);
      } else {
        await Asset.create(fileUri);
      }

      const successMessage = 'Изображение сохранено в галерею';
      if (Platform.isPad) {
        setNotice(successMessage);
      }
      showSuccess('Успешно', successMessage);
    } catch (error) {
      console.error('Ошибка сохранения в галерею:', error);

      let errorMessage = 'Не удалось сохранить изображение в галерею';

      if (error.message?.includes('permission')) {
        errorMessage = 'Нет разрешения на доступ к галерее';
      } else if (error.message?.includes('Invalid argument')) {
        errorMessage = 'Ошибка обработки файла';
      } else if (error.message?.includes('API недоступен')) {
        errorMessage = 'Функция сохранения временно недоступна';
      } else if (error.message?.includes('Все методы')) {
        errorMessage = 'Функция сохранения недоступна на этом устройстве';
      } else if (error.message) {
        errorMessage = error.message;
      }

      if (Platform.isPad) {
        setNotice(errorMessage);
      }
      showError('Ошибка', errorMessage);
    }
  }, [ensureGalleryPermission, showError, showSuccess]);

  return (
    <>
      {/* Header */}
      <View style={[styles.header, { 
        top: 0,
        paddingTop: safeTop,
        paddingBottom: 0,
        height: headerHeight,
      }]}>
        <TouchableOpacity onPress={onClose} style={styles.iconBtn}>
          <Text style={styles.back}>←</Text>
        </TouchableOpacity>

        {title && <Text style={styles.title}>{title}</Text>}

        {images.length > 1 && (
          <Text style={styles.counter}>
            {currentIndex + 1} / {images.length}
          </Text>
        )}

        <TouchableOpacity
          onPress={() => setMenuVisible(v => !v)}
          style={styles.iconBtn}
          disabled={loading}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <MoreVertical color="#fff" size={20} />
          )}
        </TouchableOpacity>
      </View>

      {headerRight && (
        <View style={[styles.headerRight, { 
          top: safeTop 
        }]}>
          {headerRight}
        </View>
      )}

      {/* Menu */}
      {menuVisible && (
        <View style={[styles.menu, { 
          top: menuTop 
        }]}>
          <TouchableOpacity onPress={saveImage} style={styles.menuItem} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Download size={18} color="#fff" />
            <Text style={styles.menuText}>Сохранить</Text>
          </TouchableOpacity>
        </View>
      )}

      {notice && (
        <View style={[styles.notice, { top: menuTop + 8 }]} pointerEvents="none">
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      )}
    </>
  );
};

/* ───────────────────────── Image Viewer ───────────────────────── */

/**
 * Универсальное модальное окно для просмотра изображений с возможностью сохранения
 * @param {boolean} visible - видимость модального окна
 * @param {string} imageUri - URI изображения для отображения (для обратной совместимости)
 * @param {array} imageList - массив URI изображений для просмотра
 * @param {number} initialIndex - начальный индекс изображения
 * @param {function} onClose - функция закрытия модального окна
 * @param {function} onIndexChange - функция изменения индекса изображения
 * @param {string} title - заголовок модального окна (опционально)
 * @param {React.ReactNode} headerRight - дополнительная кнопка в заголовке (опционально)
 */
export const ImageViewerModal = ({
  visible,
  imageUri,
  imageList = [],
  initialIndex = 0,
  onClose,
  onIndexChange,
  title,
  headerRight
}) => {
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const slideWidth = windowWidth || SCREEN_WIDTH;
  const slideHeight = windowHeight || SCREEN_HEIGHT;
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [statusBarHidden, setStatusBarHidden] = useState(false);
  const flatListRef = useRef(null);
  const panGestureRef = useRef(null);
  const pinchGestureRef = useRef(null);
  const isScrolling = useRef(false);
  const isPinchingRef = useRef(false);
  const pinchStartFocalRef = useRef({ x: 0, y: 0, captured: false });
  const gestureModeRef = useRef('undetermined');
  const lastTranslationYRef = useRef(0);
  const lastVelocityYRef = useRef(0);
  const didInitialScrollRef = useRef(false);
  const GalleryList = Platform.OS === 'android' ? GestureFlatList : FlatList;
  const [isVerticalDragging, setIsVerticalDragging] = useState(false);
  const [isPinching, setIsPinching] = useState(false);

  // Анимация для вертикального свайпа (закрытие)
  const translateY = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const backdropOpacity = useRef(new Animated.Value(1)).current;
  const pinchScale = useRef(new Animated.Value(1)).current;
  const pinchTranslateX = useRef(new Animated.Value(0)).current;
  const pinchTranslateY = useRef(new Animated.Value(0)).current;

  // Нормализуем список изображений
  const normalized = useMemo(() => {
    const images = imageList && imageList.length > 0 ? imageList : (imageUri ? [imageUri] : []);
    return images.map(img =>
      img.startsWith('http') || img.startsWith('file://')
        ? img
        : getImageUrl(img),
    );
  }, [imageList, imageUri]);

  // Синхронизируем currentIndex с initialIndex
  useEffect(() => {
    if (initialIndex >= 0 && initialIndex < normalized.length) {
      setCurrentIndex(initialIndex);
    }
  }, [initialIndex, normalized.length]);

  // При изменении видимости модального окна
  useEffect(() => {
    if (visible) {
      // Сбрасываем анимацию при открытии
      translateY.setValue(0);
      opacity.setValue(1);
      backdropOpacity.setValue(1);
      pinchScale.setValue(1);
      pinchTranslateX.setValue(0);
      pinchTranslateY.setValue(0);
      isPinchingRef.current = false;
      pinchStartFocalRef.current.captured = false;
      setIsPinching(false);
      
      const safeIndex = Math.max(0, Math.min(initialIndex, normalized.length - 1));
      setCurrentIndex(safeIndex);

      // Прокручиваем к начальному индексу только при первом открытии (не при смене слайда кнопкой), чтобы избежать бесконечного переключения
      if (
        normalized.length > 1 &&
        flatListRef.current &&
        !didInitialScrollRef.current
      ) {
        didInitialScrollRef.current = true;
        const delay = Platform.OS === 'ios' ? 200 : 100;
        setTimeout(() => {
          flatListRef.current?.scrollToIndex({
            index: safeIndex,
            animated: false,
          });
        }, delay);
      }

      // Скрываем статус-бар на iOS для полноэкранного режима
      if (Platform.OS === 'ios') {
        setStatusBarHidden(true);
      }
    } else {
      didInitialScrollRef.current = false;
      // Возвращаем статус-бар при закрытии
      if (Platform.OS === 'ios') {
        setStatusBarHidden(false);
      }
      // При закрытии сбрасываем все значения
      translateY.setValue(0);
      opacity.setValue(1);
      backdropOpacity.setValue(1);
      pinchScale.setValue(1);
      pinchTranslateX.setValue(0);
      pinchTranslateY.setValue(0);
      isPinchingRef.current = false;
      pinchStartFocalRef.current.captured = false;
      setIsPinching(false);
    }
  }, [visible, initialIndex, normalized.length, translateY, opacity, backdropOpacity, pinchScale, pinchTranslateX, pinchTranslateY]);

  // Обработчик изменения видимого фото при прокрутке
  const handleScroll = useCallback((event) => {
    if (normalized.length <= 1) return;
    
    const slideSize = event.nativeEvent.layoutMeasurement.width;
    const index = Math.round(event.nativeEvent.contentOffset.x / slideSize);

    if (index !== currentIndex && index >= 0 && index < normalized.length) {
      setCurrentIndex(index);
      if (onIndexChange) {
        onIndexChange(index);
      }
    }
  }, [normalized.length, currentIndex, onIndexChange]);

  const scrollToIndex = useCallback((index) => {
    if (!flatListRef.current || normalized.length <= 1) return;
    const safeIndex = Math.max(0, Math.min(index, normalized.length - 1));
    flatListRef.current.scrollToIndex({ index: safeIndex, animated: true });
    setCurrentIndex(safeIndex);
    if (onIndexChange) {
      onIndexChange(safeIndex);
    }
  }, [normalized.length, onIndexChange]);

  const handlePrev = useCallback(() => {
    if (currentIndex > 0) {
      scrollToIndex(currentIndex - 1);
    }
  }, [currentIndex, scrollToIndex]);

  const handleNext = useCallback(() => {
    if (currentIndex < normalized.length - 1) {
      scrollToIndex(currentIndex + 1);
    }
  }, [currentIndex, normalized.length, scrollToIndex]);

  // Отслеживаем начало прокрутки
  const handleScrollBeginDrag = useCallback(() => {
    isScrolling.current = true;
  }, []);

  // Отслеживаем окончание прокрутки
  const handleScrollEndDrag = useCallback(() => {
    setTimeout(() => {
      isScrolling.current = false;
    }, 150); // Увеличиваем задержку для Android
  }, []);

  // Обработка ошибки при прокрутке к индексу
  const handleScrollToIndexFailed = useCallback((info) => {
    setTimeout(() => {
      if (flatListRef.current) {
        flatListRef.current.scrollToOffset({
          offset: info.index * slideWidth,
          animated: false,
        });
      }
    }, 100);
  }, [slideWidth]);

  const resetPinch = useCallback((animated = true) => {
    isPinchingRef.current = false;
    pinchStartFocalRef.current.captured = false;
    setIsPinching(false);

    if (!animated) {
      pinchScale.setValue(1);
      pinchTranslateX.setValue(0);
      pinchTranslateY.setValue(0);
      return;
    }

    Animated.parallel([
      Animated.timing(pinchScale, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(pinchTranslateX, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(pinchTranslateY, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
    ]).start();
  }, [pinchScale, pinchTranslateX, pinchTranslateY]);

  const handlePinchEvent = useCallback((event) => {
    const { scale, focalX, focalY } = event.nativeEvent;
    const nextScale = Math.min(4, Math.max(1, scale || 1));
    const centerX = slideWidth / 2;
    const centerY = slideHeight / 2;
    const nextFocalX = focalX ?? centerX;
    const nextFocalY = focalY ?? centerY;

    if (!pinchStartFocalRef.current.captured) {
      pinchStartFocalRef.current = {
        x: nextFocalX,
        y: nextFocalY,
        captured: true,
      };
    }

    const startFocalX = pinchStartFocalRef.current.x;
    const startFocalY = pinchStartFocalRef.current.y;

    pinchScale.setValue(nextScale);
    // Сдвиг пальцев двигает изображение в ту же сторону, чтобы можно было рассмотреть соседние участки.
    pinchTranslateX.setValue((nextFocalX - startFocalX) + (1 - nextScale) * (startFocalX - centerX));
    pinchTranslateY.setValue((nextFocalY - startFocalY) + (1 - nextScale) * (startFocalY - centerY));
  }, [pinchScale, pinchTranslateX, pinchTranslateY, slideWidth, slideHeight]);

  const handlePinchStateChange = useCallback((event) => {
    const { state, focalX, focalY } = event.nativeEvent;

    if (state === State.BEGAN || state === State.ACTIVE) {
      isPinchingRef.current = true;
      setIsPinching(true);

      if (!pinchStartFocalRef.current.captured && focalX != null && focalY != null) {
        pinchStartFocalRef.current = {
          x: focalX,
          y: focalY,
          captured: true,
        };
      }
      return;
    }

    if (state === State.END || state === State.CANCELLED || state === State.FAILED) {
      resetPinch(true);
    }
  }, [resetPinch]);

  useEffect(() => {
    resetPinch(false);
  }, [currentIndex, resetPinch]);

  // Обработчик свайпа вниз
  const handleGestureEvent = useCallback((event) => {
    const { translationY, translationX, velocityY } = event.nativeEvent;

    if (isScrolling.current || isPinchingRef.current) {
      return;
    }

    if (gestureModeRef.current === 'horizontal') {
      return;
    }

    if (gestureModeRef.current === 'undetermined') {
      const absX = Math.abs(translationX);
      const absY = Math.abs(translationY);

      if (absY > absX + 8) {
        gestureModeRef.current = 'vertical';
        setIsVerticalDragging(true);
      } else if (absX > absY + 8) {
        gestureModeRef.current = 'horizontal';
        return;
      }
    }

    if (gestureModeRef.current === 'vertical') {
      lastTranslationYRef.current = translationY;
      lastVelocityYRef.current = velocityY || 0;
      translateY.setValue(translationY);

      const opacityValue = Math.max(0, 1 - Math.abs(translationY) / 400);
      opacity.setValue(opacityValue);

      const fadeDistance = Math.max(140, slideHeight * 0.28);
      const backdropValue = Math.max(0, 1 - Math.abs(translationY) / fadeDistance);
      backdropOpacity.setValue(backdropValue);
    }
  }, [translateY, opacity, backdropOpacity, slideHeight]);

  const handleGestureStateChange = useCallback((event) => {
    const { translationY, state, velocityY, translationX } = event.nativeEvent;

    // В начале жеста сбрасываем флаг прокрутки
    if (state === State.BEGAN) {
      isScrolling.current = false;
      gestureModeRef.current = 'undetermined';
      lastTranslationYRef.current = 0;
      lastVelocityYRef.current = 0;
      setIsVerticalDragging(false);
    }

    // Игнорируем жест если идет горизонтальная прокрутка или щипок
    if ((isScrolling.current || isPinchingRef.current) && (state === State.ACTIVE || state === State.BEGAN)) {
      return;
    }

    // Улучшенная логика определения направления жеста
    if (state === State.ACTIVE) {
      // Если горизонтальное движение значительно больше вертикального,
      // и при этом есть несколько изображений (горизонтальный скролл возможен),
      // считаем это горизонтальным жестом
      if (normalized.length > 1 && Math.abs(translationX) > Math.abs(translationY) * 2) {
        gestureModeRef.current = 'horizontal';
        // Это горизонтальный жест для переключения изображений
        return;
      }

      // Если вертикальное движение больше горизонтального, это вертикальный свайп
      if (Math.abs(translationY) > Math.abs(translationX) + 20) {
        gestureModeRef.current = 'vertical';
        setIsVerticalDragging(true);
        // Обновляем непрозрачность в зависимости от расстояния свайпа
        const opacityValue = Math.max(0, 1 - Math.abs(translationY) / 400);
        opacity.setValue(opacityValue);

        const fadeDistance = Math.max(140, slideHeight * 0.28);
        const backdropValue = Math.max(0, 1 - Math.abs(translationY) / fadeDistance);
        backdropOpacity.setValue(backdropValue);
      }
    } else if (state === State.END || state === State.CANCELLED || state === State.FAILED) {
      setIsVerticalDragging(false);
      // Если был горизонтальный скролл, возвращаем на место
      if (isScrolling.current || gestureModeRef.current === 'horizontal') {
        Animated.parallel([
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
            tension: 50,
            friction: 7,
          }),
          Animated.spring(opacity, {
            toValue: 1,
            useNativeDriver: true,
            tension: 50,
            friction: 7,
          }),
          Animated.spring(backdropOpacity, {
            toValue: 1,
            useNativeDriver: true,
            tension: 50,
            friction: 7,
          }),
        ]).start();
        return;
      }

    // Для Android используем более низкие пороги
      const threshold = Platform.OS === 'android' ? 40 : 100;
      const velocityThreshold = Platform.OS === 'android' ? 150 : 500;
      const effectiveTranslationY = translationY || lastTranslationYRef.current;
      const effectiveVelocityY = velocityY || lastVelocityYRef.current;
      const shouldClose =
        Math.abs(effectiveTranslationY) > threshold ||
        Math.abs(effectiveVelocityY) > velocityThreshold;

      if (shouldClose && effectiveTranslationY > 0) {
        // Закрываем модалку свайпом вниз
        Animated.parallel([
          Animated.timing(translateY, {
            toValue: slideHeight,
            duration: 200,
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 0,
            duration: 200,
            useNativeDriver: true,
          }),
          Animated.timing(backdropOpacity, {
            toValue: 0,
            duration: 160,
            useNativeDriver: true,
          }),
        ]).start(() => {
          onClose();
        });
      } else {
        // Возвращаем на место
        Animated.parallel([
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: true,
            tension: 50,
            friction: 7,
          }),
          Animated.spring(opacity, {
            toValue: 1,
            useNativeDriver: true,
            tension: 50,
            friction: 7,
          }),
          Animated.spring(backdropOpacity, {
            toValue: 1,
            useNativeDriver: true,
            tension: 50,
            friction: 7,
          }),
        ]).start();
      }
    }
  }, [onClose, opacity, backdropOpacity, translateY, normalized.length, slideHeight]);

  if (!visible || !normalized.length) return null;

  return (
    <Modal
      animationType="fade"
      transparent={true}
      visible={visible}
      onRequestClose={onClose}
      presentationStyle="overFullScreen"
      supportedOrientations={[
        'portrait',
        'portrait-upside-down',
        'landscape',
        'landscape-left',
        'landscape-right',
      ]}
    >
      <StatusBar hidden={statusBarHidden} />

      <GestureHandlerRootView style={styles.container}>
        <Animated.View
          pointerEvents="none"
          style={[styles.backdrop, { opacity: backdropOpacity }]}
        />
        <View style={styles.gestureContainer} pointerEvents="box-none">
        <PanGestureHandler
          ref={panGestureRef}
          onGestureEvent={handleGestureEvent}
          onHandlerStateChange={handleGestureStateChange}
          activeOffsetY={Platform.OS === 'android' ? [-6, 6] : [-10, 10]}
          minPointers={1}
          maxPointers={1}
          enabled={true}
          shouldCancelWhenOutside={false}
          avgTouches={false}
          simultaneousHandlers={[flatListRef, pinchGestureRef]}
        >
          <View style={styles.gestureContainer} collapsable={false}>
            <PinchGestureHandler
              ref={pinchGestureRef}
              onGestureEvent={handlePinchEvent}
              onHandlerStateChange={handlePinchStateChange}
              simultaneousHandlers={[panGestureRef, flatListRef]}
            >
            <Animated.View
              style={[
                styles.animatedContainer,
                {
                  transform: [{ translateY }],
                  opacity,
                },
              ]}
            >
              {/* Галерея фотографий */}
              {normalized.length > 1 ? (
                <GalleryList
                  ref={flatListRef}
                  data={normalized}
                  horizontal
                  pagingEnabled
                  bounces={false}
                  showsHorizontalScrollIndicator={false}
                  onScroll={handleScroll}
                  onScrollBeginDrag={handleScrollBeginDrag}
                  onScrollEndDrag={handleScrollEndDrag}
                  onMomentumScrollEnd={handleScrollEndDrag}
                  scrollEventThrottle={16}
                  onScrollToIndexFailed={handleScrollToIndexFailed}
                  keyExtractor={(item, index) => `image-viewer-${index}`}
                  simultaneousHandlers={[panGestureRef, pinchGestureRef]}
                  scrollEnabled={!isVerticalDragging && !isPinching}
                  renderItem={({ item, index }) => (
                    <View style={[styles.slide, { width: slideWidth, height: slideHeight }]}>
                      <View style={styles.imageWrapper}>
                        <Image
                          key={`img-bg-${index}-${item}`}
                          source={{ uri: item }}
                          style={styles.imageBackground}
                          resizeMode="cover"
                          blurRadius={20}
                          onError={(error) => {
                            console.error('Image load error:', error);
                          }}
                        />
                        <Animated.View
                          style={[
                            styles.imageForeground,
                            index === currentIndex && {
                              transform: [
                                { scale: pinchScale },
                                { translateX: pinchTranslateX },
                                { translateY: pinchTranslateY },
                              ],
                            },
                          ]}
                        >
                          <Image
                            key={`img-${index}-${item}`}
                            source={{ uri: item }}
                            style={styles.imageFill}
                            resizeMode="contain"
                            onError={(error) => {
                              console.error('Image load error:', error);
                            }}
                          />
                        </Animated.View>
                      </View>
                    </View>
                  )}
                  getItemLayout={(data, index) => ({
                    length: slideWidth,
                    offset: slideWidth * index,
                    index,
                  })}
                  nestedScrollEnabled={false}
                  removeClippedSubviews={false}
                />
              ) : (
                /* Одно изображение */
                <View style={[styles.slide, { width: slideWidth, height: slideHeight }]}>
                  <View style={styles.imageWrapper}>
                    <Image
                      key={`single-bg-${normalized[0]}-${visible}`}
                      source={{ uri: normalized[0] }}
                      style={styles.imageBackground}
                      resizeMode="cover"
                      blurRadius={20}
                      onError={(error) => {
                        console.error('Image load error:', error);
                      }}
                    />
                    <Animated.View
                      style={[
                        styles.imageForeground,
                        {
                          transform: [
                            { scale: pinchScale },
                            { translateX: pinchTranslateX },
                            { translateY: pinchTranslateY },
                          ],
                        },
                      ]}
                    >
                      <Image
                        key={`single-${normalized[0]}-${visible}`}
                        source={{ uri: normalized[0] }}
                        style={styles.imageFill}
                        resizeMode="contain"
                        onError={(error) => {
                          console.error('Image load error:', error);
                        }}
                      />
                    </Animated.View>
                  </View>
                </View>
              )}
            </Animated.View>
            </PinchGestureHandler>
          </View>
        </PanGestureHandler>

        <ViewerOverlay
          images={normalized}
          title={title}
          onClose={onClose}
          headerRight={headerRight}
          currentIndex={currentIndex}
        />

        {normalized.length > 1 && (
          <>
            {currentIndex > 0 && (
              <View style={[styles.navArrowSlot, styles.navArrowLeft]} pointerEvents="box-none">
                <TouchableOpacity
                  style={styles.navArrow}
                  containerStyle={styles.navArrowHit}
                  onPress={handlePrev}
                  activeOpacity={0.8}
                >
                  <ChevronLeft size={28} color="#fff" />
                </TouchableOpacity>
              </View>
            )}
            {currentIndex < normalized.length - 1 && (
              <View style={[styles.navArrowSlot, styles.navArrowRight]} pointerEvents="box-none">
                <TouchableOpacity
                  style={styles.navArrow}
                  containerStyle={styles.navArrowHit}
                  onPress={handleNext}
                  activeOpacity={0.8}
                >
                  <ChevronRight size={28} color="#fff" />
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
};

/* ───────────────────────────── Styles ───────────────────────────── */

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.9)',
  },
  animatedContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  gestureContainer: {
    flex: 1,
  },
  slide: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageWrapper: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  imageBackground: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    opacity: 0.9,
  },
  imageForeground: {
    width: '100%',
    height: '100%',
  },
  imageFill: {
    width: '100%',
    height: '100%',
  },
  header: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 100,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.65)',
    height: 56,
  },
  back: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  iconBtn: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 8,
  },
  counter: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '500',
    marginHorizontal: 8,
  },
  headerRight: {
    position: 'absolute',
    right: 16,
    zIndex: 101,
  },
  navArrowSlot: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    zIndex: 120,
  },
  navArrowHit: {
    width: 44,
    height: 44,
  },
  navArrow: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowLeft: {
    left: 12,
  },
  navArrowRight: {
    right: 12,
  },
  menu: {
    position: 'absolute',
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.9)',
    borderRadius: 8,
    zIndex: 200,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 8,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
  },
  menuText: {
    color: '#fff',
    marginLeft: 12,
    fontSize: 15,
    fontWeight: '500',
  },
  notice: {
    position: 'absolute',
    left: 24,
    right: 24,
    zIndex: 210,
    backgroundColor: 'rgba(0,0,0,0.88)',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  noticeText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '500',
    textAlign: 'center',
  },
});
