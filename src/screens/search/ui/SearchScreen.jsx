import React, {useState, useEffect, useRef, useCallback, useMemo} from 'react';
import {
    View,
    StyleSheet,
    Keyboard,
    Text,
    Platform,
    BackHandler,
    TouchableWithoutFeedback, Dimensions, PixelRatio
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch, useSelector } from 'react-redux';
import {
    fetchProducts,
    searchProducts,
    clearSearchResults,
    selectProducts,
    selectProductsLoading,
    selectProductsError,
    selectSearchResults,
    selectSearchLoading,
    selectSearchError,
    resetCurrentProduct
} from '@entities/product';
import { Loader } from '@shared/ui/Loader';
import { FontFamily, FontSize } from '@app/styles/GlobalStyles';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import LogoSvg from '@assets/logo/Logo';
import { useFocusEffect } from '@react-navigation/native';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const scale = SCREEN_WIDTH / 440;

const normalize = (size) => {
    const newSize = size * scale;
    return Math.round(PixelRatio.roundToNearestPixel(newSize));
};


import {
    loadSearchHistory,
    addSearchQuery,
} from '@entities/search';


import {
    PopularTags,
    ScreenSearchBar,
    ProductSuggestions,
    SearchHistory
} from "@features/search";
import { productMatchesSearchQuery } from '@shared/lib/searchText';

export const SearchScreen = ({ navigation }) => {
    const { colors } = useTheme();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const [suggestedTags, setSuggestedTags] = useState([]);
    const [inputText, setInputText] = useState('');
    const [isFocused, setIsFocused] = useState(false);
    const [keyboardVisible, setKeyboardVisible] = useState(false);
    const searchInputRef = useRef(null);
    const componentMounted = useRef(true);
    const initialFocusComplete = useRef(false);
    const preventFocusLoop = useRef(false);
    const keyboardShowTimeout = useRef(null);
    const [showingHistory, setShowingHistory] = useState(false);

    const dispatch = useDispatch();
    const products = useSelector(selectProducts);
    const searchResults = useSelector(selectSearchResults);
    const isLoading = useSelector(selectProductsLoading);
    const isSearchLoading = useSelector(selectSearchLoading);
    const error = useSelector(selectProductsError);
    const searchError = useSelector(selectSearchError);
    const safeProducts = Array.isArray(products) ? products : [];

    const filteredSuggestions = useMemo(() => {
        const query = inputText.trim();
        if (!query) {
            return [];
        }

        return searchResults.filter((product) => productMatchesSearchQuery(product, query));
    }, [searchResults, inputText]);

    const getReadableErrorMessage = useCallback((errorValue) => {
        if (!errorValue) {
            return '';
        }

        const rawMessage = typeof errorValue === 'string'
            ? errorValue
            : errorValue?.message || '';
        const normalizedMessage = String(rawMessage).trim().toLowerCase();

        if (
            normalizedMessage.includes('network error') ||
            normalizedMessage.includes('network request failed') ||
            normalizedMessage.includes('failed to fetch')
        ) {
            return 'Нет подключения к интернету. Проверьте сеть и попробуйте снова.';
        }

        if (
            normalizedMessage.includes('timeout') ||
            normalizedMessage.includes('econnaborted')
        ) {
            return 'Превышено время ожидания ответа. Проверьте подключение и попробуйте снова.';
        }

        return rawMessage || 'Не удалось загрузить данные поиска. Попробуйте снова.';
    }, []);

    // Отслеживание показа/скрытия клавиатуры
    useEffect(() => {
        const keyboardDidShowListener = Keyboard.addListener(
            Platform.OS === 'android' ? 'keyboardDidShow' : 'keyboardWillShow',
            () => {
                setKeyboardVisible(true);
            }
        );

        const keyboardDidHideListener = Keyboard.addListener(
            Platform.OS === 'android' ? 'keyboardDidHide' : 'keyboardWillHide',
            () => {
                setKeyboardVisible(false);
            }
        );

        return () => {
            keyboardDidShowListener.remove();
            keyboardDidHideListener.remove();
        };
    }, []);

    // Функция безопасного фокуса
    const safelyFocusInput = useCallback(() => {
        if (preventFocusLoop.current || !componentMounted.current || !searchInputRef.current) {
            return;
        }

        // Устанавливаем защиту от зацикливания
        preventFocusLoop.current = true;

        // Фокусируем поле ввода
        try {
            searchInputRef.current.focus();
        } catch (e) {
            console.warn('Ошибка при фокусировке поля', e);
        }

        // Снимаем защиту через некоторое время
        setTimeout(() => {
            preventFocusLoop.current = false;
        }, 500);
    }, []);

    // При первом открытии экрана
    useFocusEffect(
        useCallback(() => {
            componentMounted.current = true;

            // Только при первом открытии экрана
            if (!initialFocusComplete.current) {
                // Не фокусируем инпут автоматически, чтобы не открывать клавиатуру
                clearTimeout(keyboardShowTimeout.current);
                initialFocusComplete.current = true;
            }

            return () => {
                componentMounted.current = false;
                clearTimeout(keyboardShowTimeout.current);
            };
        }, [safelyFocusInput])
    );

    // Загрузка продуктов при монтировании
    useEffect(() => {
        dispatch(fetchProducts());
    }, [dispatch]);

    // Загрузка истории поиска при монтировании
    useEffect(() => {
        dispatch(loadSearchHistory());
    }, [dispatch]);

    // Генерируем теги на основе продуктов
    useEffect(() => {
        if (safeProducts.length) {
            const tags = new Set();

            safeProducts.forEach(product => {
                if (product.name) {
                    tags.add(product.name);
                }
                if (Array.isArray(product.categories)) {
                    product.categories.forEach((category) => {
                        if (typeof category === 'object' && category?.name) {
                            tags.add(category.name);
                        }
                    });
                }
                if (product.supplier?.companyName) {
                    tags.add(product.supplier.companyName);
                }
            });

            setSuggestedTags(Array.from(tags).slice(0, 15));
        }
    }, [safeProducts]);

    // Обработка нажатия кнопки "назад" на Android
    useEffect(() => {
        if (Platform.OS === 'android') {
            const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
                if (keyboardVisible) {
                    Keyboard.dismiss();
                    return true;
                }

                // Если клавиатура не видна, выполняем переход назад
                navigation.goBack();
                return true;
            });

            return () => {
                backHandler.remove();
            };
        }
    }, [keyboardVisible, navigation]);

    // Серверный поиск по всему каталогу с debounce
    useEffect(() => {
        const trimmedQuery = inputText.trim();

        const timeoutId = setTimeout(() => {
            if (!trimmedQuery) {
                dispatch(clearSearchResults());
                return;
            }

            dispatch(searchProducts({ search: trimmedQuery, page: 1, limit: 50 }));
        }, 300);

        return () => clearTimeout(timeoutId);
    }, [dispatch, inputText]);

    const handleProductPress = (product) => {
        console.log('SearchScreen: handleProductPress called with product:', product);

        if (!product || !product.id) {
            console.warn('SearchScreen: Product is null or missing ID');
            return;
        }

        console.log('SearchScreen: Navigating to ProductDetail with ID:', product.id);
        dispatch(resetCurrentProduct());
        dispatch(addSearchQuery(product.name));

        // Используем прямую навигацию внутри SearchStack
        navigation.navigate('ProductDetail', {
            productId: product.id,
            fromScreen: 'Search'
        });
    };

    // Обработчик нажатия на элемент истории
    const handleSearchHistoryPress = (historyItem) => {
        setInputText(historyItem);
        dispatch(addSearchQuery(historyItem));
        Keyboard.dismiss();
        navigation.navigate('SearchResults', {
            searchQuery: historyItem
        });
    };


    const handleSearch = () => {
        const trimmed = inputText.trim();
        if (trimmed) {
            dispatch(addSearchQuery(trimmed));
            dispatch(searchProducts({ search: trimmed, page: 1, limit: 50 }));

            Keyboard.dismiss();

            navigation.navigate('SearchResults', {
                searchQuery: trimmed
            });
        }
    };

    // Обработчик нажатия на тег
    const handleTagPress = (tag) => {
        setInputText(tag);
        dispatch(addSearchQuery(tag));
        Keyboard.dismiss();
        navigation.navigate('SearchResults', {
            searchQuery: tag
        });
    };

    // Обработчик очистки поля поиска
    const handleClearSearch = () => {
        setInputText('');
        dispatch(clearSearchResults());
    };

    // Обработчик нажатия "Отмена"
    const handleCancel = () => {
        Keyboard.dismiss();
        const parent = navigation.getParent();
        if (parent) {
            parent.navigate('MainTab');
        } else {
            navigation.navigate('MainTab');
        }
    };

    // Обработчик фокуса на поле поиска
    const handleFocus = () => {
        setIsFocused(true);
        if (!inputText.trim()) {
            setShowingHistory(true);
        }
    };

    // Обработчик потери фокуса
    const handleBlur = () => {
        setIsFocused(false);
        setShowingHistory(false);
    };

    const handleSearchTextChange = (text) => {
        setInputText(text);
        if (!text.trim() && isFocused) {
            setShowingHistory(true);
        } else {
            setShowingHistory(false);
        }
    };

    // Функция для закрытия клавиатуры при нажатии на фон
    const dismissKeyboard = () => {
        Keyboard.dismiss();
    };

    return (
        <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
            <TouchableWithoutFeedback onPress={dismissKeyboard}>
                <View style={styles.logoWrapper}>
                    <View style={styles.logoContainer}>
                        <LogoSvg width={29} height={25} />
                    </View>
                </View>
            </TouchableWithoutFeedback>

            <View style={styles.header}>
                <ScreenSearchBar
                    ref={searchInputRef}
                    value={inputText}
                    onChangeText={handleSearchTextChange}
                    onClear={handleClearSearch}
                    onFocus={handleFocus}
                    onBlur={handleBlur}
                    onCancel={handleCancel}
                    onSubmitEditing={handleSearch}
                    showFullWidth={showingHistory}
                    historyMode={showingHistory}

                />
            </View>

            <TouchableWithoutFeedback onPress={dismissKeyboard}>
                <View style={styles.content}>
                    {isLoading ? (
                        <Loader />
                    ) : error ? (
                        <View style={styles.errorContainer}>
                            <Text style={styles.errorText}>{getReadableErrorMessage(error)}</Text>
                        </View>
                    ) : (
                        <>
                            {/* Когда поле поиска в фокусе и пустое - показываем историю поиска */}
                            {isFocused && !inputText.trim() && (
                                <SearchHistory
                                    onItemPress={handleSearchHistoryPress}
                                    searchInputRef={searchInputRef}
                                />
                            )}

                            {inputText.trim() !== '' && (
                                <>
                                    {searchError ? (
                                        <View style={styles.errorContainer}>
                                            <Text style={styles.errorText}>
                                                {getReadableErrorMessage(searchError)}
                                            </Text>
                                        </View>
                                    ) : (
                                        <>
                                            {isSearchLoading && filteredSuggestions.length === 0 && (
                                                <Loader />
                                            )}
                                            {(filteredSuggestions.length > 0 || !isSearchLoading) && (
                                                <ProductSuggestions
                                                    products={filteredSuggestions}
                                                    searchQuery={inputText}
                                                    onProductPress={handleProductPress}
                                                />
                                            )}
                                        </>
                                    )}
                                </>
                            )}

                            {!isFocused && !inputText.trim() && (
                                <PopularTags
                                    tags={suggestedTags}
                                    onTagPress={handleTagPress}
                                />
                            )}
                        </>
                    )}
                </View>
            </TouchableWithoutFeedback>
        </SafeAreaView>
    );
};

const createStyles = (colors) => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.background,
    },
    logoWrapper: {
        paddingHorizontal: 40,
    },
    logoContainer: {
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 25,
        marginTop: 80
    },
    searchBarContainer: {
        paddingHorizontal: normalize(16),
        paddingVertical: normalize(10),
        justifyContent: 'center',
        alignItems: 'center',
        width: '100%',
    },
    header: {
        paddingHorizontal: 30,
        width: '100%',
    },
    content: {
        flex: 1,
        paddingHorizontal: 16,
        paddingTop: normalize(32),
        paddingBottom: 16,
    },
    errorContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    errorText: {
        color: colors.error,
        textAlign: 'center',
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_md,
    },
});