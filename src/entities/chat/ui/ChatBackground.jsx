import React, { memo, useMemo } from 'react';
import { View, StyleSheet, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import { getChatWallpaper } from '../lib/chatWallpapers';
import { useChatWallpaperSelection } from '../hooks/useChatWallpaper';


const BG_DARK = require('@assets/chat/background-dark.png');
const BG_LIGHT = require('@assets/chat/background-white.png');

/**
 * Слои фона (градиент + узор) без подложки. Вынесен отдельно, чтобы один и тот же
 * рендер использовался и в чате, и в превью выбора фона.
 * Родитель должен задать backgroundColor = wallpaper.colors[0] и overflow: 'hidden'
 * (если у него скруглённые углы).
 */
export const ChatWallpaperLayer = memo(({ wallpaper, isDark }) => {
  const { colors, patternOpacity } = wallpaper;

  return (
    <>
      {colors.length > 1 && (
        <LinearGradient colors={colors} style={styles.fill} pointerEvents="none" />
      )}
      {patternOpacity > 0 && (
        <Image
          source={isDark ? BG_DARK : BG_LIGHT}
          style={[styles.fill, patternOpacity < 1 && { opacity: patternOpacity }]}
          resizeMode="cover"
          // Не мешает touch-событиям и помогает GPU быстрее отрисовать текстуру
          fadeDuration={0}
        />
      )}
    </>
  );
});

ChatWallpaperLayer.displayName = 'ChatWallpaperLayer';

/**
 * Фон чата. Рендерит подложку цветом выбранного фона под изображением —
 * пока картинка декодируется (особенно на Android), экран уже окрашен
 * в правильный цвет и при входе в комнату не видно белой вспышки.
 *
 * Какой фон показывать, пользователь выбирает в ChatWallpaperPicker
 * (отдельно для светлой и тёмной темы).
 */
export const ChatBackground = ({ children }) => {
  const { isDark } = useTheme();
  const selection = useChatWallpaperSelection();

  const theme = isDark ? 'dark' : 'light';
  const wallpaper = getChatWallpaper(theme, selection[theme]);

  const containerStyle = useMemo(
    () => [styles.container, { backgroundColor: wallpaper.colors[0] }],
    [wallpaper],
  );

  return (
    <View style={containerStyle}>
      <ChatWallpaperLayer wallpaper={wallpaper} isDark={isDark} />
      <View style={styles.content}>{children}</View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  // Абсолютно позиционированные слои рисуются одним проходом,
  // без дополнительной вложенной композиции, которую даёт ImageBackground.
  fill: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  content: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});

export default ChatBackground;
