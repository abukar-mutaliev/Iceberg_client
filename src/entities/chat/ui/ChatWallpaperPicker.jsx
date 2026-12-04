import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import { isDarkThemeEnabled, palettes } from '@app/styles/themeConfig';
import { CHAT_WALLPAPERS, getChatWallpaper } from '../lib/chatWallpapers';
import { setChatWallpaper, useChatWallpaperSelection } from '../hooks/useChatWallpaper';
import { ChatWallpaperLayer } from './ChatBackground';

const THEME_TABS = [
  { id: 'light', label: 'Светлая тема' },
  { id: 'dark', label: 'Тёмная тема' },
];

// Свайп вниз за верхнюю часть шторки: закрываем, если протянули дальше порога
// или «смахнули» быстро; иначе шторка возвращается на место.
const SWIPE_CLOSE_DISTANCE = 90;
const SWIPE_CLOSE_VELOCITY = 0.8;
const SWIPE_START_SLOP = 4;
const FALLBACK_SHEET_HEIGHT = 600;

// Цвета пузырей повторяют messageBubble.styles.js, чтобы превью выглядело как реальный чат.
const getPreviewBubbleColors = (theme) =>
  theme === 'dark'
    ? { own: '#005C4B', other: palettes.dark.surfaceElevated, text: palettes.dark.textPrimary }
    : { own: '#DCF8C6', other: '#FFFFFF', text: palettes.light.textPrimary };

const WallpaperPreview = memo(({ wallpaper, theme, styles }) => {
  const bubble = getPreviewBubbleColors(theme);

  return (
    <View style={[styles.preview, { backgroundColor: wallpaper.colors[0] }]}>
      <ChatWallpaperLayer wallpaper={wallpaper} isDark={theme === 'dark'} />
      <View style={[styles.previewBubble, styles.previewBubbleOther, { backgroundColor: bubble.other }]}>
        <Text style={[styles.previewBubbleText, { color: bubble.text }]}>
          Привет! Как тебе новый фон?
        </Text>
      </View>
      <View style={[styles.previewBubble, styles.previewBubbleOwn, { backgroundColor: bubble.own }]}>
        <Text style={[styles.previewBubbleText, { color: bubble.text }]}>Выглядит отлично 👍</Text>
      </View>
    </View>
  );
});

WallpaperPreview.displayName = 'WallpaperPreview';

const WallpaperTile = memo(({ wallpaper, theme, selected, onSelect, styles, accentColor }) => (
  <Pressable
    style={styles.tile}
    onPress={() => onSelect(wallpaper.id)}
    accessibilityRole="button"
    accessibilityState={{ selected }}
    accessibilityLabel={`Фон чата: ${wallpaper.name}`}
  >
    <View style={[styles.tileFrame, selected && { borderColor: accentColor }]}>
      <View style={[styles.tileSwatch, { backgroundColor: wallpaper.colors[0] }]}>
        <ChatWallpaperLayer wallpaper={wallpaper} isDark={theme === 'dark'} />
        {selected && (
          <View style={[styles.tileCheck, { backgroundColor: accentColor }]}>
            <Ionicons name="checkmark" size={14} color="#FFFFFF" />
          </View>
        )}
      </View>
    </View>
    <Text style={[styles.tileLabel, selected && styles.tileLabelSelected]} numberOfLines={1}>
      {wallpaper.name}
    </Text>
  </Pressable>
));

WallpaperTile.displayName = 'WallpaperTile';

/**
 * Содержимое шторки. Монтируется заново при каждом открытии (см. key в
 * ChatWallpaperPicker), поэтому всё состояние здесь — «на одно открытие».
 */
const WallpaperSheet = ({ onClose }) => {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const selection = useChatWallpaperSelection();

  // Начинаем с темы, которая сейчас на экране.
  const activeTheme = isDark ? 'dark' : 'light';
  const [editedTheme, setEditedTheme] = useState(activeTheme);

  // ============ SWIPE TO CLOSE ============
  // ВАЖНО: сдвиг шторки должен совпадать в нативной view и в React-дереве, иначе
  // шторка видна на месте, а Pressable внутри измеряют себя со старым сдвигом
  // (за экраном) и перестают реагировать на нажатия. Отсюда два правила:
  //  1. Анимации только с useNativeDriver: false. После нативной анимации setValue
  //     двигает одну лишь нативную view, мимо React.
  //  2. Значение живёт одно открытие и стартует с нуля — не переиспользовать его
  //     между открытиями и не «сбрасывать» через setValue(0).
  const translateY = useRef(new Animated.Value(0)).current;
  const sheetHeightRef = useRef(FALLBACK_SHEET_HEIGHT);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const handleSheetLayout = useCallback((event) => {
    const height = event?.nativeEvent?.layout?.height;
    if (height) sheetHeightRef.current = height;
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      // Нажатия по крестику остаются у него (он глубже в дереве), а вертикальное
      // движение из любой точки верхней зоны перехватываем на перетаскивание.
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesture) =>
        gesture.dy > SWIPE_START_SLOP && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderMove: (_, gesture) => {
        translateY.setValue(Math.max(0, gesture.dy));
      },
      onPanResponderRelease: (_, gesture) => {
        const shouldClose =
          gesture.dy > SWIPE_CLOSE_DISTANCE ||
          (gesture.dy > SWIPE_START_SLOP && gesture.vy > SWIPE_CLOSE_VELOCITY);

        if (shouldClose) {
          Animated.timing(translateY, {
            toValue: sheetHeightRef.current,
            duration: 180,
            useNativeDriver: false,
          }).start(() => onCloseRef.current?.());
          return;
        }

        Animated.spring(translateY, {
          toValue: 0,
          bounciness: 0,
          useNativeDriver: false,
        }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateY, {
          toValue: 0,
          bounciness: 0,
          useNativeDriver: false,
        }).start();
      },
    }),
  ).current;

  // Затемнение уходит вместе со шторкой, пока её тянут вниз.
  const backdropOpacity = useMemo(
    () =>
      translateY.interpolate({
        inputRange: [0, 400],
        outputRange: [1, 0],
        extrapolate: 'clamp',
      }),
    [translateY],
  );

  const styles = useMemo(() => createStyles(colors), [colors]);

  const wallpapers = CHAT_WALLPAPERS[editedTheme];
  const selectedWallpaper = getChatWallpaper(editedTheme, selection[editedTheme]);

  const handleSelect = useCallback(
    (id) => setChatWallpaper(editedTheme, id),
    [editedTheme],
  );

  const hint = editedTheme === activeTheme
    ? 'Фон сразу применяется ко всем чатам.'
    : `Этот фон появится, когда включится ${editedTheme === 'dark' ? 'тёмная' : 'светлая'} тема.`;

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityLabel="Закрыть выбор фона"
        />
      </Animated.View>

      <Animated.View
        style={[
          styles.sheet,
          { paddingBottom: Math.max(insets.bottom, 12) + 12, transform: [{ translateY }] },
        ]}
        onLayout={handleSheetLayout}
      >
        {/* Верхняя зона (ручка + заголовок): за неё шторку можно стянуть вниз */}
        <View style={styles.dragZone} {...panResponder.panHandlers}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <Text style={styles.title}>Фон чата</Text>
            <Pressable
              onPress={onClose}
              hitSlop={12}
              style={styles.closeButton}
              accessibilityRole="button"
              accessibilityLabel="Закрыть"
            >
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>
        </View>

        <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
          <WallpaperPreview wallpaper={selectedWallpaper} theme={editedTheme} styles={styles} />

          {isDarkThemeEnabled && (
            <View style={styles.tabs}>
              {THEME_TABS.map((tab) => {
                const isActive = tab.id === editedTheme;
                return (
                  <Pressable
                    key={tab.id}
                    style={[styles.tab, isActive && styles.tabActive]}
                    onPress={() => setEditedTheme(tab.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                  >
                    <Ionicons
                      name={tab.id === 'dark' ? 'moon-outline' : 'sunny-outline'}
                      size={15}
                      color={isActive ? colors.menuItemActiveText : colors.textSecondary}
                    />
                    <Text style={[styles.tabText, isActive && styles.tabTextActive]}>
                      {tab.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          <View style={styles.grid}>
            {wallpapers.map((wallpaper) => (
              <WallpaperTile
                key={wallpaper.id}
                wallpaper={wallpaper}
                theme={editedTheme}
                selected={wallpaper.id === selectedWallpaper.id}
                onSelect={handleSelect}
                styles={styles}
                accentColor={colors.primary}
              />
            ))}
          </View>

          <Text style={styles.hint}>{hint}</Text>
        </ScrollView>

        <Pressable
          style={({ pressed }) => [styles.doneButton, pressed && styles.doneButtonPressed]}
          onPress={onClose}
          accessibilityRole="button"
        >
          <Text style={styles.doneButtonText}>Готово</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
};

/**
 * Шторка выбора фона чата.
 * Фон применяется сразу по нажатию на вариант (ко всем чатам) —
 * отдельного шага «сохранить» нет, «Готово» просто закрывает шторку.
 * Закрывается кнопками, тапом по затемнению или свайпом вниз за верхнюю часть.
 */
export const ChatWallpaperPicker = ({ visible, onClose }) => {
  // Номер открытия используется как key: каждое открытие получает свежий WallpaperSheet.
  // Полагаться только на размонтирование внутри Modal нельзя — на iOS содержимое
  // живёт до конца анимации закрытия и при быстром повторном открытии осталось бы старым.
  const [wasVisible, setWasVisible] = useState(visible);
  const [openCount, setOpenCount] = useState(0);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setOpenCount((count) => count + 1);
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <WallpaperSheet key={openCount} onClose={onClose} />
    </Modal>
  );
};

const createStyles = (colors) => StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  // Затемнение слабее обычного: за шторкой виден чат, и фон в нём меняется вживую.
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  sheet: {
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 16,
  },
  // Отступы внутри зоны, а не снаружи: захватить шторку можно по всей ширине
  // и по всей высоте верхней полосы, включая поля вокруг ручки и заголовка.
  dragZone: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
  },
  handle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSecondary,
  },
  preview: {
    height: 124,
    borderRadius: 14,
    overflow: 'hidden',
    paddingHorizontal: 12,
    justifyContent: 'center',
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  previewBubble: {
    maxWidth: '80%',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
  },
  previewBubbleOther: {
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 4,
  },
  previewBubbleOwn: {
    alignSelf: 'flex-end',
    borderBottomRightRadius: 4,
  },
  previewBubbleText: {
    fontSize: 14,
  },
  tabs: {
    flexDirection: 'row',
    marginTop: 14,
    padding: 3,
    borderRadius: 10,
    backgroundColor: colors.surfaceSecondary,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
  },
  tabActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.menuItemActiveText,
    fontWeight: '600',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    marginTop: 14,
  },
  tile: {
    width: '31%',
    alignItems: 'center',
  },
  // Рамка выбора занимает место всегда (прозрачная), чтобы плитки не «прыгали».
  tileFrame: {
    width: '100%',
    padding: 2,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  tileSwatch: {
    height: 76,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  tileCheck: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    marginTop: 4,
    fontSize: 12,
    color: colors.textSecondary,
  },
  tileLabelSelected: {
    color: colors.textPrimary,
    fontWeight: '600',
  },
  hint: {
    marginTop: 12,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textTertiary,
    textAlign: 'center',
  },
  doneButton: {
    marginTop: 14,
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  doneButtonPressed: {
    opacity: 0.85,
  },
  doneButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.menuItemActiveText,
  },
});

export default ChatWallpaperPicker;
