import React, { useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  Animated,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "@shared/theme/ThemeProvider";
import { CategoryIcon } from "@entities/category/ui/CategoryIcon";

export default function IceCreamSeasonBanner({ embedded = false }) {
  const scaleAnim = useRef(new Animated.Value(embedded ? 1 : 0.92)).current;
  const fadeAnim = useRef(new Animated.Value(embedded ? 1 : 0)).current;
  const { isDark } = useTheme();
  const styles = useMemo(() => createStyles(isDark), [isDark]);

  const gradientColors = isDark
    ? ["#4A2F3A", "#5C4733"]
    : ["#f4b0c4", "#fce0b8"];
  const iconColor = isDark ? "#F4E3D7" : "#3a2c2c";

  useEffect(() => {
    if (embedded) {
      fadeAnim.setValue(1);
      scaleAnim.setValue(1);
      return;
    }

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 700,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 7,
        useNativeDriver: true,
      }),
    ]).start();
  }, [embedded, fadeAnim, scaleAnim]);

  return (
    <Animated.View
      style={[
        styles.container,
        embedded && styles.embedded,
        {
          opacity: fadeAnim,
          transform: [{ scale: scaleAnim }],
        },
      ]}
    >
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[styles.gradient, embedded && styles.gradientEmbedded]}
      >
        <View style={styles.iconRow}>
          <CategoryIcon type="рожок" size={32} color={iconColor} />
          <Text style={styles.arrow}>+</Text>
          <CategoryIcon type="рыба" size={30} color={iconColor} />
        </View>

        <View style={styles.textBlock}>
          <Text
            style={styles.title}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            В продаже мороженое и рыба
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            Мороженое пока ещё в ассортименте
          </Text>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

const createStyles = (isDark) => StyleSheet.create({
  container: {
    marginHorizontal: 8,
    marginTop: 0,
    marginBottom: 10,
    borderRadius: 12,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: isDark ? 0.4 : 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },

  embedded: {
    marginHorizontal: 0,
    marginBottom: 0,
    elevation: 0,
    shadowOpacity: 0,
  },

  gradient: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 12,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: isDark ? 1 : 0,
    borderColor: isDark ? "rgba(244, 176, 196, 0.2)" : "transparent",
  },

  gradientEmbedded: {
    paddingRight: 20,
    minHeight: 56,
  },

  iconRow: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: 10,
  },

  arrow: {
    fontSize: 13,
    lineHeight: 16,
    marginHorizontal: 4,
    color: isDark ? "rgba(244, 227, 215, 0.7)" : "#5f4b4b",
    fontWeight: "700",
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
