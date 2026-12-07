import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, ScrollView, StyleSheet } from "react-native";
import { useIsFocused, useNavigation } from "@react-navigation/native";
import { useSelector } from "react-redux";
import { selectProducts } from "@entities/product/model/selectors";
import { IceCreamSeasonBanner } from "@features/iceCreamSeasonBanner";
import { useTheme } from "@shared/theme/ThemeProvider";
import ProductRecommendBanner from "./ProductRecommendBanner";

const RECOMMEND_COUNT = 5;
const SLIDE_INTERVAL = 4500;
const SLIDE_ANIMATION_MS = 480;

function isRecommendable(product) {
  if (!product?.id) return false;
  const name = product.name || product.title;
  if (!name || typeof name !== "string" || !name.trim()) return false;
  const status = product.moderationStatus ? String(product.moderationStatus) : "";
  if (status === "PENDING" || status === "REJECTED") return false;
  if (product.isActive === false) return false;
  return true;
}

function hasStock(product) {
  const stock = Number(product?.stockQuantity);
  if (!Number.isFinite(stock)) return true;
  const reserved = Number(product?.reservedQuantity) || 0;
  return stock - reserved > 0;
}

function pickRandom(list, count) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(count, copy.length));
}

export default function HomePromoSlider() {
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const products = useSelector(selectProducts);
  const { isDark } = useTheme();
  const styles = useMemo(() => createStyles(isDark), [isDark]);

  const scrollRef = useRef(null);
  const indexRef = useRef(0);
  const pageWidthRef = useRef(0);
  const pauseUntilRef = useRef(0);
  const resetTimerRef = useRef(null);
  const movingRef = useRef(false);
  const [pageWidth, setPageWidth] = useState(0);
  const [active, setActive] = useState(0);
  const [recommended, setRecommended] = useState([]);

  useEffect(() => {
    const pool = (products || []).filter(isRecommendable);
    if (!pool.length) {
      setRecommended([]);
      return;
    }

    setRecommended((prev) => {
      const byId = new Map(pool.map((product) => [product.id, product]));
      const kept = prev.map((product) => byId.get(product.id)).filter(Boolean);
      if (kept.length >= RECOMMEND_COUNT) {
        return kept.slice(0, RECOMMEND_COUNT);
      }
      const used = new Set(kept.map((product) => product.id));
      const fresh = pool.filter((product) => !used.has(product.id));
      const inStock = fresh.filter(hasStock);
      const source = inStock.length ? inStock : fresh;
      const extra = pickRandom(source, RECOMMEND_COUNT - kept.length);
      if (!extra.length) return kept;
      return [...kept, ...extra];
    });
  }, [products, RECOMMEND_COUNT]);

  const slides = useMemo(() => ([
    { type: "season", key: "season" },
    ...recommended.map((product) => ({
      type: "product",
      key: `product-${product.id}`,
      product,
    })),
  ]), [recommended]);

  const slidesKey = slides.map((slide) => slide.key).join("|");
  const loopSlides = slides.length > 1 ? [...slides, slides[0]] : slides;

  const clearResetTimer = useCallback(() => {
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, []);

  const settlePage = useCallback((page) => {
    const count = slides.length;
    if (count < 1) return;
    if (page >= count) {
      clearResetTimer();
      scrollRef.current?.scrollTo({ x: 0, animated: false });
      indexRef.current = 0;
      setActive(0);
      return;
    }
    const next = Math.max(0, page);
    indexRef.current = next;
    setActive(next);
  }, [slides.length, clearResetTimer]);

  useEffect(() => {
    indexRef.current = 0;
    setActive(0);
    clearResetTimer();
    scrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [slidesKey, clearResetTimer]);

  useEffect(() => () => clearResetTimer(), [clearResetTimer]);

  const goToNext = useCallback(() => {
    const count = slides.length;
    const width = pageWidthRef.current;
    if (count < 2 || !width) return;
    if (Date.now() < pauseUntilRef.current) return;
    if (movingRef.current || indexRef.current >= count) return;

    const next = indexRef.current + 1;
    const wraps = next >= count;
    movingRef.current = true;
    scrollRef.current?.scrollTo({ x: next * width, animated: true });
    indexRef.current = wraps ? count : next;
    setActive(wraps ? 0 : next);

    clearResetTimer();
    resetTimerRef.current = setTimeout(() => {
      movingRef.current = false;
      if (!wraps) return;
      scrollRef.current?.scrollTo({ x: 0, animated: false });
      indexRef.current = 0;
      setActive(0);
    }, SLIDE_ANIMATION_MS);
  }, [slides.length, clearResetTimer]);

  useEffect(() => {
    if (!isFocused || slides.length < 2 || !pageWidth) return undefined;
    const timer = setInterval(goToNext, SLIDE_INTERVAL);
    return () => clearInterval(timer);
  }, [isFocused, slides.length, pageWidth, goToNext]);

  const handleLayout = useCallback((event) => {
    const width = Math.round(event.nativeEvent.layout.width);
    if (!width || Math.abs(width - pageWidthRef.current) < 1) return;
    pageWidthRef.current = width;
    setPageWidth(width);
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        x: indexRef.current * width,
        animated: false,
      });
    });
  }, []);

  const handleMomentumEnd = useCallback((event) => {
    const width = pageWidthRef.current;
    if (!width) return;
    movingRef.current = false;
    const page = Math.round(event.nativeEvent.contentOffset.x / width);
    settlePage(page);
  }, [settlePage]);

  const handleProductPress = useCallback((product) => {
    const productId = product?.id;
    if (!productId) return;
    requestAnimationFrame(() => {
      navigation.navigate("ProductDetail", {
        productId,
        fromScreen: "MainTab",
      });
    });
  }, [navigation]);

  const showDots = slides.length > 1;

  return (
    <View style={styles.outer} onLayout={handleLayout}>
      <View style={styles.shadow}>
        <View style={styles.clip}>
          {pageWidth > 0 ? (
            <ScrollView
              ref={scrollRef}
              horizontal
              pagingEnabled
              nestedScrollEnabled
              directionalLockEnabled
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={16}
              decelerationRate="fast"
              onScrollBeginDrag={() => {
                pauseUntilRef.current = Date.now() + 8000;
                movingRef.current = false;
                clearResetTimer();
              }}
              onScroll={(event) => {
                if (movingRef.current) return;
                const width = pageWidthRef.current;
                if (!width) return;
                const offset = event.nativeEvent.contentOffset.x;
                const page = Math.round(offset / width);
                if (Math.abs(offset - page * width) > 1) return;
                if (page === indexRef.current) return;
                settlePage(page);
              }}
              onMomentumScrollEnd={handleMomentumEnd}
            >
              {loopSlides.map((slide, index) => (
                <View key={`${slide.key}-${index}`} style={{ width: pageWidth }}>
                  {slide.type === "season" ? (
                    <IceCreamSeasonBanner embedded />
                  ) : (
                    <ProductRecommendBanner
                      product={slide.product}
                      index={index - 1}
                      onPress={handleProductPress}
                    />
                  )}
                </View>
              ))}
            </ScrollView>
          ) : (
            <IceCreamSeasonBanner embedded />
          )}
        </View>
        {showDots && (
          <View style={styles.dots} pointerEvents="none">
            {slides.map((slide, index) => (
              <View
                key={slide.key}
                style={[styles.dot, index === active && styles.dotActive]}
              />
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const createStyles = (isDark) => StyleSheet.create({
  outer: {
    marginHorizontal: 8,
    marginBottom: 10,
  },
  shadow: {
    borderRadius: 12,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: isDark ? 0.4 : 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  clip: {
    borderRadius: 12,
    overflow: "hidden",
    minHeight: 56,
  },
  dots: {
    position: "absolute",
    right: 8,
    top: 0,
    bottom: 0,
    justifyContent: "center",
    gap: 3,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: isDark ? "rgba(244, 227, 215, 0.35)" : "rgba(58, 44, 44, 0.28)",
  },
  dotActive: {
    height: 10,
    backgroundColor: isDark ? "rgba(244, 227, 215, 0.9)" : "rgba(58, 44, 44, 0.8)",
  },
});
