import React from 'react';
import { StatusBar } from 'react-native';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';

/**
 * Статус-бар читает тему и ставит только barStyle.
 * backgroundColor и translucent удалены в React Native 0.87: при edge-to-edge
 * цвет полосы — это фон экрана под ней, отступ даёт safe area.
 */
export const ThemedStatusBar = ({ backgroundColor: _backgroundColor, translucent: _translucent, ...props }) => {
    const { colors } = useTheme();

    return (
        <StatusBar barStyle={colors.statusBarStyle} {...props} />
    );
};

export default ThemedStatusBar;
