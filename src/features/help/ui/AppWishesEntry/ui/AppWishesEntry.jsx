import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { normalize, normalizeFont } from '@shared/lib/normalize';
import { FontFamily } from '@app/styles/GlobalStyles';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';

export const AppWishesEntry = () => {
    const navigation = useNavigation();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

    return (
        <View style={styles.container}>
            <Text style={styles.sectionTitle}>Ваши пожелания</Text>
            <TouchableOpacity
                style={styles.card}
                onPress={() => navigation.navigate('AppWishes')}
                activeOpacity={0.8}
            >
                <View style={styles.iconWrap}>
                    <Icon name="lightbulb-outline" size={normalize(24)} color={colors.primary} />
                </View>
                <View style={styles.cardText}>
                    <Text style={styles.cardTitle}>Опрос о приложении</Text>
                    <Text style={styles.cardSubtitle}>
                        Как работает приложение, чем довольны, что добавить и что изменить
                    </Text>
                </View>
                <Icon name="chevron-right" size={normalize(24)} color={colors.textTertiary} />
            </TouchableOpacity>
        </View>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    container: {
        paddingHorizontal: normalize(20),
        paddingTop: normalize(16),
        paddingBottom: normalize(24),
        backgroundColor: colors.background,
    },
    sectionTitle: {
        fontSize: normalizeFont(22),
        fontWeight: '600',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        marginBottom: normalize(16),
    },
    card: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: isDark ? colors.surfaceElevated : colors.surfaceSecondary,
        borderRadius: normalize(12),
        padding: normalize(16),
        borderWidth: 1,
        borderColor: colors.border,
    },
    iconWrap: {
        width: normalize(40),
        height: normalize(40),
        borderRadius: normalize(20),
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.background,
    },
    cardText: {
        flex: 1,
        marginLeft: normalize(12),
        marginRight: normalize(8),
    },
    cardTitle: {
        fontSize: normalizeFont(17),
        fontWeight: '600',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        marginBottom: normalize(4),
    },
    cardSubtitle: {
        fontSize: normalizeFont(14),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        lineHeight: normalizeFont(20),
    },
});
