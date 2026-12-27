import React, {useState, useCallback, useEffect, useMemo, useRef} from 'react';
import {
    View,
    StyleSheet,
    FlatList,
    RefreshControl,
    ActivityIndicator,
    TouchableOpacity,
    Dimensions
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@shared/theme/ThemeProvider';
import { useAuth } from '@entities/auth/hooks/useAuth';
import { useFavorites } from '@entities/favorites/hooks/useFavorites';

import {fetchProducts, ProductCard, resetCurrentProduct, selectProducts} from '@entities/product';
import { useDispatch, useSelector } from 'react-redux';

import { EmptyList } from '@shared/ui/EmptyList';
import { ErrorMessage } from '@shared/ui/ErrorMessage';
import Text from '@shared/ui/Text/Text';
import { ScrollableBackgroundGradient } from '@shared/ui/BackgroundGradient';
import { BackButton } from '@shared/ui/Button/BackButton';
import { FontFamily, FontSize, CommonStyles } from '@shared/styles/GlobalStyles';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export const FavouritesScreen = ({ navigation }) => {
    const dispatch = useDispatch();
    const insets = useSafeAreaInsets();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

    const { isAuthenticated, authDialog } = useAuth();

    const products = useSelector(selectProducts);

    const {
        favorites,
        favoritesWithDetails,
        loading,
        error,
        favoritesCount,
        loadFavorites
    } = useFavorites();

    const [refreshing, setRefreshing] = useState(false);
    const [contentHeight, setContentHeight] = useState(1000);
    const [isDataLoaded, setIsDataLoaded] = useState(false);

    const navigatedToProductRef = useRef(false);

    const displayData = useMemo(() => {
        if (favoritesWithDetails && Array.isArray(favoritesWithDetails) && favoritesWithDetails.length > 0) {
            return favoritesWithDetails;
        }

        if (favorites && Array.isArray(favorites) && favorites.length > 0) {
            return favorites.filter(item => item.product || item.productId);
        }

        return [];
    }, [favoritesWithDetails, favorites]);

    useFocusEffect(
        useCallback(() => {
            navigatedToProductRef.current = false;

            if (isAuthenticated && !isDataLoaded) {
                loadData();
                setIsDataLoaded(true);
            }
        }, [isAuthenticated, isDataLoaded])
    );

    useFocusEffect(
        useCallback(() => {
            return () => {
                setIsDataLoaded(false);
            };
        }, [])
    );

    const loadData = useCallback(async () => {
        if (!isAuthenticated) return;

        try {
            const favoritesLoaded = favorites && Array.isArray(favorites) && favorites.length > 0;
            const productsLoaded = products && Array.isArray(products) && products.length > 0;

            const promises = [];

            if (!favoritesLoaded) {
                promises.push(loadFavorites());
            }

            if (!productsLoaded) {
                promises.push(dispatch(fetchProducts()));
            }

            if (promises.length === 0) {
                return;
            }

            await Promise.all(promises);
        } catch (error) {
            console.error('Ошибка при загрузке данных:', error);
        }
    }, [isAuthenticated, loadFavorites, dispatch, favorites, products]);

    const handleRefresh = useCallback(async () => {
        if (refreshing) return;

        setRefreshing(true);
        try {
            await loadData();
        } finally {
            setRefreshing(false);
        }
    }, [loadData, refreshing]);

    const handleProductPress = useCallback((product) => {
        // Поддержка как productId, так и объекта продукта
        const productId = typeof product === 'object' && product?.id ? product.id : product;
        if (!productId || navigatedToProductRef.current) return;

        navigatedToProductRef.current = true;

        dispatch(resetCurrentProduct());

        navigation.navigate('ProductDetail', {
            productId: Number(productId),
            fromScreen: 'Favourites'
        });
    }, [dispatch, navigation]);

    const handleContentSizeChange = useCallback((width, height) => {
        setContentHeight(height + 100);
    }, []);


    const handleAuthPress = useCallback(() => {
        navigation.navigate('Auth', { activeTab: 'login' });
    }, [navigation]);


    const renderItem = useCallback(({ item }) => {
        let rawProductId = null;

        if (item.product && item.product.id) {
            rawProductId = item.product.id;
        } else if (item.productId) {
            rawProductId = item.productId;
        } else if (item.id) {
            rawProductId = item.id;
        }

        let productId;
        try {
            productId = parseInt(rawProductId, 10);
            if (isNaN(productId) || productId <= 0) {
                return null;
            }
        } catch (error) {
            return null;
        }

        const productData = item;

        const wrappedProduct = {
            id: productId,
            title: productData.name || productData.title,
            description: productData.description,
            price: productData.price,
            image: productData.image || (productData.images && productData.images[0]),
            originalData: {
                ...productData,
                id: productId
            }
        };

        return (
            <View style={styles.cardContainer}>
                <ProductCard
                    product={wrappedProduct}
                    onPress={() => handleProductPress(productId)}
                />
            </View>
        );
    }, [handleProductPress, styles]);

    if (!isAuthenticated) {
        return (
            <View style={[styles.container, { backgroundColor: colors.background }]}>
                <View style={styles.header}>
                    <BackButton onPress={() => navigation.goBack()} />

                    <View style={styles.headerTitleContainer}>
                        <Text style={styles.headerTitle}>
                            Избранное
                        </Text>
                    </View>

                    <View style={styles.backButton} />
                </View>

                <ScrollableBackgroundGradient contentHeight={1000} />
                <View style={styles.centerContainer}>
                    <Text style={[styles.authText, { color: colors.textPrimary }]}>
                        Для доступа к избранным товарам необходимо авторизоваться
                    </Text>
                    <TouchableOpacity
                        style={[styles.authButton, { backgroundColor: colors.primary }]}
                        onPress={handleAuthPress}
                    >
                        <Text style={[styles.authButtonText, { color: colors.menuItemActiveText }]}>
                            Войти или зарегистрироваться
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    }

    return (
        <View
            style={[
                styles.container,
                { backgroundColor: isDark ? colors.background : 'transparent' },
            ]}
        >
            <ScrollableBackgroundGradient contentHeight={contentHeight} />

            <View style={styles.header}>
                <BackButton onPress={() => navigation.goBack()} />

                <View style={styles.headerTitleContainer}>
                    <Text style={styles.headerTitle}>
                        Избранное
                    </Text>
                    {favoritesCount > 0 && (
                        <Text style={styles.headerSubtitle}>
                            {favoritesCount} {favoritesCount === 1 ? 'товар' :
                            favoritesCount < 5 ? 'товара' : 'товаров'}
                        </Text>
                    )}
                </View>

                <View style={styles.backButton} />
            </View>

            {error ? (
                <ErrorMessage
                    title="Не удалось загрузить избранное"
                    message={error}
                    onRetry={loadData}
                    style={styles.errorContainer}
                />
            ) : (
                <FlatList
                    data={displayData}
                    keyExtractor={(item, index) => `favorite-${item.id || item.productId || index}`}
                    contentContainerStyle={[styles.listContainer, { paddingBottom: 80 + insets.bottom }]}
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={refreshing}
                            onRefresh={handleRefresh}
                            tintColor={colors.primary}
                            colors={[colors.primary]}
                        />
                    }
                    ListEmptyComponent={
                        loading ? (
                            <View style={styles.loaderContainer}>
                                <ActivityIndicator size="large" color={colors.primary} />
                            </View>
                        ) : (
                            <EmptyList
                                title="Ваш список избранного пуст"
                                description="Добавляйте товары в избранное, чтобы они отображались здесь"
                                icon="heart-outline"
                                buttonText="Перейти к каталогу"
                                onButtonPress={() => navigation.navigate('CatalogModal', { fromScreen: 'Favourites' })}
                                titleStyle={{ color: colors.textPrimary }}
                            />
                        )
                    }
                    renderItem={renderItem}
                    onContentSizeChange={handleContentSizeChange}
                />
            )}
        </View>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    container: {
        ...CommonStyles.container,
        overflow: 'hidden',
        flex: 1,
    },
    header: {
        ...CommonStyles.flexRow,
        alignItems: 'center',
        justifyContent: 'flex-start',
        paddingVertical: 5,
        backgroundColor: isDark
            ? 'rgba(26, 28, 36, 0.5)'
            : 'rgba(255, 255, 255, 0.5)',
    },
    backButton: {
        padding: 15,
        width: 50,
        height: 50,
        justifyContent: 'center',
        alignItems: 'center',
    },
    headerTitleContainer: {
        flex: 1,
        alignItems: 'center',
    },
    headerTitle: {
        fontSize: FontSize.size_lg,
        fontWeight: '500',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        textAlign: 'center',
        letterSpacing: 0.9,
    },
    headerSubtitle: {
        fontSize: FontSize.size_sm,
        fontWeight: '400',
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        textAlign: 'center',
        marginTop: 2,
    },
    listContainer: {
        padding: 16,
        paddingBottom: 80,
        minHeight: 300,
    },
    cardContainer: {
        marginBottom: 12,
        width: '100%',
    },
    loaderContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        height: 300,
    },
    errorContainer: {
        marginTop: 40,
    },
    centerContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    authText: {
        fontSize: 16,
        textAlign: 'center',
        marginBottom: 20,
    },
    authButton: {
        paddingVertical: 12,
        paddingHorizontal: 24,
        borderRadius: 8,
    },
    authButtonText: {
        fontSize: 16,
        fontWeight: '600',
    },
});
