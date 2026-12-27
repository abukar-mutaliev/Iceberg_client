import React, {useRef, useState, useCallback, useEffect, useMemo} from "react";
import {Dimensions, Image, StyleSheet, View, Text, TouchableOpacity, useWindowDimensions} from "react-native";
import { LinearGradient } from 'expo-linear-gradient';
import Icon from 'react-native-vector-icons/MaterialIcons';
import PagerView from "react-native-pager-view";
import {CustomSliderIndicator} from "@shared/ui/CustomSliderIndicator";
import { ReliableImage, normalizeImageSource } from '@shared/ui/ReliableImage';
import { useTheme } from '@shared/theme/ThemeProvider';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DEFAULT_FRAME_HEIGHT = 350;
// Квадрат с небольшим допуском: 1000×1000 и кадры вроде 1080×1040.
const SQUARE_RATIO_TOLERANCE = 0.04;

const isNearlySquare = (ratio) => (
    typeof ratio === 'number' && ratio > 0 && Math.abs(ratio - 1) <= SQUARE_RATIO_TOLERANCE
);

export const ProductImage = ({ images, style, onImagePress }) => {
    const { width: screenWidth } = useWindowDimensions();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const [loadingError, setLoadingError] = useState({});
    const [activeIndex, setActiveIndex] = useState(0);
    const [layoutReady, setLayoutReady] = useState(false);
    const [aspectByUri, setAspectByUri] = useState({});
    // Соседние кадры — только после первого фото, чтобы открытие не декодировало всю галерею.
    const [extrasReady, setExtrasReady] = useState(false);
    const pagerRef = useRef(null);
    const prevImagesKeyRef = useRef(null);
    const extrasTimerRef = useRef(null);

    const imageArray = useMemo(() => {
        if (Array.isArray(images)) {
            return images.filter(item => item && (typeof item === 'string' || item.uri) && (typeof item === 'string' ? item.trim() !== '' : true));
        }
        if (!images) return [];
        if (typeof images === 'string' && images.trim() !== '') return [images];
        if (images.uri) return [images];
        return [];
    }, [images]);

    const imagesKey = imageArray.map(i => (typeof i === 'string' ? i : i?.uri || '')).join('|');

    const rememberAspect = useCallback((uri, width, height) => {
        if (!uri) return;
        const ratio = width > 0 && height > 0 ? width / height : -1;
        setAspectByUri((prev) => (prev[uri] === ratio ? prev : { ...prev, [uri]: ratio }));
    }, []);

    const frameWidth = screenWidth > 0 ? screenWidth : SCREEN_WIDTH;
    const activeUri = normalizeImageSource(imageArray[activeIndex])?.uri;
    const activeRatio = activeUri ? aspectByUri[activeUri] : null;
    const activeIsSquare = isNearlySquare(activeRatio);
    // Высоту меняем только когда уже известно, что кадр квадратный.
    // Иначе неквадратное фото с блюром сначала открывается на всю ширину и потом сжимается.
    const frameHeight = activeIsSquare && frameWidth > DEFAULT_FRAME_HEIGHT
        ? frameWidth
        : DEFAULT_FRAME_HEIGHT;
    const frameStyle = useMemo(
        () => ({ width: frameWidth, height: frameHeight }),
        [frameWidth, frameHeight]
    );

    useEffect(() => {
        if (prevImagesKeyRef.current !== null && prevImagesKeyRef.current !== imagesKey) {
            setLoadingError({});
            setActiveIndex(0);
            setExtrasReady(false);
            if (extrasTimerRef.current) {
                clearTimeout(extrasTimerRef.current);
                extrasTimerRef.current = null;
            }
        }
        prevImagesKeyRef.current = imagesKey;
    }, [imagesKey]);

    useEffect(() => () => {
        if (extrasTimerRef.current) {
            clearTimeout(extrasTimerRef.current);
        }
    }, []);

    const scheduleExtras = useCallback(() => {
        if (extrasTimerRef.current || imageArray.length < 2) return;
        extrasTimerRef.current = setTimeout(() => {
            setExtrasReady(true);
        }, 280);
    }, [imageArray.length]);

    const handleLayout = useCallback((event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width > 0 && height > 0) {
            setLayoutReady(true);
        }
    }, []);

    const handlePageSelected = useCallback((event) => {
        const newIndex = event.nativeEvent.position;
        setActiveIndex(newIndex);
    }, []);

    const goToPrevious = useCallback(() => {
        if (pagerRef.current && activeIndex > 0) {
            const targetIndex = activeIndex - 1;
            pagerRef.current.setPage(targetIndex);
            setActiveIndex(targetIndex);
        }
    }, [activeIndex]);

    const goToNext = useCallback(() => {
        if (pagerRef.current && activeIndex < imageArray.length - 1) {
            const targetIndex = activeIndex + 1;
            pagerRef.current.setPage(targetIndex);
            setActiveIndex(targetIndex);
        }
    }, [activeIndex, imageArray.length]);

    const handleImageError = useCallback((index) => {
        setLoadingError(prev => ({...prev, [index]: true}));
        if (index === activeIndex) {
            scheduleExtras();
        }
    }, [activeIndex, scheduleExtras]);

    const handleSlideLoad = useCallback((uri, meta) => {
        rememberAspect(uri, meta?.width, meta?.height);
        scheduleExtras();
    }, [rememberAspect, scheduleExtras]);

    const handleImagePress = useCallback((index) => {
        if (onImagePress && imageArray.length > 0) {
            onImagePress(imageArray, index);
        }
    }, [onImagePress, imageArray]);

    const PlaceholderComponent = useCallback(({ style: placeholderStyle }) => (
        <View style={[styles.placeholderContainer, placeholderStyle]}>
            <LinearGradient
                colors={['#dfe7ff', '#cdd6ff', '#bfc7ff']}
                style={styles.placeholderGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
            >
                <Icon name="image" size={64} color="rgba(255,255,255,0.95)" />
                <Text style={styles.placeholderText}>Нет фото</Text>
            </LinearGradient>
        </View>
    ), []);

    const shouldMountImage = (index) => (
        layoutReady && (index === activeIndex || (extrasReady && Math.abs(index - activeIndex) <= 1))
    );

    const renderImages = () => {
        return imageArray.map((item, index) => {
            const mounted = shouldMountImage(index);
            const blurredSource = normalizeImageSource(item);
            const slideRatio = blurredSource?.uri ? aspectByUri[blurredSource.uri] : null;
            const slideAspectKnown = typeof slideRatio === 'number';
            const slideIsSquare = isNearlySquare(slideRatio);
            const fillsFrame = slideIsSquare && frameHeight + 0.5 >= frameWidth;
            return (
                <View key={`image-${index}`} style={[styles.slide, frameStyle]} collapsable={false}>
                    {mounted ? (
                        <TouchableOpacity
                            style={styles.imageTouchable}
                            activeOpacity={0.9}
                            onPress={() => handleImagePress(index)}
                        >
                            {loadingError[index] ? (
                                <PlaceholderComponent />
                            ) : (
                                <View style={[styles.blurWrapper, !slideAspectKnown && styles.pendingImage]}>
                                    {blurredSource && slideAspectKnown && !fillsFrame ? (
                                        <Image
                                            source={blurredSource}
                                            style={styles.blurBackground}
                                            resizeMode="cover"
                                            blurRadius={20}
                                            fadeDuration={0}
                                        />
                                    ) : null}
                                    <ReliableImage
                                        source={item}
                                        style={styles.fullImage}
                                        resizeMode={fillsFrame ? 'cover' : 'contain'}
                                        priority={index === activeIndex ? 'high' : 'low'}
                                        showPlaceholder={false}
                                        fadeDuration={0}
                                        // Превью в списке кладёт в кэш iOS уменьшенную копию того же файла.
                                        // Отдельный ключ и полный декод дают резкость, как в полноэкранном просмотре.
                                        cacheKey={blurredSource?.uri ? `${blurredSource.uri}#hero` : undefined}
                                        allowDownscaling={false}
                                        enforceEarlyResizing={false}
                                        onLoad={index === activeIndex
                                            ? (meta) => handleSlideLoad(blurredSource?.uri, meta)
                                            : (meta) => rememberAspect(blurredSource?.uri, meta?.width, meta?.height)}
                                        onError={() => handleImageError(index)}
                                    />
                                </View>
                            )}
                        </TouchableOpacity>
                    ) : (
                        <View style={styles.blurWrapper} />
                    )}
                </View>
            );
        });
    };

    if (imageArray.length === 0) {
        return (
            <View style={[styles.container, style, frameStyle]} onLayout={handleLayout}>
                <PlaceholderComponent style={styles.slide} />
            </View>
        );
    }

    return (
        <View style={[styles.container, style, frameStyle]} onLayout={handleLayout}>
            <PagerView
                ref={pagerRef}
                style={[styles.pagerView, frameStyle]}
                initialPage={0}
                offscreenPageLimit={1}
                onPageSelected={handlePageSelected}
                overdrag={false}
                scrollEnabled={imageArray.length > 1}
            >
                {renderImages()}
            </PagerView>

            {imageArray.length > 1 && (
                <View style={styles.indicatorContainer} pointerEvents="none">
                    <CustomSliderIndicator
                        totalItems={imageArray.length}
                        activeIndex={activeIndex}
                    />
                </View>
            )}

            {imageArray.length > 1 && activeIndex > 0 && (
                <TouchableOpacity
                    style={[styles.navArrow, styles.navArrowLeft]}
                    onPress={goToPrevious}
                    activeOpacity={0.8}
                >
                    <Icon name="chevron-left" size={28} color="#fff" />
                </TouchableOpacity>
            )}
            {imageArray.length > 1 && activeIndex < imageArray.length - 1 && (
                <TouchableOpacity
                    style={[styles.navArrow, styles.navArrowRight]}
                    onPress={goToNext}
                    activeOpacity={0.8}
                >
                    <Icon name="chevron-right" size={28} color="#fff" />
                </TouchableOpacity>
            )}
        </View>
    );
};

const createStyles = (colors, isDark) => StyleSheet.create({
    container: {
        width: SCREEN_WIDTH,
        height: 350,
        overflow: 'hidden',
        margin: 0,
        padding: 0,
        backgroundColor: isDark ? colors.surface : '#F2F2F2',
    },
    pagerView: {
        flex: 1,
        width: SCREEN_WIDTH,
        height: 350,
    },
    slide: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        width: SCREEN_WIDTH,
        height: 350,
        margin: 0,
        padding: 0,
    },
    imageTouchable: {
        flex: 1,
        width: '100%',
        height: '100%',
    },
    blurWrapper: {
        flex: 1,
        width: '100%',
        height: '100%',
        justifyContent: 'center',
        alignItems: 'center',
        overflow: 'hidden',
        backgroundColor: isDark ? colors.surface : '#F2F2F2',
    },
    pendingImage: {
        opacity: 0,
    },
    blurBackground: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height: '100%',
        opacity: 0.9,
    },
    fullImage: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        height: '100%',
    },
    placeholderImage: {
        width: SCREEN_WIDTH * 0.7,
        height: SCREEN_WIDTH * 0.7,
        opacity: 0.7,
    },
    errorContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    placeholderContainer: {
        width: '100%',
        height: '100%',
        justifyContent: 'center',
        alignItems: 'center',
    },
    placeholderGradient: {
        width: '100%',
        height: '100%',
        justifyContent: 'center',
        alignItems: 'center',
    },
    placeholderText: {
        marginTop: 8,
        fontSize: 14,
        color: 'rgba(255,255,255,0.95)',
        fontWeight: '600',
    },
    indicatorContainer: {
        position: 'absolute',
        bottom: 60,
        width: '100%',
        alignItems: 'center',
        zIndex: 100,
    },
    navArrow: {
        position: 'absolute',
        top: '50%',
        marginTop: -22,
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: 'rgba(0,0,0,0.5)',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 101,
    },
    navArrowLeft: {
        left: 12,
    },
    navArrowRight: {
        right: 12,
    },
    navArrowText: {
        color: '#fff',
        fontSize: 28,
        fontWeight: '600',
        lineHeight: 28,
        textAlign: 'center',
    },
});