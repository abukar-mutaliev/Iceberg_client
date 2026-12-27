import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { View, StyleSheet, Pressable, Text, ScrollView, Platform } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import {
    selectCategories,
    selectCategoriesLoading,
    selectCategoriesError
} from '@entities/category/model/selectors';
import { CategoryIcon } from '@entities/category/ui/CategoryIcon';
import { Padding, Gap, FontFamily, FontSize } from '@shared/styles/GlobalStyles';
import { useTheme } from '@shared/theme/ThemeProvider';
import { AndroidShadow } from "@shared/ui/Shadow";
import { useNavigation } from '@react-navigation/native';
import {normalize} from "@shared/lib/normalize";
import { ErrorState } from '@shared/ui/states/ErrorState';
import { fetchCategories } from '@entities/category';

const CATEGORY_ICON_MAP = {
    'Стаканчик': 'стаканчик',
    'Эскимо': 'эскимо',
    'Рожок': 'рожок',
    'Рожки': 'рожок',
    'Килограммовые': 'килограммовое',
    'Брикеты': 'брикеты',
    'Брикет': 'брикеты',
    'Фруктовый лед': 'фруктовый лед',
    'Фруктовый лёд': 'фруктовый лед',
    'Рыба': 'рыба',
    'Стандартный': 'стандартный'
};

// Порядок отображения категорий
const CATEGORY_ORDER = [
    'Рыба',
    'Стаканчик',
    'Эскимо',
    'Рожки',
    'Рожок',
    'Брикеты',
    'Брикет',
    'Килограммовые',
    'Фруктовый лед'
];

export const CategoriesBar = ({ hideLoader = true, showInitialScrollHint = false }) => {
    const categories = useSelector(selectCategories);
    const isLoading = useSelector(selectCategoriesLoading);
    const error = useSelector(selectCategoriesError);
    const navigation = useNavigation();
    const dispatch = useDispatch();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const scrollViewRef = useRef(null);
    const hasPlayedInitialHintRef = useRef(false);
    const containerWidthRef = useRef(0);
    const contentWidthRef = useRef(0);
    const hintTimeoutsRef = useRef([]);

    const clearHintTimeouts = useCallback(() => {
        hintTimeoutsRef.current.forEach(clearTimeout);
        hintTimeoutsRef.current = [];
    }, []);

    const runInitialScrollHint = useCallback(() => {
        if (
            !showInitialScrollHint ||
            hasPlayedInitialHintRef.current ||
            isLoading ||
            error ||
            categories.length === 0
        ) {
            return;
        }

        const maxOffset = contentWidthRef.current - containerWidthRef.current;
        if (maxOffset <= 24) {
            return;
        }

        hasPlayedInitialHintRef.current = true;
        clearHintTimeouts();

        const hintDistance = Math.min(
            Math.max(containerWidthRef.current * 0.35, 48),
            Math.min(maxOffset, 96)
        );

        const forwardTimeout = setTimeout(() => {
            scrollViewRef.current?.scrollTo({ x: hintDistance, animated: true });
        }, 450);

        const backwardTimeout = setTimeout(() => {
            scrollViewRef.current?.scrollTo({ x: 0, animated: true });
        }, 1250);

        hintTimeoutsRef.current = [forwardTimeout, backwardTimeout];
    }, [categories.length, clearHintTimeouts, error, isLoading, showInitialScrollHint]);

    const handleLayout = useCallback((event) => {
        containerWidthRef.current = event.nativeEvent.layout.width;
        runInitialScrollHint();
    }, [runInitialScrollHint]);

    const handleContentSizeChange = useCallback((width) => {
        contentWidthRef.current = width;
        runInitialScrollHint();
    }, [runInitialScrollHint]);

    useEffect(() => {
        runInitialScrollHint();
    }, [runInitialScrollHint]);

    useEffect(() => clearHintTimeouts, [clearHintTimeouts]);

    const getButtonStyle = (iconType) => {
        const baseStyle = [styles.buttonBase];
        if (iconType === 'рожок' || iconType === 'эскимо') {
            baseStyle.push(styles.buttonSmall);
        } else {
            baseStyle.push(styles.buttonLarge);
        }
        return baseStyle;
    };

    // Показываем скелетон загрузки если категорий нет и не скрыт лоадер
    // Показываем скелетон либо при загрузке, либо если категорий нет (первая загрузка)
    if (!hideLoader && categories.length === 0 && (isLoading || !error)) {
        return (
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.scrollContainer}
            >
                {[...Array(6)].map((_, index) => (
                    <View key={`skeleton-${index}`} style={styles.categoryItem}>
                        <View style={styles.skeletonButton} />
                        <View style={styles.skeletonText} />
                    </View>
                ))}
            </ScrollView>
        );
    }

    if (error) {
        return (
            <ErrorState
                fill={false}
                showStatusBar={false}
                title="Не удалось загрузить категории"
                error={error}
                onRetry={() => dispatch(fetchCategories({ refresh: true }))}
            />
        );
    }

    const handleCategoryPress = (category) => {
        if (category.isCategoriesLink) {
            navigation.navigate('Categories');
        } else {
            navigation.navigate({
                name: 'ProductsByCategory',
                params: {
                    categoryId: category.id,
                    categoryName: category.name,
                    categoryDescription: category.description,
                },
                key: 'ProductsByCategory-active',
            });
        }
    };

    // Фильтруем категорию "Набор" и сортируем категории в нужном порядке
    const filteredCategories = categories.filter(category => category.name !== 'Набор');
    const sortedCategories = [...filteredCategories].sort((a, b) => {
        const indexA = CATEGORY_ORDER.indexOf(a.name);
        const indexB = CATEGORY_ORDER.indexOf(b.name);
        
        // Если категория не найдена в порядке, помещаем её в конец
        if (indexA === -1 && indexB === -1) return 0;
        if (indexA === -1) return 1;
        if (indexB === -1) return -1;
        
        return indexA - indexB;
    });

    const categoriesWithLink = [
        ...sortedCategories,
        { id: 'categories-link', name: 'Categories', isCategoriesLink: true }
    ];

    return (
        <ScrollView
            ref={scrollViewRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.scrollContainer}
            onLayout={handleLayout}
            onContentSizeChange={handleContentSizeChange}
        >
            {categoriesWithLink.map((category) => {
                const iconType = category.isCategoriesLink
                    ? 'categories-menu'
                    : (CATEGORY_ICON_MAP[category.name] || 'стандартный');

                return (
                    <Pressable
                        key={category.id}
                        style={styles.categoryItem}
                        onPress={() => handleCategoryPress(category)}
                    >
                        <View style={getButtonStyle(iconType)}>
                            {Platform.OS === 'ios' ? (
                                <View style={[styles.iconContainer, styles.iosShadow]}>
                                    <View style={styles.iconWrapper}>
                                        <CategoryIcon
                                            type={iconType}
                                            style={iconType === 'рожок' || iconType === 'эскимо'
                                                ? styles.smallIcon
                                                : styles.largeIcon}
                                        />
                                    </View>
                                </View>
                            ) : (
                                <AndroidShadow
                                    style={styles.iconContainer}
                                    shadowColor={isDark ? 'rgba(0, 0, 0, 0.5)' : 'rgba(51, 57, 176, 0.05)'}
                                    shadowConfig={{
                                        offsetX: -9,
                                        offsetY: 0,
                                        elevation: isDark ? 6 : 14,
                                        radius: 19,
                                        opacity: isDark ? 0.3 : 0.4
                                    }}
                                >
                                    <View style={styles.iconWrapper}>
                                        <CategoryIcon
                                            type={iconType}
                                            style={iconType === 'рожок' || iconType === 'эскимо'
                                                ? styles.smallIcon
                                                : styles.largeIcon}
                                        />
                                    </View>
                                </AndroidShadow>
                            )}
                        </View>
                        {category.isCategoriesLink ? (
                            <Text
                                style={styles.categoryName}
                                numberOfLines={1}
                            >
                                Все
                            </Text>
                        ) : (
                            <Text
                                style={styles.categoryName}
                                numberOfLines={1}
                            >
                                {category.name}
                            </Text>
                        )}
                    </Pressable>
                );
            })}
        </ScrollView>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    scrollContainer: {
        marginTop: normalize(4),
        paddingTop: Padding.p_9xs,
        paddingHorizontal: 6,
    },
    loaderContainer: {
        height: 57,
        justifyContent: 'center',
        alignItems: 'center',
        marginHorizontal: 6,
    },
    errorContainer: {
        height: 57,
        justifyContent: 'center',
        alignItems: 'center',
        marginHorizontal: 16,
    },
    errorText: {
        color: colors.error,
        fontSize: FontSize.size_xxs,
        fontFamily: FontFamily.sFProText,
    },
    categoryItem: {
        alignItems: 'center',
        marginRight: 5,
        width: 85,
    },
    buttonBase: {
        paddingVertical: Padding.p_9xs,
        justifyContent: 'center',
        alignItems: 'center',
        gap: Gap.gap_lg,
        flexDirection: 'row',
    },
    buttonSmall: {
        paddingHorizontal: Padding.p_12xl,
        height: 57,
        width: 85,
    },
    buttonLarge: {
        paddingHorizontal: Padding.p_2xl,
        height: 57,
        width: 85,
    },
    iconContainer: {
        position: 'relative',
        height: 57,
        width: 65,
        borderRadius: 19,
        backgroundColor: isDark ? colors.surfaceElevated : '#fff',
        borderWidth: isDark ? 1 : 0,
        borderColor: isDark ? colors.border : 'transparent',
    },
    iosShadow: {
        shadowColor: isDark ? '#000' : 'rgba(51, 57, 176, 0.25)',
        shadowOffset: {
            width: 0,
            height: 3,
        },
        shadowOpacity: isDark ? 0.35 : 0.6,
        shadowRadius: 8,
    },
    iconWrapper: {
        width: '100%',
        height: '100%',
        justifyContent: 'center',
        alignItems: 'center',
    },
    smallIcon: {
        zIndex: 1,
    },
    largeIcon: {
        zIndex: 1,
    },
    categoryName: {
        marginTop: normalize(6),
        fontSize: FontSize.size_xs,
        fontFamily: FontFamily.sFProText,
        color: colors.textPrimary,
        textAlign: 'center',
        maxWidth: 85,
    },
    skeletonButton: {
        height: 57,
        width: 65,
        borderRadius: 19,
        backgroundColor: colors.surfaceElevated,
    },
    skeletonText: {
        marginTop: normalize(6),
        height: 12,
        width: 60,
        borderRadius: 6,
        backgroundColor: colors.surfaceElevated,
    },
});