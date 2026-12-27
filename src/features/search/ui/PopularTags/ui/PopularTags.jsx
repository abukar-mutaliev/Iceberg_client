import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Dimensions, PixelRatio } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Color, FontFamily, FontSize, Border } from '@shared/styles/GlobalStyles';
import { useTheme } from '@shared/theme/ThemeProvider';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const scale = SCREEN_WIDTH / 440;

const normalize = (size) => {
    const newSize = size * scale;
    return Math.round(PixelRatio.roundToNearestPixel(newSize));
};

const normalizeFont = (size) => {
    const newSize = size * scale;
    return Math.round(PixelRatio.roundToNearestPixel(newSize));
};

const LABEL_LENGTHS = [8, 11, 9, 13, 10, 14, 8, 12, 15, 9, 11, 13, 10, 14, 12];

const getMaxLabelChars = (index) => LABEL_LENGTHS[index % LABEL_LENGTHS.length];

const truncateTagLabel = (text, index = 0) => {
    if (!text) {
        return '';
    }

    const maxChars = getMaxLabelChars(index);

    if (text.length <= maxChars) {
        return text;
    }

    return `${text.slice(0, maxChars - 1)}…`;
};

export const PopularTags = ({ tags, onTagPress }) => {
    const { colors, isDark } = useTheme();
    const insets = useSafeAreaInsets();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const tabBarClearance = 80 + insets.bottom + normalize(12);

    const getTagWidth = (text, index) => {
        const label = truncateTagLabel(text, index);
        const charWidth = normalize(8);
        const padding = normalize(32);
        const calculatedWidth = label.length * charWidth + padding;

        const minWidth = normalize(66);
        const maxWidth = normalize(230);

        return Math.min(Math.max(calculatedWidth, minWidth), maxWidth);
    };

    if (!tags || tags.length === 0) {
        return null;
    }

    return (
        <ScrollView
            style={styles.scroll}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBarClearance }]}
        >
            <View style={styles.titleContainer}>
                <Text style={styles.title}>Популярные товары</Text>
            </View>
            <View style={styles.container}>
                <View style={styles.tagsWrapper}>
                    {tags.map((tag, index) => {
                        const tagWidth = getTagWidth(tag, index);

                        return (
                            <TouchableOpacity
                                key={index}
                                style={[styles.tagBase, { width: tagWidth }]}
                                onPress={() => onTagPress(tag)}
                            >
                                <View style={styles.tagBackground} />
                                <Text style={styles.tagText} numberOfLines={1} ellipsizeMode="tail">
                                    {truncateTagLabel(tag, index)}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
            </View>
        </ScrollView>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    scroll: {
        flex: 1,
    },
    scrollContent: {
        flexGrow: 1,
    },
    container: {
        marginTop: normalize(10)
    },
    titleContainer: {
        marginTop: normalize(20),
        marginLeft: normalize(16),
        marginBottom: normalize(10)
    },
    title: {
        fontSize: normalizeFont(FontSize.size_md),
        textAlign: "left",
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        fontWeight: "600"
    },
    tagsWrapper: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginHorizontal: normalize(16),
    },
    tagBackground: {
        borderRadius: normalize(Border.br_base),
        backgroundColor: isDark ? colors.primary : Color.colorBlue,
        right: 0,
        width: "100%",
        bottom: 0,
        left: 0,
        top: 0,
        height: "100%",
        position: "absolute"
    },
    tagBase: {
        height: normalize(40),
        marginVertical: normalize(5),
        marginHorizontal: normalize(5),
        position: "relative",
        justifyContent: 'center',
        alignItems: 'center',
    },
    tagText: {
        color: '#FFFFFF',
        fontSize: normalizeFont(FontSize.size_md),
        fontWeight: "500",
        textAlign: "center",
        fontFamily: FontFamily.sFProText,
        paddingHorizontal: normalize(10),
    }
});
