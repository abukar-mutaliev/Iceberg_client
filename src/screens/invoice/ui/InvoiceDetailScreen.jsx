import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@shared/theme/ThemeProvider';
import { useAuth } from '@entities/auth/hooks/useAuth';
import { PERMISSIONS } from '@shared/config/permissions';
import { invoiceApi, invoiceErrorDetails, invoiceErrorMessage, logInvoice, INVOICE_STATUS_LABELS } from '@entities/invoice/api/invoiceApi';
import { suppliersApi } from '@entities/supplier/api/suppliersApi';
import WarehouseService from '@entities/warehouse/api/warehouseApi';
import { InvoiceHeader } from './InvoiceHeader';
import { InvoiceFilePreview } from './InvoiceFilePreview';
import { InvoiceCorrection } from './InvoiceCorrection';
import { InvoiceRecognitionProgress } from './InvoiceRecognitionProgress';
import { isRecognitionRunning } from '../lib/invoiceRecognitionProgress';
import { pickSupplier, supplierHint } from '../lib/invoiceSupplierMatch';
import { matchProductId, suggestProducts } from '../lib/invoiceProductMatch';
import { createProtectedRequest } from '@shared/api/api';

function dateInput(value) {
    if (!value) return '';
    return String(value).slice(0, 10);
}

function supplierOptions(payload) {
    const data = payload?.data ?? payload;
    const rows = data?.staff || data?.users || data?.suppliers || data?.items || (Array.isArray(data) ? data : []);
    return rows.map((row) => {
        if (row.supplier?.id) {
            return {
                id: row.supplier.id,
                name: row.supplier.companyName || row.name || `Поставщик ${row.supplier.id}`,
                inn: row.supplier.inn || null,
            };
        }
        if (row.companyName && row.id) return { id: row.id, name: row.companyName, inn: row.inn || null };
        return null;
    }).filter(Boolean);
}

function warehouseOptions(payload) {
    const data = payload?.data ?? payload;
    const rows = data?.warehouses || (Array.isArray(data) ? data : []);
    return rows.filter((row) => row && row.isActive !== false).map((row) => ({ id: row.id, name: row.name }));
}

function lineSignature(scan) {
    return (scan?.lines || []).map((line) => `${line.id}:${line.productId || 0}:${line.rawName || ''}`).join('|');
}

function applySuggestions(scan, products) {
    return {
        ...scan,
        lines: (scan.lines || []).map((line) => ({
            ...line,
            suggestions: line.productId ? [] : suggestProducts(line.rawName, products),
        })),
    };
}

function mergeScan(prev, next) {
    if (!prev || prev.id !== next?.id || !next?.lines) return next;
    if (!prev.supplierId || prev.supplierId !== next.supplierId) return next;
    const previous = new Map((prev.lines || []).map((line) => [line.id, line]));
    return {
        ...next,
        lines: next.lines.map((line) => {
            const older = previous.get(line.id);
            const incoming = Array.isArray(line.suggestions) ? line.suggestions : [];
            const kept = Array.isArray(older?.suggestions) ? older.suggestions : [];
            return { ...line, suggestions: incoming.length ? incoming : kept };
        }),
    };
}

export const InvoiceDetailScreen = ({ route }) => {
    const navigation = useNavigation();
    const scanId = route.params?.scanId;
    const insets = useSafeAreaInsets();
    const tabBarClearance = 80 + insets.bottom;
    const { colors } = useTheme();
    const { hasPermission } = useAuth();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const [scan, setScan] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [header, setHeader] = useState({ invoiceNumber: '', documentDate: '', note: '' });
    const [picker, setPicker] = useState(null);
    const [options, setOptions] = useState([]);
    const [productDraft, setProductDraft] = useState(null);
    const headerDirty = useRef(false);
    const supplierAttempt = useRef(null);
    const sawRecognition = useRef(false);
    const loadGen = useRef(0);
    const suggestedKey = useRef('');
    const [catalogReady, setCatalogReady] = useState(false);
    const [suggestionsReady, setSuggestionsReady] = useState(false);
    const [progressFinished, setProgressFinished] = useState(false);
    const canIntake = hasPermission(PERMISSIONS.INVOICE_INTAKE);

    const rememberHeader = (next) => {
        setHeader({
            invoiceNumber: next.invoiceNumber || '',
            documentDate: dateInput(next.documentDate),
            note: next.note || '',
        });
    };

    const load = useCallback(async ({ syncHeader = false } = {}) => {
        const gen = loadGen.current + 1;
        loadGen.current = gen;
        const next = await invoiceApi.get(scanId);
        if (gen !== loadGen.current) return next;
        setScan((prev) => mergeScan(prev, next));
        if (syncHeader || !headerDirty.current) rememberHeader(next);
        return next;
    }, [scanId]);

    useEffect(() => {
        setCatalogReady(false);
        setSuggestionsReady(false);
        setProgressFinished(false);
        sawRecognition.current = false;
        supplierAttempt.current = null;
        suggestedKey.current = '';
        loadGen.current += 1;
    }, [scanId]);

    useEffect(() => {
        if (!canIntake || !scanId) return undefined;
        let active = true;
        setLoading(true);
        load({ syncHeader: true })
            .catch((error) => Alert.alert('Накладная', invoiceErrorMessage(error)))
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [canIntake, scanId, load]);

    useEffect(() => {
        if (!scan || scan.cancelledAt || scan.supplyDocumentId) return undefined;
        if (scan.ocrStatus !== 'UPLOADED' && scan.ocrStatus !== 'PROCESSING') return undefined;
        const timer = setInterval(() => {
            load().catch(() => {});
        }, 1500);
        return () => clearInterval(timer);
    }, [scan?.ocrStatus, scan?.cancelledAt, scan?.supplyDocumentId, load]);

    const run = async (action) => {
        setBusy(true);
        try {
            await action();
            await load();
        } catch (error) {
            logInvoice('ошибка действия', invoiceErrorDetails(error));
            Alert.alert('Накладная', invoiceErrorMessage(error));
        } finally {
            setBusy(false);
        }
    };

    const editHeader = (patch) => {
        headerDirty.current = true;
        setHeader((prev) => ({ ...prev, ...patch }));
    };

    const ocrRunning = isRecognitionRunning(scan);
    const supplierHintNow = supplierHint(scan?.note);
    const supplierPending = Boolean(
        scan
        && !ocrRunning
        && !scan.cancelledAt
        && !scan.supplyDocumentId
        && !scan.supplierId
        && (supplierHintNow.inn || supplierHintNow.name)
        && !catalogReady
    );
    const lineKey = lineSignature(scan);
    const preparingSuggestions = Boolean(
        scan
        && !ocrRunning
        && !scan.cancelledAt
        && !scan.supplyDocumentId
        && scan.supplierId
        && !suggestionsReady
    );
    if (ocrRunning) sawRecognition.current = true;
    const showRecognition = Boolean(
        scan
        && !scan.cancelledAt
        && !scan.supplyDocumentId
        && sawRecognition.current
        && !progressFinished
    );
    const recognitionPhase = ocrRunning ? 'running' : (supplierPending || preparingSuggestions) ? 'matching' : 'done';
    const locked = Boolean(
        !scan
        || scan.cancelledAt
        || scan.supplyDocumentId
        || showRecognition
        || supplierPending
        || preparingSuggestions
    );

    const saveHeader = () => run(async () => {
        await invoiceApi.update(scan.id, {
            invoiceNumber: header.invoiceNumber,
            documentDate: header.documentDate ? `${header.documentDate}T00:00:00.000Z` : null,
            note: header.note,
        });
        headerDirty.current = false;
    });

    const collectSuppliers = async () => {
        const collected = [];
        for (let page = 1; page <= 10; page += 1) {
            const payload = await suppliersApi.getSuppliers({ page, limit: 50 });
            const rows = supplierOptions(payload);
            collected.push(...rows);
            const pages = payload?.data?.pages || payload?.pages || 1;
            if (page >= pages || rows.length < 50) break;
        }
        return collected;
    };

    useEffect(() => {
        if (!scan || scan.cancelledAt || scan.supplyDocumentId) return undefined;
        if (scan.ocrStatus === 'UPLOADED' || scan.ocrStatus === 'PROCESSING') return undefined;
        if (scan.supplierId) {
            setCatalogReady(true);
            return undefined;
        }
        const hint = supplierHint(scan.note);
        if (!hint.inn && !hint.name) {
            setCatalogReady(true);
            return undefined;
        }
        if (supplierAttempt.current === scan.id) return undefined;
        supplierAttempt.current = scan.id;
        let active = true;
        let finished = false;
        collectSuppliers()
            .then(async (rows) => {
                if (!active) return;
                const match = pickSupplier(hint, rows);
                if (!match) {
                    logInvoice('поставщик с накладной не найден в списке', { name: hint.name || null, inn: hint.inn || null });
                    finished = true;
                    setCatalogReady(true);
                    return;
                }
                logInvoice('поставщик с накладной', { id: match.id, name: match.name });
                await invoiceApi.update(scan.id, { supplierId: match.id });
                if (!active) return;
                await load();
                finished = true;
                setCatalogReady(true);
            })
            .catch((error) => {
                logInvoice('поставщик не выбран', invoiceErrorDetails(error));
                if (active) {
                    finished = true;
                    setCatalogReady(true);
                }
            });
        return () => {
            active = false;
            if (!finished) supplierAttempt.current = null;
        };
    }, [scan?.id, scan?.supplierId, scan?.ocrStatus, scan?.note, scan?.cancelledAt, scan?.supplyDocumentId, load]);

    useEffect(() => {
        if (!scan || scan.cancelledAt || scan.supplyDocumentId) return undefined;
        if (scan.ocrStatus === 'UPLOADED' || scan.ocrStatus === 'PROCESSING') return undefined;
        if (!scan.supplierId) {
            setSuggestionsReady(true);
            return undefined;
        }
        const key = `${scan.id}:${scan.supplierId}:${lineKey}`;
        if (suggestedKey.current === key) {
            setSuggestionsReady(true);
            return undefined;
        }
        const hasSuggestions = (scan.lines || []).some((line) => (line.suggestions || []).length);
        if (hasSuggestions) setSuggestionsReady(true);
        else setSuggestionsReady(false);
        let active = true;
        createProtectedRequest('get', `/api/products/supplier/${scan.supplierId}`, null, { timeout: 20000 })
            .then((payload) => {
                if (!active) return;
                const products = Array.isArray(payload?.data) ? payload.data : [];
                suggestedKey.current = key;
                setScan((prev) => {
                    if (!prev || prev.id !== scan.id || prev.supplierId !== scan.supplierId) return prev;
                    return applySuggestions(prev, products);
                });
                setSuggestionsReady(true);
            })
            .catch((error) => {
                logInvoice('подсказки не загрузились', invoiceErrorDetails(error));
                if (active) setSuggestionsReady(true);
            });
        return () => {
            active = false;
        };
    }, [scan?.id, scan?.supplierId, scan?.ocrStatus, scan?.cancelledAt, scan?.supplyDocumentId, lineKey]);

    const openSuppliers = () => run(async () => {
        setOptions(await collectSuppliers());
        setPicker('supplier');
    });

    const openWarehouses = () => run(async () => {
        const payload = await WarehouseService.getWarehouses({ limit: 100, page: 1 });
        setOptions(warehouseOptions(payload));
        setPicker('warehouse');
    });

    const chooseOption = (option) => run(async () => {
        const payload = picker === 'supplier'
            ? { supplierId: option.id }
            : { warehouseId: option.id };
        await invoiceApi.update(scan.id, payload);
        setPicker(null);
    });

    const saveLine = (line, patch) => run(async () => {
        await invoiceApi.updateLine(scan.id, line.id, patch);
    });

    const confirmLine = (line) => run(async () => {
        await invoiceApi.confirmLine(scan.id, line.id, Number(line.quantity));
    });

    const matchProducts = async () => {
        if (!scan.supplierId) {
            Alert.alert('Поставщик', 'Сначала выберите поставщика');
            return;
        }
        const pending = (scan.lines || []).filter((line) => !line.productId && line.rawName);
        if (!pending.length) {
            Alert.alert('Сопоставление', 'Все строки уже связаны с товарами');
            return;
        }
        setBusy(true);
        try {
            const payload = await createProtectedRequest(
                'get',
                `/api/products/supplier/${scan.supplierId}`,
                null,
                { timeout: 20000 }
            );
            const products = Array.isArray(payload?.data) ? payload.data : [];
            let linked = 0;
            const missed = [];
            for (const line of pending) {
                const productId = matchProductId(line.rawName, products);
                if (!productId) {
                    missed.push(line.rawName);
                    continue;
                }
                await invoiceApi.updateLine(scan.id, line.id, { productId });
                linked += 1;
            }
            await load();
            logInvoice('сопоставление', { linked, total: pending.length, products: products.length, missed });
            Alert.alert(
                'Сопоставление',
                linked
                    ? `Связано ${linked} из ${pending.length}`
                    : 'Подходящих товаров у этого поставщика не нашлось'
            );
        } catch (error) {
            logInvoice('ошибка действия', invoiceErrorDetails(error));
            Alert.alert('Накладная', invoiceErrorMessage(error));
        } finally {
            setBusy(false);
        }
    };

    const createProduct = () => run(async () => {
        const price = Number(String(productDraft.price).replace(',', '.'));
        if (!Number.isFinite(price) || price <= 0) {
            throw { message: 'Укажите цену продажи больше нуля' };
        }
        await invoiceApi.createProduct(scan.id, productDraft.lineId, {
            name: productDraft.name,
            price,
        });
        setProductDraft(null);
    });

    const postScan = (confirmLateEntry = false) => run(async () => {
        try {
            await invoiceApi.post(scan.id, confirmLateEntry);
            Alert.alert('Готово', 'Накладная проведена, остаток увеличен');
        } catch (error) {
            if (error?.errorCode === 'PERIOD_CLOSED' && !confirmLateEntry) {
                Alert.alert('Период закрыт', 'Провести накладную в закрытый месяц может только полный доступ к учёту.', [
                    { text: 'Отмена', style: 'cancel' },
                    { text: 'Провести', onPress: () => postScan(true) },
                ]);
                return;
            }
            throw error;
        }
    });

    const removePosted = (confirmLateEntry = false) => {
        Alert.alert(
            'Удалить накладную',
            'Со склада будут сняты все коробки, которые добавила эта накладная. Накладная исчезнет. История склада сохранится отдельной записью.',
            [
                { text: 'Отмена', style: 'cancel' },
                {
                    text: 'Удалить',
                    style: 'destructive',
                    onPress: () => run(async () => {
                        try {
                            logInvoice('кнопка «Удалить накладную»');
                            await invoiceApi.remove(scan.id, confirmLateEntry);
                            navigation.goBack();
                        } catch (error) {
                            if (error?.errorCode === 'PERIOD_CLOSED' && !confirmLateEntry) {
                                Alert.alert('Период закрыт', 'Удаление в закрытый месяц может выполнить только полный доступ к учёту.', [
                                    { text: 'Отмена', style: 'cancel' },
                                    { text: 'Удалить', onPress: () => removePosted(true) },
                                ]);
                                return;
                            }
                            throw error;
                        }
                    }),
                },
            ]
        );
    };

    const correctScan = (payload, confirmLateEntry = false) => run(async () => {
        try {
            await invoiceApi.correct(scan.id, { ...payload, confirmLateEntry });
            Alert.alert('Готово', 'Корректировка проведена отдельным сторно. История движений не переписана.');
        } catch (error) {
            if (error?.errorCode === 'PERIOD_CLOSED' && !confirmLateEntry) {
                Alert.alert('Период закрыт', 'Сторно в закрытый месяц может выполнить только полный доступ к учёту.', [
                    { text: 'Отмена', style: 'cancel' },
                    { text: 'Сторнировать', onPress: () => correctScan(payload, true) },
                ]);
                return;
            }
            throw error;
        }
    });

    if (!canIntake) {
        return (
            <View style={styles.center}>
                <Text style={styles.muted}>Нет доступа к приёмке по накладной</Text>
            </View>
        );
    }

    if (loading || !scan) {
        return (
            <View style={styles.center}>
                <ActivityIndicator color={colors.primary} />
            </View>
        );
    }

    const waiting = showRecognition;
    const status = scan.cancelledAt
        ? 'Отменена'
        : (scan.supplyDocumentId ? 'Проведена' : (INVOICE_STATUS_LABELS[scan.ocrStatus] || scan.ocrStatus));

    return (
        <View style={styles.screen}>
            <InvoiceHeader title="Накладная" />
            <ScrollView
                contentContainerStyle={[styles.content, { paddingBottom: tabBarClearance + 16 }]}
                scrollIndicatorInsets={{ bottom: tabBarClearance }}
                keyboardShouldPersistTaps="handled"
            >
                <Text style={styles.status}>{status}</Text>
                {!!scan.cancelledAt && <Text style={styles.muted}>Этот черновик отменён и больше не участвует в приёмке.</Text>}
                {waiting && (
                    <InvoiceRecognitionProgress
                        key={scan.id}
                        scan={scan}
                        phase={recognitionPhase}
                        onFinished={() => setProgressFinished(true)}
                    />
                )}
                {!waiting && (supplierPending || preparingSuggestions) && (
                    <Text style={styles.muted}>Подбираем товары из каталога поставщика…</Text>
                )}
                {!!scan.ocrError && <Text style={styles.error}>{scan.ocrError}</Text>}
                {scan.hasFile && (
                    <InvoiceFilePreview
                        scanId={scan.id}
                        mimeType={scan.mimeType}
                        fileName={scan.originalFileName}
                        colors={colors}
                    />
                )}

                <Field label="Номер" value={header.invoiceNumber} editable={!locked} onChangeText={(invoiceNumber) => editHeader({ invoiceNumber })} styles={styles} colors={colors} />
                <Field label="Дата" value={header.documentDate} editable={!locked} placeholder="2026-12-09" onChangeText={(documentDate) => editHeader({ documentDate })} styles={styles} colors={colors} />
                <Field label="Примечание" value={header.note} editable={!locked} onChangeText={(note) => editHeader({ note })} styles={styles} colors={colors} />
                <Choice label="Поставщик" value={scan.supplier?.companyName || 'Выбрать'} disabled={locked} onPress={openSuppliers} styles={styles} />
                {!scan.supplier && supplierHint(scan.note).name ? (
                    <Text style={styles.muted}>На накладной: {supplierHint(scan.note).name}</Text>
                ) : null}
                <Choice label="Склад" value={scan.warehouse?.name || 'Выбрать'} disabled={locked} onPress={openWarehouses} styles={styles} />
                {!locked && <Button title="Сохранить шапку" onPress={saveHeader} disabled={busy} styles={styles} />}
                {!locked && <Button title="Сопоставить товары" onPress={matchProducts} disabled={busy} styles={styles} secondary />}
                {!locked && <Button title="Добавить строку" secondary onPress={() => run(async () => { await invoiceApi.addLine(scan.id, { rawName: '', rawUnit: 'кор' }); })} disabled={busy} styles={styles} />}

                {(scan.lines || []).map((line) => (
                    <LineCard
                        key={line.id}
                        line={line}
                        locked={locked}
                        styles={styles}
                        colors={colors}
                        onSave={saveLine}
                        onConfirm={confirmLine}
                        onCreate={() => {
                            if (!scan.supplierId) {
                                Alert.alert('Поставщик', 'Сначала выберите поставщика');
                                return;
                            }
                            setProductDraft({ lineId: line.id, name: line.rawName || '', price: '' });
                        }}
                    />
                ))}

                {!locked && (
                    <Button title="Провести накладную" onPress={postScan} disabled={busy} styles={styles} />
                )}
                <InvoiceCorrection
                    scan={scan}
                    colors={colors}
                    disabled={busy}
                    onSubmit={(payload) => correctScan(payload)}
                />
                {!!scan.supplyDocumentId && scan.canDelete !== false && (
                    <Button
                        title="Удалить накладную"
                        secondary
                        disabled={busy}
                        styles={styles}
                        onPress={() => removePosted(false)}
                    />
                )}
                {!locked && (
                    <Button
                        title="Отменить черновик"
                        secondary
                        disabled={busy}
                        styles={styles}
                        onPress={async () => {
                            setBusy(true);
                            try {
                                await invoiceApi.cancel(scan.id, 'Отменено администратором в приложении');
                                navigation.goBack();
                            } catch (error) {
                                logInvoice('ошибка отмены', invoiceErrorDetails(error));
                                Alert.alert('Накладная', invoiceErrorMessage(error));
                            } finally {
                                setBusy(false);
                            }
                        }}
                    />
                )}
                {busy && <ActivityIndicator color={colors.primary} style={styles.loader} />}
            </ScrollView>

            <Modal visible={!!picker} transparent animationType="slide" onRequestClose={() => setPicker(null)}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modal}>
                        <Text style={styles.modalTitle}>{picker === 'supplier' ? 'Поставщик' : 'Склад'}</Text>
                        <ScrollView>
                            {options.map((option) => {
                                const selected = picker === 'supplier' && option.id === scan.supplierId;
                                return (
                                    <TouchableOpacity key={option.id} style={styles.option} onPress={() => chooseOption(option)}>
                                        <Text style={[styles.optionText, selected && styles.optionSelected]}>{option.name}</Text>
                                    </TouchableOpacity>
                                );
                            })}
                            {!options.length && <Text style={styles.muted}>Список пуст</Text>}
                        </ScrollView>
                        <Button title="Закрыть" secondary onPress={() => setPicker(null)} styles={styles} />
                    </View>
                </View>
            </Modal>

            <Modal visible={!!productDraft} transparent animationType="fade" onRequestClose={() => setProductDraft(null)}>
                <View style={styles.modalBackdrop}>
                    <View style={styles.modal}>
                        <Text style={styles.modalTitle}>Новый товар без остатка</Text>
                        <Field label="Название" value={productDraft?.name || ''} onChangeText={(name) => setProductDraft((prev) => ({ ...prev, name }))} styles={styles} colors={colors} />
                        <Field label="Цена продажи" value={productDraft?.price || ''} keyboardType="decimal-pad" onChangeText={(price) => setProductDraft((prev) => ({ ...prev, price }))} styles={styles} colors={colors} />
                        <Text style={styles.muted}>Закупочная цена в карточку не попадёт. Остаток появится только после проведения.</Text>
                        <Button title="Создать" onPress={createProduct} disabled={busy} styles={styles} />
                        <Button title="Закрыть" secondary onPress={() => setProductDraft(null)} styles={styles} />
                    </View>
                </View>
            </Modal>
        </View>
    );
};

function LineCard({ line, locked, styles, colors, onSave, onConfirm, onCreate }) {
    const [rawName, setRawName] = useState(line.rawName || '');
    const [rawUnit, setRawUnit] = useState(line.rawUnit || '');
    const [quantity, setQuantity] = useState(line.quantity == null ? '' : String(line.quantity));
    const [unitCost, setUnitCost] = useState(line.unitCost == null ? '' : String(line.unitCost));

    useEffect(() => {
        setRawName(line.rawName || '');
        setRawUnit(line.rawUnit || '');
        setQuantity(line.quantity == null ? '' : String(line.quantity));
        setUnitCost(line.unitCost == null ? '' : String(line.unitCost));
    }, [line.id, line.rawName, line.rawUnit, line.quantity, line.unitCost]);

    return (
        <View style={styles.card}>
            <Text style={styles.cardTitle}>{line.product?.name || rawName || 'Строка'}</Text>
            <Text style={styles.muted}>{line.quantityConfirmed ? 'Коробки подтверждены' : 'Коробки не подтверждены'}</Text>
            <Field label="Название" value={rawName} editable={!locked} onChangeText={setRawName} styles={styles} colors={colors} />
            <Field label="Единица" value={rawUnit} editable={!locked} onChangeText={setRawUnit} styles={styles} colors={colors} />
            <Field label="Коробки" value={quantity} editable={!locked} keyboardType="number-pad" onChangeText={setQuantity} styles={styles} colors={colors} />
            <Field label="Закупочная цена" value={unitCost} editable={!locked} keyboardType="decimal-pad" onChangeText={setUnitCost} styles={styles} colors={colors} />
            {!locked && (
                <Button
                    title="Сохранить строку"
                    secondary
                    styles={styles}
                    onPress={() => {
                        const quantityChanged = quantity !== (line.quantity == null ? '' : String(line.quantity));
                        const unitChanged = rawUnit !== (line.rawUnit || '');
                        if (quantityChanged && quantity !== '' && !/^\d+$/.test(quantity)) {
                            Alert.alert('Коробки', 'Укажите целое число коробок');
                            return;
                        }
                        const patch = {
                            rawName,
                            unitCost: unitCost === '' ? null : Number(String(unitCost).replace(',', '.')),
                        };
                        if (quantityChanged) patch.quantity = quantity === '' ? null : Number(quantity);
                        if (unitChanged) patch.rawUnit = rawUnit;
                        onSave(line, patch);
                    }}
                />
            )}
            {!locked && !line.quantityConfirmed && (
                <Button
                    title="Подтвердить коробки"
                    styles={styles}
                    onPress={() => {
                        if (!/^\d+$/.test(quantity)) {
                            Alert.alert('Коробки', 'Укажите целое число коробок');
                            return;
                        }
                        onConfirm({ ...line, quantity: Number(quantity) });
                    }}
                />
            )}
            {!line.productId && (line.suggestions || []).map((item) => (
                <TouchableOpacity
                    key={item.productId}
                    disabled={locked}
                    onPress={() => {
                        if (locked) return;
                        logInvoice('кнопка «Совпадение»', { lineId: line.id, productId: item.productId, name: item.name });
                        onSave(line, { productId: item.productId });
                    }}
                >
                    <Text style={[styles.link, locked && styles.muted]}>{item.name}</Text>
                </TouchableOpacity>
            ))}
            {!locked && !line.productId && <Button title="Создать товар" secondary styles={styles} onPress={onCreate} />}
        </View>
    );
}

function Field({ label, value, onChangeText, editable = true, placeholder, keyboardType, styles, colors }) {
    return (
        <View style={styles.field}>
            <Text style={styles.label}>{label}</Text>
            <TextInput
                value={value}
                editable={editable}
                placeholder={placeholder}
                keyboardType={keyboardType}
                onChangeText={onChangeText}
                placeholderTextColor={colors.textTertiary}
                style={[styles.input, !editable && styles.readonly]}
            />
        </View>
    );
}

function Choice({ label, value, onPress, disabled, styles }) {
    return (
        <TouchableOpacity
            style={styles.choice}
            disabled={Boolean(disabled)}
            onPress={() => {
                logInvoice(`кнопка «${label}»`, { value });
                onPress();
            }}
        >
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.choiceValue}>{value}</Text>
        </TouchableOpacity>
    );
}

function Button({ title, onPress, disabled, secondary, styles }) {
    return (
        <TouchableOpacity
            style={[styles.button, secondary && styles.buttonSecondary, disabled && styles.disabled]}
            disabled={Boolean(disabled)}
            onPress={() => {
                logInvoice(`кнопка «${title}»`);
                onPress();
            }}
        >
            <Text style={[styles.buttonText, secondary && styles.buttonTextSecondary]}>{title}</Text>
        </TouchableOpacity>
    );
}

const createStyles = (colors) => StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    content: { padding: 16 },
    status: { color: colors.primary, fontSize: 18, fontWeight: '700' },
    muted: { color: colors.textSecondary, marginTop: 6 },
    error: { color: colors.error, marginTop: 8 },
    file: { color: colors.textPrimary, marginVertical: 8 },
    field: { marginTop: 10 },
    label: { color: colors.textSecondary, marginBottom: 4 },
    input: {
        borderWidth: 1,
        borderColor: colors.inputBorder,
        borderRadius: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        color: colors.textPrimary,
        backgroundColor: colors.inputBackground,
    },
    readonly: { opacity: 0.7 },
    choice: {
        marginTop: 10,
        padding: 12,
        borderRadius: 10,
        backgroundColor: colors.surfaceSecondary,
    },
    choiceValue: { color: colors.textPrimary, fontWeight: '600' },
    button: {
        marginTop: 12,
        backgroundColor: colors.primary,
        borderRadius: 12,
        paddingVertical: 12,
        alignItems: 'center',
    },
    buttonSecondary: { backgroundColor: colors.surfaceSecondary },
    buttonText: { color: colors.textInverse, fontWeight: '600' },
    buttonTextSecondary: { color: colors.textPrimary },
    disabled: { opacity: 0.5 },
    card: {
        marginTop: 16,
        padding: 12,
        borderRadius: 12,
        backgroundColor: colors.surfaceSecondary,
    },
    cardTitle: { color: colors.textPrimary, fontWeight: '700', fontSize: 16 },
    link: { color: colors.primary, marginTop: 8 },
    loader: { marginTop: 16 },
    modalBackdrop: {
        flex: 1,
        backgroundColor: colors.modalOverlay,
        justifyContent: 'flex-end',
    },
    modal: {
        maxHeight: '80%',
        backgroundColor: colors.background,
        borderTopLeftRadius: 16,
        borderTopRightRadius: 16,
        padding: 16,
    },
    modalTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: '700', marginBottom: 8 },
    option: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    optionText: { color: colors.textPrimary, fontSize: 16 },
    optionSelected: { color: colors.primary, fontWeight: '700' },
});
