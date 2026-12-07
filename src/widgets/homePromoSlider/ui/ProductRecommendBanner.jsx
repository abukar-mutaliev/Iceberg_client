import React, { useMemo } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "@shared/theme/ThemeProvider";
import { ReliableImage } from "@shared/ui/ReliableImage";
import { isWeightBasedProduct } from "@shared/lib/isWeightBasedProduct";

const LIGHT_GRADIENTS = [
  ["#f7c6a3", "#fde7c2"],
  ["#c9dff6", "#f6d5e6"],
  ["#d5ecc4", "#f8e6b4"],
  ["#f4c7d8", "#fde8c8"],
  ["#d9d4f6", "#f6d5c9"],
];

const DARK_GRADIENTS = [
  ["#5C4733", "#4A3A2A"],
  ["#2E4054", "#4A2F3A"],
  ["#2F4A38", "#4A4328"],
  ["#4A2F3A", "#5C4733"],
  ["#3A3354", "#5C4733"],
];

const LABELS = ["Рекомендуем", "Попробуйте", "Может понравиться", "Присмотритесь", "Ещё вариант"];

function formatRecommendPrice(product) {
  const raw = product?.price;
  const value = typeof raw === "number" ? raw : parseFloat(raw);
  if (!Number.isFinite(value)) return null;
  const formatted = Math.round(value).toLocaleString("ru-RU");
  const unit = isWeightBasedProduct(product) ? "кг" : "шт";
  return `${formatted} ₽ / ${unit}`;
}

function productImageSource(product) {
  const images = product?.images;
  if (Array.isArray(images) && images.length > 0) return images[0];
  return product?.image || null;
}

export default function ProductRecommendBanner({ product, index = 0, onPress }) {
  const { isDark } = useTheme();
  const styles = useMemo(() => createStyles(isDark), [isDark]);
  const palette = isDark ? DARK_GRADIENTS : LIGHT_GRADIENTS;
  const gradientColors = palette[index % palette.length];
  const name = product?.name || product?.title || "Товар";
  const priceLabel = formatRecommendPrice(product);
  const hint = LABELS[index % LABELS.length];
  const subtitle = priceLabel ? `${hint} · ${priceLabel}` : hint;

  return (
    <Pressable
      onPress={() => onPress?.(product)}
      accessibilityRole="button"
      accessibilityLabel={`${hint}: ${name}`}
    >
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={styles.gradient}
      >
        <View style={styles.thumbWrap}>
          <ReliableImage
            source={productImageSource(product)}
            style={styles.thumb}
            resizeMode="cover"
            placeholderIconSize={18}
          />
        </View>

        <View style={styles.textBlock}>
          <Text
            style={styles.title}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {name}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const createStyles = (isDark) => StyleSheet.create({
  gradient: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 20,
    minHeight: 56,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: isDark ? 1 : 0,
    borderColor: isDark ? "rgba(244, 176, 196, 0.2)" : "transparent",
  },

  thumbWrap: {
    width: 36,
    height: 36,
    borderRadius: 8,
    overflow: "hidden",
    marginRight: 10,
    backgroundColor: isDark ? "rgba(244, 227, 215, 0.12)" : "rgba(255,255,255,0.45)",
  },

  thumb: {
    width: 36,
    height: 36,
  },

  textBlock: {
    flex: 1,
  },

  title: {
    fontSize: 14,
    fontWeight: "700",
    color: isDark ? "#F4E3D7" : "#3a2c2c",
  },

  subtitle: {
    fontSize: 12,
    color: isDark ? "rgba(244, 227, 215, 0.75)" : "#5f4b4b",
    marginTop: 1,
  },
});
