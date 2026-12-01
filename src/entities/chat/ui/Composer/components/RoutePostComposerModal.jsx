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
import { Color, FontFamily, FontSize } from '@app/styles/GlobalStyles';
import { ReusableModal } from '@shared/ui/Modal';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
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

export const RoutePostComposerModal = ({ visible, onClose, onSubmit }) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [selectedId, setSelectedId] = useState(ROUTE_VAN_IMAGES[0].id);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSelectedId(ROUTE_VAN_IMAGES[0].id);
    setText('');
    setSending(false);
  }, [visible]);

  const canSend = Boolean(selectedId) && text.trim().length > 0 && !sending;

  const handleSend = async () => {
    if (!canSend) return;
    const van = ROUTE_VAN_IMAGES.find((item) => item.id === selectedId);
    if (!van) return;

    setSending(true);
    try {
      const file = await vanToFile(van);
      await onSubmit?.({ file, text: text.trim() });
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
        <Text style={styles.lead}>Выберите картинку фургона и вставьте текст маршрута.</Text>
        <View style={styles.vans}>
          {ROUTE_VAN_IMAGES.map((van) => {
            const selected = van.id === selectedId;
            return (
              <TouchableOpacity
                key={van.id}
                style={[styles.vanCard, selected && styles.vanCardSelected]}
                onPress={() => setSelectedId(van.id)}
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
          value={text}
          onChangeText={setText}
          placeholder="Текст маршрута"
          placeholderTextColor={isDark ? colors.textTertiary : Color.gray}
          multiline
          textAlignVertical="top"
          editable={!sending}
          keyboardAppearance={isDark ? 'dark' : 'light'}
        />
        <TouchableOpacity
          style={[styles.sendButton, !canSend && styles.sendButtonDisabled]}
          onPress={handleSend}
          disabled={!canSend}
        >
          {sending ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.sendButtonText}>Отправить</Text>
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
