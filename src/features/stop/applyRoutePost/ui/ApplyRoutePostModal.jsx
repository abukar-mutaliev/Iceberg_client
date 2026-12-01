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
    Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Color, FontFamily, FontSize } from '@app/styles/GlobalStyles';
import { ReusableModal } from '@shared/ui/Modal';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

export const ApplyRoutePostModal = ({ visible, onClose, onApplied, initialText = '' }) => {
    const { colors, isDark } = useTheme();
    const insets = useSafeAreaInsets();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const [loading, setLoading] = useState(false);
    const [applying, setApplying] = useState(false);
    const [error, setError] = useState('');
    const [preview, setPreview] = useState(null);
    const [pasteMode, setPasteMode] = useState(false);
    const [draftText, setDraftText] = useState('');
    const [selections, setSelections] = useState({});
    const [pickerIndex, setPickerIndex] = useState(null);
    const [pickerQuery, setPickerQuery] = useState('');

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
        const text = String(initialText || '').trim();
        setPasteMode(false);
        setDraftText(text);
        setPreview(null);
        setPickerIndex(null);
        setPickerQuery('');
        loadPreview(text || undefined);
    }, [visible, initialText, loadPreview]);

    const stopById = useMemo(() => {
        const map = new Map();
        (preview?.availableStops || []).forEach((stop) => map.set(stop.id, stop));
        (preview?.entries || []).forEach((entry) => {
            if (entry.stop) map.set(entry.stop.id, entry.stop);
            (entry.candidates || []).forEach((stop) => map.set(stop.id, stop));
        });
        return map;
    }, [preview]);

    const selectedIds = useMemo(
        () => new Set(Object.values(selections).filter(Boolean)),
        [selections]
    );
    const openRows = (preview?.entries || []).filter((entry) => !selections[entry.index]);
    const assignments = (preview?.entries || []).flatMap((entry) => {
        const stopId = selections[entry.index];
        if (!stopId) return [];
        return [{ index: entry.index, stopId }];
    });
    const everyEntryAssigned = (preview?.entries || []).length > 0
        && preview.entries.every((entry) => selections[entry.index]);
    const canApply = !loading && !applying && assignments.length > 0;
    const hiddenPreview = useMemo(() => {
        if (!everyEntryAssigned || !preview) return [];
        const rows = [];
        const seen = new Set();
        const push = (stop) => {
            if (!stop || selectedIds.has(stop.id) || seen.has(stop.id)) return;
            seen.add(stop.id);
            rows.push(stop);
        };
        (preview.omitted || []).forEach(push);
        (preview.entries || []).forEach((entry) => {
            if (entry.stop && entry.stop.id !== selections[entry.index]) push(entry.stop);
        });
        return rows;
    }, [everyEntryAssigned, preview, selectedIds, selections]);

    const pickerStops = useMemo(() => {
        const query = pickerQuery.trim().toLowerCase();
        return (preview?.availableStops || []).filter((stop) => {
            if (!query) return true;
            const address = String(stop.address || '').toLowerCase();
            const district = String(stop.districtName || '').toLowerCase();
            return address.includes(query) || district.includes(query);
        });
    }, [pickerQuery, preview]);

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

    const clearSelection = useCallback((index) => {
        setSelections((prev) => {
            const next = { ...prev };
            delete next[index];
            return next;
        });
    }, []);

    const chooseStop = useCallback((index, stopId) => {
        setSelections((prev) => {
            const next = { ...prev };
            Object.entries(next).forEach(([key, value]) => {
                if (Number(key) !== index && value === stopId) {
                    delete next[key];
                }
            });
            next[index] = stopId;
            return next;
        });
        setPickerIndex(null);
        setPickerQuery('');
    }, []);

    const renderEntry = (entry) => {
        const selectedId = selections[entry.index];
        const selected = selectedId ? stopById.get(selectedId) : null;
        const accent = isDark ? colors.primary : Color.blue3;

        return (
            <View key={entry.index} style={styles.entryCard}>
                <View style={styles.entryHead}>
                    <View style={styles.entryMain}>
                        <Text style={styles.entryPlace}>{entry.place}</Text>
                        {!!entry.landmark && <Text style={styles.entryLandmark}>{entry.landmark}</Text>}
                        <Text style={styles.entryTime}>{entry.startLabel}–{entry.endLabel}</Text>
                    </View>
                    {selectedId ? (
                        <TouchableOpacity
                            style={styles.removeButton}
                            onPress={() => clearSelection(entry.index)}
                            disabled={applying}
                        >
                            <Ionicons name="close" size={16} color={isDark ? '#ffb4b4' : '#9b1c1c'} />
                            <Text style={styles.removeButtonText}>Убрать</Text>
                        </TouchableOpacity>
                    ) : null}
                </View>
                {selected ? (
                    <Text style={styles.entryStop} numberOfLines={2}>{selected.address}</Text>
                ) : (
                    <Text style={styles.entryWarn}>Остановка не выбрана. Эта строка не запишется.</Text>
                )}
                {(entry.candidates || []).length > 1 && entry.candidates.map((stop) => {
                    const active = stop.id === selectedId;
                    return (
                        <TouchableOpacity
                            key={stop.id}
                            style={[styles.candidate, active && styles.candidateActive]}
                            onPress={() => chooseStop(entry.index, stop.id)}
                            disabled={applying}
                        >
                            <Text style={[styles.candidateText, active && styles.candidateTextActive]} numberOfLines={2}>
                                {stop.address}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
                <TouchableOpacity
                    style={styles.pickButton}
                    onPress={() => {
                        setPickerQuery('');
                        setPickerIndex(entry.index);
                    }}
                    disabled={applying}
                >
                    <Ionicons name="list-outline" size={16} color={accent} />
                    <Text style={styles.pickButtonText}>
                        {selected ? 'Выбрать другую остановку' : 'Выбрать остановку'}
                    </Text>
                </TouchableOpacity>
            </View>
        );
    };

    const pickerEntry = (preview?.entries || []).find((entry) => entry.index === pickerIndex);

    return (
        <>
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
                    {String(initialText || '').trim()
                        ? 'Пост отправлен. Проверьте, каким остановкам поставить это время. Картинка на время не влияет.'
                        : 'Берётся текст последнего поста в канале «Маршруты». Картинка не используется. Время запишется после подтверждения.'}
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
                        {openRows.length > 0 && (
                            <Text style={styles.note}>
                                Строки без остановки не запишутся. Остальные остановки скрываются, только когда выбрана каждая строка.
                            </Text>
                        )}
                        {hiddenPreview.length > 0 && (
                            <View style={styles.omittedBox}>
                                <Text style={styles.omittedTitle}>Сегодня не покажутся клиентам</Text>
                                {hiddenPreview.map((stop) => (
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
                {openRows.length > 0 && assignments.length > 0 && (
                    <Text style={styles.note}>Будут обновлены только строки с выбранной остановкой.</Text>
                )}
            </ScrollView>
        </ReusableModal>
            <Modal
                visible={pickerIndex != null}
                animationType="slide"
                onRequestClose={() => setPickerIndex(null)}
            >
                <View style={[styles.pickerScreen, { paddingTop: insets.top + 8 }]}>
                    <View style={styles.pickerHeader}>
                        <TouchableOpacity onPress={() => setPickerIndex(null)} style={styles.pickerClose}>
                            <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
                        </TouchableOpacity>
                        <Text style={styles.pickerTitle} numberOfLines={1}>
                            {pickerEntry ? pickerEntry.place : 'Остановка'}
                        </Text>
                    </View>
                    <TextInput
                        style={styles.pickerSearch}
                        value={pickerQuery}
                        onChangeText={setPickerQuery}
                        placeholder="Поиск по адресу"
                        placeholderTextColor={isDark ? colors.textTertiary : Color.gray}
                        autoCorrect={false}
                        keyboardAppearance={isDark ? 'dark' : 'light'}
                    />
                    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.pickerList}>
                        {pickerStops.map((stop) => {
                            const taken = selectedIds.has(stop.id) && selections[pickerIndex] !== stop.id;
                            const active = selections[pickerIndex] === stop.id;
                            return (
                                <TouchableOpacity
                                    key={stop.id}
                                    style={[styles.pickerItem, active && styles.pickerItemActive]}
                                    disabled={taken}
                                    onPress={() => chooseStop(pickerIndex, stop.id)}
                                >
                                    <Text style={[styles.pickerItemText, taken && styles.pickerItemTaken]} numberOfLines={2}>
                                        {stop.address || 'Адрес не указан'}
                                    </Text>
                                    {!!stop.districtName && (
                                        <Text style={styles.pickerItemDistrict}>{stop.districtName}</Text>
                                    )}
                                    {taken && <Text style={styles.pickerItemTaken}>Уже выбрана в другой строке</Text>}
                                </TouchableOpacity>
                            );
                        })}
                        {pickerStops.length === 0 && (
                            <Text style={styles.note}>Ничего не найдено</Text>
                        )}
                    </ScrollView>
                </View>
            </Modal>
        </>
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
    entryHead: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
    },
    entryMain: {
        flex: 1,
    },
    removeButton: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
        paddingVertical: 4,
        paddingHorizontal: 6,
    },
    removeButtonText: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: isDark ? '#ffb4b4' : '#9b1c1c',
    },
    pickButton: {
        marginTop: 8,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    pickButtonText: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: isDark ? colors.primary : Color.blue3,
        fontWeight: '600',
    },
    pickerScreen: {
        flex: 1,
        backgroundColor: isDark ? colors.background : '#f6f7fb',
        paddingTop: 12,
    },
    pickerHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        paddingBottom: 8,
    },
    pickerClose: {
        width: 40,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pickerTitle: {
        flex: 1,
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_md,
        fontWeight: '600',
        color: colors.textPrimary,
    },
    pickerSearch: {
        marginHorizontal: 16,
        marginBottom: 8,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: isDark ? colors.border : '#d9deea',
        paddingHorizontal: 12,
        paddingVertical: 10,
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        backgroundColor: isDark ? colors.surfaceElevated : '#fff',
    },
    pickerList: {
        paddingHorizontal: 16,
        paddingBottom: 28,
    },
    pickerItem: {
        paddingVertical: 12,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: isDark ? colors.border : '#e4e7f0',
    },
    pickerItemActive: {
        backgroundColor: isDark ? colors.surfaceElevated : '#eef2ff',
        borderRadius: 8,
        paddingHorizontal: 8,
    },
    pickerItemText: {
        fontFamily: FontFamily.sFProText,
        fontSize: FontSize.size_sm,
        color: colors.textPrimary,
    },
    pickerItemDistrict: {
        marginTop: 2,
        fontFamily: FontFamily.sFProText,
        fontSize: 12,
        color: colors.textSecondary,
    },
    pickerItemTaken: {
        marginTop: 2,
        fontFamily: FontFamily.sFProText,
        fontSize: 12,
        color: colors.textSecondary,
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
