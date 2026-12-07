import { darkPalette } from '@shared/theme/themeConfig';

export const CHAT_WALLPAPER_STORAGE_KEY = '@iceberg:chatWallpaper';
export const DEFAULT_CHAT_WALLPAPER_ID = 'classic';

/**
 * Варианты фона чата — отдельный набор для светлой и тёмной темы.
 *
 *  - colors          один цвет — сплошная заливка, несколько — вертикальный градиент;
 *                    первый цвет служит подложкой, пока декодируется узор.
 *  - patternOpacity  прозрачность фирменного узора поверх заливки (0 — без узора).
 *
 * id сохраняется на устройстве: существующие id не переименовывать,
 * иначе у пользователей выбор сбросится на «Классический».
 */
export const CHAT_WALLPAPERS = {
  light: [
    { id: 'classic', name: 'Классический', colors: ['#ECE5DD'], patternOpacity: 1 },
    { id: 'sky', name: 'Небо', colors: ['#C9DEFF', '#E8F0FF'], patternOpacity: 0.45 },
    { id: 'mint', name: 'Мята', colors: ['#C6ECD4', '#E8F6E4'], patternOpacity: 0.45 },
    { id: 'peach', name: 'Персик', colors: ['#FFD6BD', '#FFEDDC'], patternOpacity: 0.45 },
    { id: 'lavender', name: 'Лаванда', colors: ['#D9D1FF', '#F0EBFF'], patternOpacity: 0.45 },
    { id: 'plain', name: 'Без узора', colors: ['#EEF0F5'], patternOpacity: 0 },
  ],
  dark: [
    { id: 'classic', name: 'Классический', colors: [darkPalette.background], patternOpacity: 1 },
    { id: 'ocean', name: 'Океан', colors: ['#0B3350', '#0A1A2B'], patternOpacity: 0.5 },
    { id: 'amethyst', name: 'Аметист', colors: ['#33205C', '#150F26'], patternOpacity: 0.5 },
    { id: 'forest', name: 'Лес', colors: ['#103B2E', '#0B1A15'], patternOpacity: 0.5 },
    { id: 'graphite', name: 'Графит', colors: ['#1C1E27'], patternOpacity: 0 },
    { id: 'black', name: 'Чёрный', colors: ['#000000'], patternOpacity: 0 },
  ],
};

export const normalizeWallpaperTheme = (theme) => (theme === 'dark' ? 'dark' : 'light');

export const isKnownChatWallpaper = (theme, id) =>
  CHAT_WALLPAPERS[normalizeWallpaperTheme(theme)].some((wallpaper) => wallpaper.id === id);

/**
 * Возвращает фон по id; для неизвестного id — «Классический».
 */
export const getChatWallpaper = (theme, id) => {
  const list = CHAT_WALLPAPERS[normalizeWallpaperTheme(theme)];
  return list.find((wallpaper) => wallpaper.id === id) || list[0];
};
