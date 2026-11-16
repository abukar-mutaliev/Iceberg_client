import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    TextInput,
    ActivityIndicator,
    Alert,
    ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Color, FontFamily, FontSize } from '@app/styles/GlobalStyles';
import { ReusableModal } from '@shared/ui/Modal';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import { stopApi } from '@entities/stop';

const readError = (error) => {
    if (!error) return 'Не удалось разобрать маршрут';
    if (typeof error === 'string') return error;
    return error.message || 'Не удалось разобрать маршрут';
};

const formatPostedAt = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
    });
};

export const ApplyRoutePostModal = ({ visible, onClose, onApplied }) => {
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const [loading, setLoading] = useState(false);
    const [applying, setApplying] = useState(false);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState(null);
    const [pasteMode, setPasteMode] = useState(false);
    const [draftText, setDraftText] = useState('');
    const [selections, setSelections] = useState({});

    const loadPreview = useCallback(async (text) => {
        setLoading(true);
        setError('');
        try {
            const body = await stopApi.previewRoutePost(text);
            const nextPreview = body?.data;
            if (!nextPreview?.entries?.length) {
                setPreview(null);
                setError('В тексте нет остановок со временем');
                return;
            }
            const nextSelections = {};
            nextPreview.entries.forEach((entry) => {
                if (entry.status === 'matched' && entry.stop?.id) {
                    nextSelections[entry.index] = entry.stop.id;
                }
            });
            setSelections(nextSelections);
            setPreview(nextPreview);
        } catch (loadError) {
            setPreview(null);
            setError(readError(loadError));
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!visible) return;
        setPasteMode(false);
        setDraftText('');
        setPreview(null);
        loadPreview();
    }, [visible, loadPreview]);

    const unresolvedAmbiguous = (preview?.entries || []).filter((entry) => (
        entry.status === 'ambiguous' && !selections[entry.index]
    ));
    const unmatched = (preview?.entries || []).filter((entry) => entry.status === 'unmatched');
    const assignments = (preview?.entries || []).flatMap((entry) => {
        const stopId = selections[entry.index];
        if (!stopId) return [];
        return [{ index: entry.index, stopId }];
    });
    const everyEntryAssigned = (preview?.entries || []).length > 0
        && preview.entries.every((entry) => selections[entry.index]);
    const canApply = !loading && !applying && assignments.length > 0 && unresolvedAmbiguous.length === 0;

    const handleApply = useCallback(async () => {
        if (!canApply || !preview?.text) return;
        setApplying(true);
        try {
            const body = await stopApi.applyRoutePost({
                text: preview.text,
                assignments,
                hideOmitted: everyEntryAssigned,
            });
            const result = body?.data || {};
            const updatedCount = result.updated?.length || 0;
            const hiddenCount = result.hidden?.length || 0;
            const warning = result.warnings?.length ? `\n${result.warnings[0]}` : '';
            Alert.alert(
                'Маршрут применён',
                `Обновлено остановок: ${updatedCount}. Скрыто на эту дату: ${hiddenCount}.${warning}`
            );
            onApplied?.();
            onClose?.();
        } catch (applyError) {
            Alert.alert('Не удалось применить маршрут', readError(applyError));
        } finally {
            setApplying(false);
        }
    }, [assignments, canApply, everyEntryAssigned, onApplied, onClose, preview?.text]);

    const renderEntry = (entry) => {
        const selectedId = selections[entry.index];
        const selected = entry.candidates.find((stop) => stop.id === selectedId) || entry.stop;
        const needsChoice = entry.status === 'ambiguous' || (entry.candidates?.length > 1);

        return (
            <View key={entry.index} style={styles.entryCard}>
                <Text style={styles.entryPlace}>{entry.place}</Text>
                {!!entry.landmark && <Text style={styles.entryLandmark}>{entry.landmark}</Text>}
                <Text style={styles.entryTime}>{entry.startLabel}–{entry.endLabel}</Text>
                {entry.status === 'unmatched' ? (
                    <Text style={styles.entryWarn}>Остановка не найдена. Эта строка не запишется.</Text>
                ) : (
                    <Text style={styles.entryStop} numberOfLines={2}>
                        {selected?.address || 'Выберите остановку'}
                    </Text>
                )}
                {needsChoice && entry.candidates.map((stop) => {
                    const active = stop.id === selectedId;
                    return (
                        <TouchableOpacity
                            key={stop.id}
                            style={[styles.candidate, active && styles.candidateActive]}
                            onPress={() => setSelections((prev) => ({ ...prev, [entry.index]: stop.id }))}
                        >
                            <Text style={[styles.candidateText, active && styles.candidateTextActive]} numberOfLines={2}>
                                {stop.address}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </View>
        );
    };

    return (
        <ReusableModal
            visible={visible}
            onClose={onClose}
            title="Маршрут из чата"
            height={92}
            disableSwipe={applying}
            fullScreenOnKeyboard
        >
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                <Text style={styles.lead}>
                    Берётся текст последнего поста в канале «Маршруты». Картинка не используется. Время запишется после подтверждения.
                </Text>

                {loading ? (
                    <ActivityIndicator color={isDark ? colors.primary : Color.blue3} style={styles.loader} />
                ) : null}

                {!!error && !loading && <Text style={styles.error}>{error}</Text>}

                {preview && !loading ? (
                    <View>
                        <Text style={styles.meta}>
                            {preview.source === 'channel'
                                ? `Пост от ${formatPostedAt(preview.messageCreatedAt)}`
                                : 'Текст вставлен вручную'}
                            {preview.dateLabel ? ` · ${preview.dateLabel}` : ''}
                        </Text>
                        {preview.entries.map(renderEntry)}
                        {unmatched.length > 0 && (
                            <Text style={styles.note}>
                                Пока есть ненайденные строки, остальные остановки не скрываются.
                            </Text>
                        )}
                        {everyEntryAssigned && preview.omitted?.length > 0 && (
                            <View style={styles.omittedBox}>
                                <Text style={styles.omittedTitle}>Сегодня не покажутся клиентам</Text>
                                {preview.omitted.map((stop) => (
                                    <Text key={stop.id} style={styles.omittedItem} numberOfLines={2}>
                                        {stop.address}
                                    </Text>
                                ))}
                            </View>
                        )}
                    </View>
                ) : null}

                <TouchableOpacity
                    style={styles.pasteToggle}
                    onPress={() => setPasteMode((value) => !value)}
                    disabled={applying}
                >
                    <Ionicons name="create-outline" size={16} color={isDark ? colors.primary : Color.blue3} />
                    <Text style={styles.pasteToggleText}>
                        {pasteMode ? 'Скрыть поле текста' : 'Вставить текст вручную'}
                    </Text>
                </TouchableOpacity>

                {pasteMode && (
                    <View>
                        <TextInput
                            style={styles.input}
                            value={draftText}
                            onChangeText={setDraftText}
                            placeholder="Вставьте текст маршрута"
                            placeholderTextColor={isDark ? colors.textTertiary : Color.gray}
                            multiline
                            textAlignVertical="top"
                            keyboardAppearance={colors.keyboardAppearance}
                        />
                        <TouchableOpacity
                            style={[styles.secondaryButton, !draftText.trim() && styles.buttonDisabled]}
                            disabled={!draftText.trim() || loading || applying}
                            onPress={() => loadPreview(draftText.trim())}
                        >
                            <Text style={styles.secondaryButtonText}>Разобрать текст</Text>
                        </TouchableOpacity>
                    </View>
                )}

                <TouchableOpacity
                    style={[styles.applyButton, !canApply && styles.buttonDisabled]}
                    disabled={!canApply}
                    onPress={handleApply}
                >
                    {applying ? (
                        <ActivityIndicator color="#fff" />
                    ) : (
                        <Text style={styles.applyButtonText}>
                            {everyEntryAssigned ? 'Применить маршрут' : 'Применить распознанные'}
                        </Text>
                    )}
                </TouchableOpacity>
                {unresolvedAmbiguous.length > 0 && (
                    <Text style={styles.note}>Выберите остановку для спорных строк.</Text>
                )}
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
    loader: {
        marginVertical: 16,
    },
    error: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: isDark ? '#ffb4b4' : '#9b1c1c',
        marginBottom: 12,
    },
    meta: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: colors.textPrimary,
        fontWeight: '600',
        marginBottom: 10,
    },
    entryCard: {
        borderRadius: 12,
        padding: 12,
        marginBottom: 8,
        backgroundColor: isDark ? colors.surfaceElevated : '#f4f6fb',
    },
    entryPlace: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_base || 16,
        fontWeight: '600',
        color: colors.textPrimary,
    },
    entryLandmark: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: colors.textSecondary,
        marginTop: 2,
    },
    entryTime: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: isDark ? colors.primary : Color.blue3,
        marginTop: 4,
    },
    entryStop: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: colors.textPrimary,
        marginTop: 6,
    },
    entryWarn: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: isDark ? '#ffb4b4' : '#9b1c1c',
        marginTop: 6,
    },
    candidate: {
        marginTop: 6,
        borderRadius: 8,
        paddingVertical: 8,
        paddingHorizontal: 10,
        borderWidth: 1,
        borderColor: isDark ? colors.border : '#d9deea',
    },
    candidateActive: {
        borderColor: isDark ? colors.primary : Color.blue3,
        backgroundColor: isDark ? colors.cardBackground : '#eef2ff',
    },
    candidateText: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: colors.textPrimary,
    },
    candidateTextActive: {
        fontWeight: '600',
    },
    omittedBox: {
        marginTop: 4,
        marginBottom: 8,
    },
    omittedTitle: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        fontWeight: '600',
        color: colors.textPrimary,
        marginBottom: 4,
    },
    omittedItem: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: colors.textSecondary,
        marginBottom: 2,
    },
    note: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: colors.textSecondary,
        marginBottom: 8,
    },
    pasteToggle: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginTop: 8,
        marginBottom: 8,
    },
    pasteToggleText: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: isDark ? colors.primary : Color.blue3,
    },
    input: {
        minHeight: 120,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: isDark ? colors.border : '#d9deea',
        padding: 12,
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        marginBottom: 8,
    },
    secondaryButton: {
        borderRadius: 12,
        paddingVertical: 12,
        alignItems: 'center',
        backgroundColor: isDark ? colors.surfaceElevated : '#eef2ff',
        marginBottom: 10,
    },
    secondaryButtonText: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        fontWeight: '600',
        color: isDark ? colors.primary : Color.blue3,
    },
    applyButton: {
        borderRadius: 12,
        paddingVertical: 14,
        alignItems: 'center',
        backgroundColor: isDark ? colors.primary : Color.blue3,
        marginTop: 4,
    },
    applyButtonText: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_base || 16,
        fontWeight: '600',
        color: '#fff',
    },
    buttonDisabled: {
        opacity: 0.45,
    },
});
