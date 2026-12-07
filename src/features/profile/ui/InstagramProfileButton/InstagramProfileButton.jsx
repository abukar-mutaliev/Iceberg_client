import React, { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { FontAwesome } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeProvider';
import { FontFamily } from '@shared/styles/GlobalStyles';
import { normalize, normalizeFont } from '@shared/lib/normalize';
import IconRight from '@shared/ui/Icon/Profile/IconRight';
import { INSTAGRAM_USERNAME, openInstagramProfile } from './openInstagramProfile';

const INSTAGRAM_GRADIENT = ['#FEDA75', '#FA7E1E', '#D62976', '#962FBF', '#4F5BD5'];

export const InstagramProfileButton = () => {
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

    const handlePress = useCallback(() => {
        openInstagramProfile();
    }, []);

    return (
        <Pressable
            style={({ pressed }) => [
                styles.button,
                pressed && styles.buttonPressed,
            ]}
            onPress={handlePress}
            accessibilityRole="button"
            accessibilityLabel={`Открыть Instagram @${INSTAGRAM_USERNAME}`}
            android_ripple={{
                color: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.06)',
            }}
        >
            <LinearGradient
                colors={INSTAGRAM_GRADIENT}
                start={{ x: 0.1, y: 1 }}
                end={{ x: 0.9, y: 0 }}
                style={styles.icon}
            >
                <FontAwesome name="instagram" size={normalize(20)} color="#FFFFFF" />
            </LinearGradient>

            <View style={styles.textBlock}>
                <Text style={styles.title}>Мы в Instagram</Text>
                <Text style={styles.handle}>@{INSTAGRAM_USERNAME}</Text>
            </View>

            <IconRight color={colors.textTertiary} />
        </Pressable>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    button: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: normalize(24),
        marginHorizontal: normalize(20),
        paddingVertical: normalize(12),
        paddingHorizontal: normalize(14),
        borderRadius: normalize(16),
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        backgroundColor: isDark ? colors.surface : colors.surfaceElevated,
        overflow: 'hidden',
    },
    buttonPressed: {
        opacity: 0.82,
    },
    icon: {
        width: normalize(40),
        height: normalize(40),
        borderRadius: normalize(12),
        alignItems: 'center',
        justifyContent: 'center',
    },
    textBlock: {
        flex: 1,
        marginLeft: normalize(12),
        marginRight: normalize(8),
    },
    title: {
        fontSize: normalizeFont(16),
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
    },
    handle: {
        marginTop: normalize(2),
        fontSize: normalizeFont(13),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
    },
});
