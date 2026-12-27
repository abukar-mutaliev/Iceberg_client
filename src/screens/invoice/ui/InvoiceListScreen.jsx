import React, { useCallback, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    FlatList,
    Platform,
    RefreshControl,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { useTheme } from '@shared/theme/ThemeProvider';
import { useAuth } from '@entities/auth/hooks/useAuth';
import { PERMISSIONS } from '@shared/config/permissions';
import { invoiceApi, invoiceErrorDetails, invoiceErrorMessage, logInvoice, INVOICE_STATUS_LABELS } from '@entities/invoice/api/invoiceApi';
import { InvoiceHeader } from './InvoiceHeader';
import { InvoiceRecognitionProgress } from './InvoiceRecognitionProgress';
import { isRecognitionRunning } from '../lib/invoiceRecognitionProgress';
import { ErrorState } from '@shared/ui/states/ErrorState';

const MAX_BYTES = 15 * 1024 * 1024;

function fileUri(uri) {
    if (!uri) return uri;
    if (uri.startsWith('content://') || uri.startsWith('file://') || uri.startsWith('ph://')) return uri;
    return Platform.OS === 'android' ? `file://${uri}` : uri;
}

function statusText(item) {
    if (item.cancelledAt) return 'Отменена';
    if (item.supplyDocumentId) return 'Проведена';
    return INVOICE_STATUS_LABELS[item.ocrStatus] || item.ocrStatus;
}

export const InvoiceListScreen = () => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const tabBarClearance = 80 + insets.bottom;
    const { colors } = useTheme();
    const { hasPermission } = useAuth();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [uploadAttempt, setUploadAttempt] = useState(null);
    const [loadError, setLoadError] = useState(null);
    const canIntake = hasPermission(PERMISSIONS.INVOICE_INTAKE);

    const load = useCallback(async (config) => {
        const data = await invoiceApi.list(1, { timeout: 12000, ...config });
        const next = (data?.items || []).filter((item) => !item.cancelledAt);
        setItems(next);
        setLoadError(null);
        return next;
    }, []);

    useFocusEffect(useCallback(() => {
        if (!canIntake) return undefined;
        let active = true;
        let timer = null;
        const controller = new AbortController();

        const attempt = async (tryIndex) => {
            if (!active) return;
            try {
                await load({ signal: controller.signal });
            } catch (error) {
                if (!active || error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError') return;
                logInvoice('список не загрузился', { ...invoiceErrorDetails(error), try: tryIndex + 1 });
                if (active) setLoadError(invoiceErrorMessage(error));
                const wait = Math.min(8000, 1500 * (tryIndex + 1));
                timer = setTimeout(() => attempt(tryIndex + 1), wait);
            } finally {
                if (active) setLoading(false);
            }
        };

        setLoading(true);
        attempt(0);
        return () => {
            active = false;
            controller.abort();
            if (timer) clearTimeout(timer);
        };
    }, [canIntake, load]));

    const refresh = async () => {
        setRefreshing(true);
        try {
            await load();
        } catch (error) {
            logInvoice('список не загрузился', invoiceErrorDetails(error));
            setLoadError(invoiceErrorMessage(error));
        } finally {
            setRefreshing(false);
        }
    };

    const upload = async (file) => {
        if (file.size && file.size > MAX_BYTES) {
            Alert.alert('Файл слишком большой', 'Накладная должна быть не больше 15 МБ');
            return;
        }
        setUploading(true);
        setUploadAttempt({ try: 1, of: 5 });
        try {
            const scan = await invoiceApi.upload(file, {
                onAttempt: (tryNumber, of) => setUploadAttempt({ try: tryNumber, of }),
            });
            navigation.navigate('InvoiceIntakeDetail', { scanId: scan.id });
        } catch (error) {
            Alert.alert('Не удалось загрузить', invoiceErrorMessage(error));
        } finally {
            setUploading(false);
            setUploadAttempt(null);
        }
    };

    const pickPhoto = async (camera) => {
        logInvoice(camera ? 'кнопка «Камера»' : 'кнопка «Фото»');
        const permission = camera
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync();
        logInvoice('разрешение', { camera, granted: permission.granted });
        if (!permission.granted && Platform.OS !== 'android') {
            logInvoice('доступ к фото отклонён');
            Alert.alert('Нет доступа', camera ? 'Разрешите камеру' : 'Разрешите доступ к фото');
            return;
        }
        const result = camera
            ? await ImagePicker.launchCameraAsync({ mediaTypes: 'images', quality: 0.8 })
            : await ImagePicker.launchImageLibraryAsync({ mediaTypes: 'images', quality: 0.8 });
        if (result.canceled || !result.assets?.[0]) {
            logInvoice('выбор фото отменён');
            return;
        }
        const asset = result.assets[0];
        await upload({
            uri: fileUri(asset.uri),
            name: asset.fileName || `invoice-${Date.now()}.jpg`,
            type: asset.mimeType || 'image/jpeg',
            size: asset.fileSize,
        });
    };

    const pickPdf = async () => {
        logInvoice('кнопка «PDF»');
        const result = await DocumentPicker.getDocumentAsync({
            type: 'application/pdf',
            copyToCacheDirectory: true,
            multiple: false,
        });
        if (result.canceled || !result.assets?.[0]) {
            logInvoice('выбор PDF отменён');
            return;
        }
        const asset = result.assets[0];
        await upload({
            uri: fileUri(asset.uri),
            name: asset.name || 'invoice.pdf',
            type: asset.mimeType || 'application/pdf',
            size: asset.size,
        });
    };

    if (!canIntake) {
        return (
            <View style={styles.center}>
                <Text style={styles.muted}>Нет доступа к приёмке по накладной</Text>
            </View>
        );
    }

    return (
        <View style={styles.screen}>
            <InvoiceHeader title="Приёмка по накладной" />
            <View style={styles.actions}>
                <Action title="Фото" onPress={() => pickPhoto(false)} disabled={uploading} styles={styles} />
                <Action title="Камера" onPress={() => pickPhoto(true)} disabled={uploading} styles={styles} />
                <Action title="PDF" onPress={pickPdf} disabled={uploading} styles={styles} />
            </View>
            {uploading && (
                <View style={styles.uploadStatus}>
                    <ActivityIndicator color={colors.primary} />
                    <Text style={styles.muted}>
                        {uploadAttempt
                            ? `Отправка файла, попытка ${uploadAttempt.try} из ${uploadAttempt.of}`
                            : 'Отправка файла'}
                    </Text>
                </View>
            )}
            {loading && items.length === 0 ? (
                <ActivityIndicator color={colors.primary} style={styles.loader} />
            ) : (
                <FlatList
                    data={items}
                    keyExtractor={(item) => String(item.id)}
                    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
                    contentContainerStyle={items.length ? [styles.list, { paddingBottom: tabBarClearance + 16 }] : styles.center}
                    scrollIndicatorInsets={{ bottom: tabBarClearance }}
                    ListEmptyComponent={loadError ? (
                        <ErrorState
                            fill={false}
                            showStatusBar={false}
                            title="Не удалось загрузить накладные"
                            error={loadError}
                            onRetry={refresh}
                        />
                    ) : (
                        <Text style={styles.muted}>Накладных пока нет</Text>
                    )}
                    renderItem={({ item }) => (
                        <TouchableOpacity
                            style={styles.card}
                            onPress={() => {
                                logInvoice('открыта карточка', { id: item.id, status: item.ocrStatus, file: item.originalFileName });
                                navigation.navigate('InvoiceIntakeDetail', { scanId: item.id });
                            }}
                        >
                            <Text style={styles.title}>
                                {item.invoiceNumber || item.originalFileName || `Накладная ${item.id}`}
                            </Text>
                            <Text style={styles.muted}>
                                {item.supplier?.companyName || 'Поставщик не указан'}
                            </Text>
                            {isRecognitionRunning(item) ? (
                                <InvoiceRecognitionProgress scan={item} compact />
                            ) : (
                                <Text style={styles.status}>{statusText(item)}</Text>
                            )}
                        </TouchableOpacity>
                    )}
                />
            )}
        </View>
    );
};

function Action({ title, onPress, disabled, styles }) {
    return (
        <TouchableOpacity style={[styles.action, disabled && styles.disabled]} onPress={onPress} disabled={disabled}>
            <Text style={styles.actionText}>{title}</Text>
        </TouchableOpacity>
    );
}

const createStyles = (colors) => StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    actions: { flexDirection: 'row', gap: 8, padding: 16 },
    action: {
        flex: 1,
        backgroundColor: colors.primary,
        borderRadius: 12,
        paddingVertical: 12,
        alignItems: 'center',
    },
    actionText: { color: colors.textInverse, fontWeight: '600' },
    disabled: { opacity: 0.5 },
    loader: { marginVertical: 12 },
    uploadStatus: { alignItems: 'center', paddingVertical: 12, gap: 8 },
    list: { paddingHorizontal: 16, paddingBottom: 24 },
    card: {
        backgroundColor: colors.surfaceSecondary,
        borderRadius: 12,
        padding: 14,
        marginBottom: 10,
    },
    title: { color: colors.textPrimary, fontSize: 16, fontWeight: '600' },
    muted: { color: colors.textSecondary, marginTop: 4 },
    status: { color: colors.primary, marginTop: 8, fontWeight: '600' },
});
