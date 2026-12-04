import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CHAT_WALLPAPER_STORAGE_KEY,
  DEFAULT_CHAT_WALLPAPER_ID,
  isKnownChatWallpaper,
  normalizeWallpaperTheme,
} from '../lib/chatWallpapers';

/**
 * Выбранный фон чата: по одному id на светлую и тёмную тему.
 * Настройка уровня устройства (как и режим темы), поэтому живёт в AsyncStorage,
 * а не в redux — и не сбрасывается при выходе из аккаунта.
 */
let selection = {
  light: DEFAULT_CHAT_WALLPAPER_ID,
  dark: DEFAULT_CHAT_WALLPAPER_ID,
};
// Если пользователь успел выбрать фон до конца чтения из хранилища,
// сохранённое значение уже неактуально и не должно затереть его выбор.
let changedBeforeHydration = false;

const listeners = new Set();

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const getSnapshot = () => selection;

const emit = () => listeners.forEach((listener) => listener());

const normalizeSelection = (raw) => ({
  light: isKnownChatWallpaper('light', raw?.light) ? raw.light : DEFAULT_CHAT_WALLPAPER_ID,
  dark: isKnownChatWallpaper('dark', raw?.dark) ? raw.dark : DEFAULT_CHAT_WALLPAPER_ID,
});

// Читаем сразу при загрузке модуля (старт приложения), чтобы к первому
// открытию чата выбор уже был в памяти и фон не «перещёлкивался».
AsyncStorage.getItem(CHAT_WALLPAPER_STORAGE_KEY)
  .then((stored) => {
    if (!stored || changedBeforeHydration) return;
    selection = normalizeSelection(JSON.parse(stored));
    emit();
  })
  .catch((e) => {
    console.warn('⚠️ chatWallpaper: failed to load persisted wallpaper:', e?.message);
  });

export const setChatWallpaper = (theme, id) => {
  const themeKey = normalizeWallpaperTheme(theme);
  if (!isKnownChatWallpaper(themeKey, id) || selection[themeKey] === id) return;

  changedBeforeHydration = true;
  selection = { ...selection, [themeKey]: id };
  emit();

  AsyncStorage.setItem(CHAT_WALLPAPER_STORAGE_KEY, JSON.stringify(selection)).catch((e) => {
    console.warn('⚠️ chatWallpaper: failed to persist wallpaper:', e?.message);
  });
};

/**
 * @returns {{ light: string, dark: string }} id выбранного фона для каждой темы
 */
export const useChatWallpaperSelection = () => useSyncExternalStore(subscribe, getSnapshot);
