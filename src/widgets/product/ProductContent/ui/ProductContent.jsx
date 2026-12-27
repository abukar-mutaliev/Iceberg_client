import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, StyleSheet, Dimensions, TouchableWithoutFeedback } from 'react-native';
import { ProductInfo } from '@entities/product/ui/ProductInfo';
import { ProductRating } from '@features/feedback/ProductRating';
import { ProductPrice } from '@entities/product/ui/ProductPrice';
import { QuantityControl } from '@features/productQuantity/ui/QuantityControl';
import { TabsContainer } from '@features/tabs/ui/TabsContainer';
import { ProductDescription } from '@entities/product/ui/ProductDescription';
import { FeedbacksList } from '@features/feedback/FeedbacksList';
import { FeedbackAvatars } from '@entities/feedback/ui/FeedbackAvatars';
import { Border } from '@shared/styles/GlobalStyles';
import { useTheme } from '@shared/theme/ThemeProvider';
import { ScrollableBackgroundGradient } from "@shared/ui/BackgroundGradient";
import { HighlightChange } from "@shared/ui/HighlightChange/HighlightChange";
import { featureFlags } from '@shared/config/featureFlags';
import { ProductWarehouseInfo } from '@entities/product/ui/ProductWarehouseInfo';
import { useProductStock } from '@entities/warehouse/hooks/useProductStock';
import { isWeightBasedProduct, getWeightBasedBoxPrice } from '@shared/lib/isWeightBasedProduct';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export const ProductContent = React.memo(({
                                              product,
                                              feedbacks,
                                              feedbackLoading,
                                              feedbackError,
                                              isFeedbacksLoaded,
                                              quantity,
                                              activeTab,
                                              onQuantityChange,
                                              onTabChange,
                                              onRefreshFeedbacks,
                                              isUpdatingQuantity = false,
                                              maxQuantity,
                                              isInCart = false,
                                              onAddToCart,
                                              onUpdateQuantity,
                                              onRemoveFromCart,
                                              autoCartManagement = false,
                                              currentUser,
                                              navigation,
                                              canReplyAsSupplier = false,
                                              onReplySubmit = null,
                                              replyingFeedbackId = null,
                                              hideQuantityControl = false,
                                          }) => {
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const [feedbacksHeight, setFeedbacksHeight] = useState(600);
    const [isAvatarsExpanded, setIsAvatarsExpanded] = useState(false);

    const safeFeedbacks = useMemo(() => {
        return Array.isArray(feedbacks) ? feedbacks : [];
    }, [feedbacks]);

    const safeProduct = useMemo(() => ({
        ...product,
        feedbackCount: product?.feedbackCount || 0,
        type: product?.type || '',
        name: product?.name || '',
        price: product?.price || 0,
        weight: product?.weight || '',
        averageRating: product?.averageRating || 0,
        description: product?.description || '',
        id: product?.id || null,
        supplierId: product?.supplierId || null,
        supplier: product?.supplier || null,
        stockQuantity: product?.stockQuantity || 0,
        availableQuantity: product?.availableQuantity || product?.stockQuantity || 0,
    }), [product]);

    const productWithNormalizedPricing = useMemo(() => {
        const itemsPerBox = Number(safeProduct?.itemsPerBox) || 1;
        const isPendingLike = safeProduct?.moderationStatus === 'PENDING' || safeProduct?.moderationStatus === 'REJECTED';
        const effectiveUnitPrice = isPendingLike
            ? Number(safeProduct?.supplierProposedPrice ?? safeProduct?.price)
            : Number(safeProduct?.price);
        const explicitBoxPrice = isPendingLike
            ? Number(safeProduct?.supplierProposedBoxPrice ?? safeProduct?.boxPrice)
            : Number(safeProduct?.boxPrice);
        const hasExplicitBoxPrice = Number.isFinite(explicitBoxPrice) && explicitBoxPrice > 0;
        const unitPrice = Number.isFinite(effectiveUnitPrice) ? effectiveUnitPrice : 0;
        const isFish = isWeightBasedProduct(safeProduct);
        const boxPrice = isFish
            ? getWeightBasedBoxPrice({ ...safeProduct, price: unitPrice }, unitPrice)
            : (hasExplicitBoxPrice ? explicitBoxPrice : (unitPrice * itemsPerBox));

        return {
            ...safeProduct,
            price: unitPrice,
            boxPrice,
            itemsPerBox
        };
    }, [safeProduct]);

    const effectiveMaxQuantity = useMemo(() => {
        if (maxQuantity !== undefined) return maxQuantity;
        return safeProduct.availableQuantity > 0 ? safeProduct.availableQuantity : 999;
    }, [maxQuantity, safeProduct.availableQuantity]);

    const canViewWarehouseTab = useMemo(() => {
        const role = currentUser?.role;
        return role === 'SUPPLIER' || role === 'EMPLOYEE' || role === 'ADMIN';
    }, [currentUser?.role]);

    const showWarehouseTab = featureFlags.warehouseTracking && !!safeProduct.id && canViewWarehouseTab;
    const {
        warehousesWithStock,
        totalStock,
        availableStock,
        loading: stockLoading,
        warehousesLoading,
        error: stockError,
        warehousesError,
        refreshProductStock,
    } = useProductStock(safeProduct.id, {
        autoLoad: showWarehouseTab,
        findWarehouses: showWarehouseTab,
    });

    const tabs = useMemo(() => {
        const items = [
            { id: 'description', title: 'Описание' },
            { id: 'reviews', title: `Отзывы (${safeProduct.feedbackCount})` },
        ];
        if (showWarehouseTab) {
            items.splice(1, 0, { id: 'availability', title: 'Наличие' });
        }
        return items;
    }, [safeProduct.feedbackCount, showWarehouseTab]);

    useEffect(() => {
        if (activeTab === 'availability' && !showWarehouseTab) {
            onTabChange?.('description');
        }
    }, [activeTab, showWarehouseTab, onTabChange]);

    const handleFeedbacksLayout = useCallback((event) => {
        const { height } = event.nativeEvent.layout;
        const nextHeight = Math.max(height || 0, 600);

        // Не уменьшаем подложку отзывов на промежуточных рендерах,
        // чтобы не было скачков фона под блоком отзывов.
        setFeedbacksHeight(prevHeight => (
            nextHeight > prevHeight ? nextHeight : prevHeight
        ));
    }, []);

    const handleAvatarsToggle = useCallback(() => {
        setIsAvatarsExpanded((prev) => !prev);
    }, []);

    const handleAvatarPress = (clientId) => {
        if (navigation?.navigate && clientId) {
            navigation.navigate('UserPublicProfile', { userId: clientId });
        }
    };

    const contentBlock = (
        <View style={[styles.containerWrapper, { width: SCREEN_WIDTH }]}>
            <View style={[
                styles.container,
                {
                    backgroundColor: isDark ? colors.surface : 'white',
                    paddingBottom: activeTab === 'description' ? 16 : 0
                }
            ]}>
                <View style={styles.typeContainer}>
                    <HighlightChange value={safeProduct.name}>
                        <ProductInfo type={safeProduct.type} name={safeProduct.name} category={safeProduct.categories} />
                    </HighlightChange>
                </View>

                <View style={styles.priceContainer}>
                    <ProductPrice price={productWithNormalizedPricing.price} product={productWithNormalizedPricing} weight={productWithNormalizedPricing.weight} />

                    {!hideQuantityControl && (
                        <QuantityControl
                            quantity={quantity}
                            onQuantityChange={onQuantityChange}
                            style={styles.quantityControl}
                            isUpdating={isUpdatingQuantity}
                            maxQuantity={effectiveMaxQuantity}
                            disabled={safeProduct.availableQuantity <= 0}
                            isInCart={isInCart}
                            onAddToCart={onAddToCart}
                            onUpdateQuantity={onUpdateQuantity}
                            onRemoveFromCart={onRemoveFromCart}
                            autoCartManagement={autoCartManagement}
                        />
                    )}
                   
                </View>

                <View style={styles.ratingContainer}>
                    <HighlightChange value={safeProduct.averageRating}>
                        <ProductRating
                            rating={safeProduct.averageRating}
                            feedbackCount={safeProduct.feedbackCount}
                            feedbacks={safeFeedbacks}
                            productId={safeProduct.id}
                            canRate={true}
                        />

                    </HighlightChange>

                    <View
                        style={styles.avatarsContainer}
                        collapsable={false}
                        pointerEvents="box-none"
                    >
                        <FeedbackAvatars
                            feedbacks={safeFeedbacks}
                            isExpanded={isAvatarsExpanded}
                            onToggle={handleAvatarsToggle}
                            onAvatarPress={handleAvatarPress}
                        />
                    </View>
                </View>

                <TabsContainer
                    tabs={tabs}
                    activeTab={activeTab}
                    onTabChange={onTabChange}
                />

                {activeTab === 'description' && (
                    <View style={styles.descriptionContainer}>
                        <ProductDescription
                            shortDescription={safeProduct.name}
                            fullDescription={safeProduct.description}
                            style={styles.description}
                        />
                    </View>
                )}

                {activeTab === 'availability' && showWarehouseTab && (
                    <View style={styles.descriptionContainer}>
                        <ProductWarehouseInfo
                            warehousesWithStock={warehousesWithStock}
                            totalStock={totalStock}
                            availableStock={availableStock}
                            loading={stockLoading || warehousesLoading}
                            error={stockError || warehousesError}
                            onRetry={refreshProductStock}
                        />
                    </View>
                )}
            </View>
        </View>
    );

    const reviewsBlock = activeTab === 'reviews' && safeProduct.id && (
        <View
            style={styles.feedbacksContainer}
            onLayout={handleFeedbacksLayout}
        >
            <View style={styles.gradientContainer}>
                <ScrollableBackgroundGradient contentHeight={feedbacksHeight} />
            </View>
            <FeedbacksList
                productId={safeProduct.id}
                feedbacks={safeFeedbacks}
                isLoading={feedbackLoading}
                error={feedbackError}
                isDataLoaded={isFeedbacksLoaded}
                onRefresh={onRefreshFeedbacks}
                onAuthorPress={handleAvatarPress}
                canReplyAsSupplier={canReplyAsSupplier}
                onReplySubmit={onReplySubmit}
                replyingFeedbackId={replyingFeedbackId}
                style={styles.feedbacks}
            />
        </View>
    );

    return (
        <View style={styles.mainContainer}>
            <TouchableWithoutFeedback
                onPress={handleAvatarsToggle}
                disabled={!isAvatarsExpanded}
            >
                <View style={styles.mainContainer}>
                    {contentBlock}
                    {reviewsBlock}
                </View>
            </TouchableWithoutFeedback>
        </View>
    );
});

const createStyles = (colors, isDark) => StyleSheet.create({
    mainContainer: {
        flex: 1,
    },
    containerWrapper: {
        position: 'relative',
        marginTop: -10,
        zIndex: 10,
    },
    container: {
        borderBottomRightRadius: Border.br_xl,
        borderBottomLeftRadius: Border.br_xl,
        paddingHorizontal: 16,
        paddingBottom: 16,
        shadowColor: 'transparent',
        shadowRadius: 0,
        overflow: 'visible',
    },
    descriptionContainer: {
        backgroundColor: isDark ? colors.surface : 'white',
        borderRadius: 10,
        marginBottom: 16,
    },
    description: {
        backgroundColor: isDark ? colors.surface : 'white',
    },
    feedbacksContainer: {
        position: 'relative',
        marginTop: 10,
        paddingBottom: 0,
        paddingTop: 10,
        overflow: 'hidden',
    },
    gradientContainer: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        paddingBottom: 0,
        width: SCREEN_WIDTH,
    },
    feedbacks: {
        position: 'relative',
        zIndex: 1,
        paddingBottom: 0,
        paddingHorizontal: 16,
    },
    ratingContainer: {
        flexDirection: 'row',
        justifyContent: 'space-between',
    },
    priceContainer: {
        marginBottom: 8,
        position: 'relative',
    },
    quantityControl: {
        position: 'absolute',
        top: 4,
        right: 0,
        zIndex: 2,
    },
    avatarsContainer: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        paddingRight: 16,
        bottom: 8,
    },
    typeContainer: {
        position: 'relative',
    },
});