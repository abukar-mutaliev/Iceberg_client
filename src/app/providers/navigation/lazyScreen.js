import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';

const LazyFallback = () => {
    const { colors } = useTheme();

    return (
        <View style={[styles.fallback, { backgroundColor: colors.background }]}>
            <ActivityIndicator size="large" color={colors.primary} />
        </View>
    );
};

export const lazyScreen = (loader) => {
    const Lazy = React.lazy(() => loader().then((mod) => {
        if (mod?.default) return mod;
        const named = Object.values(mod).find((value) => typeof value === 'function');
        return { default: named };
    }));

    const Wrapped = (props) => (
        <React.Suspense fallback={<LazyFallback />}>
            <Lazy {...props} />
        </React.Suspense>
    );

    return Wrapped;
};

const styles = StyleSheet.create({
    fallback: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
});
