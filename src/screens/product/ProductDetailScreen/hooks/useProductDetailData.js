import { useEffect, useMemo, useState, useCallback } from 'react';
import { runAfterInteractions } from '@shared/lib/runAfterInteractions';
import { useDispatch, useSelector } from 'react-redux';
import { 
    selectSimilarProducts,
    selectOtherProducts,
    selectProducts,
    selectProductsHasMore,
    selectProductsLoadingMore,
    fetchProducts,
    resetCurrentProduct 
} from '@entities/product';
import { 
    selectFeedbacksByProductId,
    fetchProductFeedbacks 
} from '@entities/feedback';
import { selectCategories, fetchCategories } from '@entities/category';
import { useProductDetail } from '@entities/product';
import { useCartProduct } from '@entities/cart';
import { isWeightBasedProduct, getWeightBasedBoxPrice } from '@shared/lib/isWeightBasedProduct';

/**
 * Хук для управления данными ProductDetailScreen
 */
export const useProductDetailData = (productId, isMountedRef, createSafeTimeout, navigation) => {
    const dispatch = useDispatch();

    // Основные данные продукта
    const {
        product,
        supplier,
        isLoading,
        error,
        refreshData
    } = useProductDetail(productId);

    // Данные корзины
    const {
        isInCart,
        quantity: cartQuantity,
        addToCart,
        updateQuantity,
        removeFromCart,
        isAdding,
        isUpdating
    } = useCartProduct(productId);

    // Селекторы для дополнительных данных
    const categories = useSelector(selectCategories);
    
    const similarProducts = useSelector(state => {
        if (!productId) return [];
        try {
            return selectSimilarProducts(state, productId) || [];
        } catch (error) {
            console.warn('Error in selectSimilarProducts:', error);
            return [];
        }
    });

    const otherProducts = useSelector(state => {
        if (!productId) return [];
        try {
            return selectOtherProducts(state, productId) || [];
        } catch (error) {
            console.warn('Error in selectOtherProducts:', error);
            return [];
        }
    });

    const hasMoreProducts = useSelector(selectProductsHasMore);
    const isLoadingMoreProducts = useSelector(selectProductsLoadingMore);
    const allProducts = useSelector(selectProducts);
    const lastFetchScope = useSelector(state => state.products?.lastFetchScope || 'default');

    const [otherProductsPage, setOtherProductsPage] = useState(1);

    useEffect(() => {
        setOtherProductsPage(1);
    }, [productId]);

    const feedbacks = useSelector(state => {
        if (!productId) return [];
        try {
            return selectFeedbacksByProductId(state, productId) || [];
        } catch (error) {
            console.warn('Error in selectFeedbacksByProductId:', error);
            return [];
        }
    });

    // Загрузка категорий и товаров — откладываем до завершения анимации перехода
    useEffect(() => {
        const task = runAfterInteractions(() => {
            if (!categories || categories.length === 0) {
                dispatch(fetchCategories());
            }
            if (productId && (!allProducts || allProducts.length < 10)) {
                dispatch(fetchProducts({
                    page: 1,
                    limit: 20,
                    refresh: false,
                    usePublicCatalog: lastFetchScope === 'publicCatalog',
                }));
            }
        });
        return () => task.cancel?.();
    }, [productId, dispatch, categories?.length, allProducts?.length, lastFetchScope]);

    // Функция загрузки следующей страницы товаров
    const loadMoreProducts = useCallback(() => {
        if (!isLoadingMoreProducts && hasMoreProducts && productId) {
            const nextPage = otherProductsPage + 1;
            setOtherProductsPage(nextPage);
            dispatch(fetchProducts({
                page: nextPage,
                limit: 20,
                refresh: false,
                usePublicCatalog: lastFetchScope === 'publicCatalog',
            }));
        }
    }, [isLoadingMoreProducts, hasMoreProducts, otherProductsPage, dispatch, productId, lastFetchScope]);

    // Обработка отсутствующего productId
    useEffect(() => {
        if (!productId) {
            const possibleId = navigation.getState()?.routes?.find(route => 
                route.params?.id || route.params?.productId
            )?.params;
            
            if (possibleId?.id || possibleId?.productId) {
                navigation.setParams({ productId: possibleId.id || possibleId.productId });
            } else {
                createSafeTimeout(() => {
                    if (isMountedRef.current && navigation.canGoBack()) {
                        navigation.goBack();
                    }
                }, 100);
            }
        }
    }, [navigation, productId, createSafeTimeout, isMountedRef]);

    // Обогащение продукта дополнительными данными
    const enrichedProduct = useMemo(() => {
        if (!product || !product.id) return null;
        
        const itemsPerBox = product.itemsPerBox || 1;
        const pricePerItem = product.price || 0;
        const stockBoxes = product.stockQuantity || 0;
        const totalItems = stockBoxes * itemsPerBox;

        // Обрабатываем категории
        let productCategories = [];
        if (product.categories && Array.isArray(product.categories)) {
            productCategories = product.categories;
        } else if (product.category) {
            productCategories = [product.category];
        }

        // Обогащаем категории данными
        const enrichedCategories = productCategories.map(category => {
            if (typeof category === 'object' && category.name) {
                return category;
            }
            
            if (typeof category === 'number' || typeof category === 'string') {
                const categoryId = parseInt(category);
                const foundCategory = categories?.find(cat => cat.id === categoryId);
                if (foundCategory) {
                    return foundCategory;
                }
                return { id: categoryId, name: `Категория ${category}` };
            }
            
            return category;
        });

        const productForPricing = { ...product, categories: enrichedCategories, itemsPerBox };
        const boxPrice = isWeightBasedProduct(productForPricing)
            ? getWeightBasedBoxPrice(productForPricing, pricePerItem)
            : (product.boxPrice || (pricePerItem * itemsPerBox));

        const enriched = {
            ...product,
            itemsPerBox,
            pricePerItem,
            boxPrice,
            stockBoxes,
            totalItems,
            categories: enrichedCategories,
            availableQuantity: totalItems,
            displayStockQuantity: stockBoxes,
            stockQuantity: totalItems,
        };
        
        return supplier ? { ...enriched, supplier } : enriched;
    }, [product, supplier, categories]);

    // Изображения продукта
    const productImages = useMemo(() => {
        if (!enrichedProduct || !enrichedProduct.images || !Array.isArray(enrichedProduct.images)) {
            return [];
        }
        return enrichedProduct.images;
    }, [enrichedProduct]);

    // Функция обновления отзывов
    const handleRefreshFeedbacks = async () => {
        if (productId) {
            try {
                await dispatch(fetchProductFeedbacks(productId)).unwrap();
            } catch (err) {
                console.error('Error refreshing feedbacks:', err);
            }
        }
    };

    return {
        // Основные данные
        product,
        supplier,
        isLoading,
        error,
        refreshData,
        enrichedProduct,
        productImages,
        
        // Данные корзины
        isInCart,
        cartQuantity,
        addToCart,
        updateQuantity,
        removeFromCart,
        isAdding,
        isUpdating,
        
        // Дополнительные данные
        categories,
        similarProducts,
        otherProducts,
        hasMoreProducts,
        isLoadingMoreProducts,
        feedbacks,
        
        // Функции
        handleRefreshFeedbacks,
        loadMoreProducts
    };
};

