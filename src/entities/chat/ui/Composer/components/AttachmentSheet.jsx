import React, { memo, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  Dimensions,
  Animated,
  PanResponder,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@shared/theme/ThemeProvider';

const SCREEN_WIDTH = Dimensions.get('window').width;
const GRID_GAP = 2;
const GRID_COLS = 4;
const TILE_SIZE = (SCREEN_WIDTH - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS;

const formatDuration = (seconds) => {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(total / 60);
  const secs = String(total % 60).padStart(2, '0');
  return `${mins}:${secs}`;
};

const ActionButton = memo(({ icon, color, label, onPress, disabled, styles }) => (
  <TouchableOpacity
    style={styles.actionItem}
    onPress={onPress}
    disabled={disabled}
    activeOpacity={0.75}
  >
    <View style={styles.actionIconWrap}>
      <Ionicons name={icon} size={26} color={color} />
    </View>
    <Text style={styles.actionLabel} numberOfLines={2}>{label}</Text>
  </TouchableOpacity>
));

const GalleryTile = memo(({ item, selected, onPress, styles }) => {
  const isVideo = item.mediaType === 'video';
  const previewSource = item.previewSource || {
    uri: item.mediaType === 'video' ? item.uri : (item.previewUri || item.uri),
  };

  return (
    <TouchableOpacity style={styles.tile} onPress={() => onPress(item)} activeOpacity={0.85}>
      <Image
        source={previewSource}
        style={styles.tileImage}
        contentFit="cover"
        recyclingKey={item.id}
      />
      {isVideo && (
        <View style={styles.videoBadge}>
          <Ionicons name="play" size={10} color="#fff" />
          <Text style={styles.videoBadgeText}>{formatDuration(item.duration)}</Text>
        </View>
      )}
      {selected && (
        <View style={styles.selectedOverlay}>
          <View style={styles.selectedBadge}>
            <Ionicons name="checkmark" size={14} color="#fff" />
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
});

export const AttachmentSheet = memo(({
  visible,
  heightAnim,
  expanded,
  onExpand,
  onCollapse,
  onClose,
  actions,
  assets,
  loading,
  loadingMore,
  unavailable,
  selectedIds,
  onSelectAsset,
  onLoadMore,
  onOpenSystemGallery,
  disabled,
}) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const listOffsetRef = useRef(0);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;

  const rows = useMemo(() => {
    const chunks = [];
    for (let i = 0; i < actions.length; i += 4) {
      chunks.push(actions.slice(i, i + 4));
    }
    return chunks;
  }, [actions]);

  const shouldHandleSheetGesture = (_, gesture) => {
    if (Math.abs(gesture.dy) < 10 || Math.abs(gesture.dy) <= Math.abs(gesture.dx)) {
      return false;
    }
    if (!expandedRef.current) return true;
    return listOffsetRef.current <= 2 && gesture.dy > 0;
  };

  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: shouldHandleSheetGesture,
    onMoveShouldSetPanResponderCapture: shouldHandleSheetGesture,
    onPanResponderRelease: (_, gesture) => {
      const swipedUp = gesture.dy < -36 || gesture.vy < -0.55;
      const swipedDown = gesture.dy > 36 || gesture.vy > 0.55;
      if (swipedUp) {
        onExpand?.();
        return;
      }
      if (!swipedDown) return;
      if (expandedRef.current) {
        onCollapse?.();
        return;
      }
      onClose?.();
    },
  }), [onClose, onCollapse, onExpand]);

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[styles.sheet, { height: heightAnim }]}
      {...panResponder.panHandlers}
    >
      <View style={styles.handleWrap}>
        <View style={styles.handle} />
      </View>

      <View style={styles.actions}>
        {rows.map((row, rowIndex) => (
          <View key={`row-${rowIndex}`} style={styles.actionRow}>
            {row.map((action) => (
              <ActionButton
                key={action.key}
                icon={action.icon}
                color={action.color}
                label={action.label}
                onPress={action.onPress}
                disabled={disabled}
                styles={styles}
              />
            ))}
            {row.length < 4 && Array.from({ length: 4 - row.length }).map((_, index) => (
              <View key={`spacer-${rowIndex}-${index}`} style={styles.actionItem} />
            ))}
          </View>
        ))}
      </View>

      {unavailable ? (
        <View style={styles.mediaArea}>
          <View style={styles.fallback}>
            <Text style={styles.fallbackText}>
              Чтобы выбрать фото, откройте системную галерею
            </Text>
            <TouchableOpacity style={styles.fallbackBtn} onPress={onOpenSystemGallery} disabled={disabled}>
              <Text style={styles.fallbackBtnText}>Открыть галерею</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <FlatList
          style={styles.mediaArea}
          data={assets}
          keyExtractor={(item) => item.id}
          numColumns={GRID_COLS}
          onEndReached={onLoadMore}
          onEndReachedThreshold={0.4}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          scrollEnabled={expanded}
          onScroll={(event) => {
            listOffsetRef.current = event.nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={styles.gridContent}
          ListEmptyComponent={
            loading ? (
              <View style={styles.loader}>
                <ActivityIndicator color={isDark ? colors.textSecondary : '#8696A0'} />
              </View>
            ) : (
              <View style={styles.fallback}>
                <Text style={styles.fallbackText}>В галерее пока нет медиа</Text>
              </View>
            )
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator color={isDark ? colors.textSecondary : '#8696A0'} />
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <GalleryTile
              item={item}
              selected={selectedIds.has(item.id)}
              onPress={onSelectAsset}
              styles={styles}
            />
          )}
        />
      )}
    </Animated.View>
  );
});

const createStyles = (colors, isDark) => StyleSheet.create({
  sheet: {
    overflow: 'hidden',
    backgroundColor: isDark ? '#0B141A' : '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 6,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: isDark ? '#3B4A54' : '#D1D7DB',
  },
  actions: {
    paddingHorizontal: 10,
    paddingBottom: 8,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  actionItem: {
    width: (SCREEN_WIDTH - 20) / 4,
    alignItems: 'center',
  },
  actionIconWrap: {
    width: 72,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: isDark ? '#1D282F' : '#F0F2F5',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: isDark ? '#2A3942' : '#E9EDEF',
  },
  actionLabel: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
    color: isDark ? '#8696A0' : '#667781',
  },
  mediaArea: {
    flex: 1,
  },
  gridContent: {
    paddingBottom: 12,
  },
  gridRow: {
    gap: GRID_GAP,
    marginBottom: GRID_GAP,
  },
  tile: {
    width: TILE_SIZE,
    height: TILE_SIZE,
    backgroundColor: isDark ? '#1D282F' : '#E9EDEF',
  },
  tileImage: {
    width: '100%',
    height: '100%',
  },
  videoBadge: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 2,
    gap: 3,
  },
  videoBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '600',
  },
  selectedOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 168, 132, 0.28)',
    alignItems: 'flex-end',
    padding: 6,
  },
  selectedBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#00A884',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 28,
  },
  fallbackText: {
    textAlign: 'center',
    color: isDark ? colors.textSecondary : '#667781',
    fontSize: 14,
    marginBottom: 12,
  },
  fallbackBtn: {
    backgroundColor: '#00A884',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  fallbackBtnText: {
    color: '#fff',
    fontWeight: '600',
  },
  loader: {
    paddingVertical: 36,
    alignItems: 'center',
  },
  footerLoader: {
    paddingVertical: 12,
    alignItems: 'center',
  },
});
