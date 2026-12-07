import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Image,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { Asset } from 'expo-asset';
import { Color, FontFamily, FontSize } from '@shared/styles/GlobalStyles';
import { ReusableModal } from '@shared/ui/Modal';
import { useTheme } from '@shared/theme/ThemeProvider';
import { ROUTE_VAN_IMAGES } from '@entities/chat/lib/routeVans';

const readError = (error) => {
  if (!error) return 'Не удалось отправить маршрут';
  if (typeof error === 'string') return error;
  return error.message || 'Не удалось отправить маршрут';
};

async function vanToFile(van) {
  const asset = Asset.fromModule(van.source);
  if (!asset.localUri) {
    await asset.downloadAsync();
  }
  const uri = asset.localUri || asset.uri;
  if (!uri) {
    throw new Error('Не удалось подготовить картинку фургона');
  }
  return {
    uri,
    name: `${van.id}.png`,
    type: 'image/png',
  };
}

const routeWord = (count) => {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'маршрут';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'маршрута';
  return 'маршрутов';
};

const createDraft = () => ({
  key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  selectedId: ROUTE_VAN_IMAGES[0].id,
  text: '',
});

export const RoutePostComposerModal = ({ visible, onClose, onSubmit }) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [routes, setRoutes] = useState(() => [createDraft()]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setRoutes([createDraft()]);
    setSending(false);
  }, [visible]);

  const canSend = routes.length > 0
    && routes.every((route) => route.selectedId && route.text.trim().length > 0)
    && !sending;

  const updateRoute = (key, patch) => {
    setRoutes((current) => current.map((route) => (
      route.key === key ? { ...route, ...patch } : route
    )));
  };

  const handleSend = async () => {
    if (!canSend) return;

    setSending(true);
    try {
      const prepared = [];
      for (const route of routes) {
        const van = ROUTE_VAN_IMAGES.find((item) => item.id === route.selectedId);
        if (!van) throw new Error('Выберите картинку фургона');
        prepared.push({
          file: await vanToFile(van),
          text: route.text.trim(),
        });
      }
      await onSubmit?.({ routes: prepared });
    } catch (error) {
      Alert.alert('Не удалось отправить маршрут', readError(error));
      setSending(false);
    }
  };

  return (
    <ReusableModal
      visible={visible}
      onClose={onClose}
      title="Маршрут"
      height={92}
      disableSwipe={sending}
      fullScreenOnKeyboard
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.lead}>
          Можно отправить сколько угодно маршрутов. У каждого свои остановки и своя картинка.
        </Text>
        {routes.map((route, index) => (
          <View key={route.key} style={styles.routeCard}>
            <View style={styles.routeHead}>
              <Text style={styles.routeTitle}>{`Маршрут ${index + 1}`}</Text>
              {routes.length > 1 ? (
                <TouchableOpacity
                  onPress={() => setRoutes((current) => current.filter((item) => item.key !== route.key))}
                  disabled={sending}
                >
                  <Text style={styles.removeText}>Убрать</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={styles.vans}>
              {ROUTE_VAN_IMAGES.map((van) => {
                const selected = van.id === route.selectedId;
                return (
                  <TouchableOpacity
                    key={van.id}
                    style={[styles.vanCard, selected && styles.vanCardSelected]}
                    onPress={() => updateRoute(route.key, { selectedId: van.id })}
                    disabled={sending}
                    activeOpacity={0.8}
                  >
                    <Image source={van.source} style={styles.vanImage} resizeMode="contain" />
                    <Text style={[styles.vanTitle, selected && styles.vanTitleSelected]}>{van.title}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              style={styles.input}
              value={route.text}
              onChangeText={(value) => updateRoute(route.key, { text: value })}
              placeholder="Текст маршрута"
              placeholderTextColor={isDark ? colors.textTertiary : Color.gray}
              multiline
              textAlignVertical="top"
              editable={!sending}
              keyboardAppearance={isDark ? 'dark' : 'light'}
            />
          </View>
        ))}
        <TouchableOpacity
          style={styles.addButton}
          onPress={() => setRoutes((current) => [...current, createDraft()])}
          disabled={sending}
        >
          <Text style={styles.addButtonText}>Добавить маршрут</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
          onPress={handleSend}
          disabled={!canSend}
        >
          {sending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.sendButtonText}>
              {routes.length > 1 ? `Отправить ${routes.length} ${routeWord(routes.length)}` : 'Отправить'}
            </Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </ReusableModal>
  );
};

const createStyles = (colors, isDark) => StyleSheet.create({
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  lead: {
    fontFamily: FontFamily.sFProText,
    fontSize: FontSize.size_sm,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: 12,
  },
  routeCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: isDark ? colors.border : '#e4e7f0',
    padding: 10,
    marginBottom: 12,
  },
  routeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  routeTitle: {
    fontFamily: FontFamily.sFProText,
    fontSize: FontSize.size_sm,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  removeText: {
    fontFamily: FontFamily.sFProText,
    fontSize: 13,
    color: isDark ? '#ffb4b4' : '#9b1c1c',
  },
  addButton: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: isDark ? colors.primary : Color.blue3,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  addButtonText: {
    fontFamily: FontFamily.sFProText,
    fontSize: FontSize.size_sm,
    fontWeight: '600',
    color: isDark ? colors.primary : Color.blue3,
  },
  vans: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  vanCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: isDark ? colors.border : '#e4e7f0',
    backgroundColor: isDark ? colors.surfaceElevated : '#f6f7fb',
    padding: 6,
    alignItems: 'center',
  },
  vanCardSelected: {
    borderColor: isDark ? colors.primary : Color.blue3,
    backgroundColor: isDark ? colors.cardBackground : '#eef2ff',
  },
  vanImage: {
    width: '100%',
    height: 78,
  },
  vanTitle: {
    marginTop: 6,
    fontFamily: FontFamily.sFProText,
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  vanTitleSelected: {
    color: colors.textPrimary,
    fontWeight: '600',
  },
  input: {
    minHeight: 160,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: isDark ? colors.border : '#d9deea',
    padding: 12,
    color: colors.textPrimary,
    fontFamily: FontFamily.sFProText,
    fontSize: FontSize.size_sm,
    marginBottom: 12,
  },
  sendButton: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: isDark ? colors.primary : Color.blue3,
  },
  sendButtonDisabled: {
    opacity: 0.45,
  },
  sendButtonText: {
    fontFamily: FontFamily.sFProText,
    fontSize: FontSize.size_md,
    fontWeight: '600',
    color: '#fff',
  },
});
