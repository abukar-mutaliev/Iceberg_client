import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Text, TouchableOpacity, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { store } from '@app/store/store';
import { getApiUrl } from '@shared/api/api';

function extensionFor(mimeType, fileName) {
    if (mimeType === 'application/pdf') return 'pdf';
    if (mimeType === 'image/png') return 'png';
    if (mimeType === 'image/webp') return 'webp';
    const fromName = String(fileName || '').split('.').pop();
    if (fromName && fromName.length <= 5) return fromName.toLowerCase();
    return 'jpg';
}

async function downloadInvoiceFile(scanId, mimeType, fileName) {
    const token = store.getState()?.auth?.tokens?.accessToken;
    if (!token) throw new Error('Нужна авторизация');
    const destination = `${FileSystem.cacheDirectory}invoice-${scanId}.${extensionFor(mimeType, fileName)}`;
    const result = await FileSystem.downloadAsync(
        getApiUrl(`/api/accounting/invoice-scans/${scanId}/file`),
        destination,
        { headers: { Authorization: `Bearer ${token}` } }
    );
    if (result.status !== 200) throw new Error('Не удалось открыть файл накладной');
    return result.uri;
}

export function InvoiceFilePreview({ scanId, mimeType, fileName, colors }) {
    const isImage = String(mimeType || '').startsWith('image/');
    const [uri, setUri] = useState(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(isImage);

    useEffect(() => {
        if (!isImage) return undefined;
        let active = true;
        setLoading(true);
        downloadInvoiceFile(scanId, mimeType, fileName)
            .then((localUri) => {
                if (active) setUri(localUri);
            })
            .catch((err) => {
                if (active) setError(err.message || 'Не удалось открыть файл накладной');
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [scanId, mimeType, fileName, isImage]);

    const openFile = async () => {
        console.log('[Накладная] кнопка «Открыть файл»', { scanId, mimeType, fileName });
        setError('');
        try {
            const localUri = uri || await downloadInvoiceFile(scanId, mimeType, fileName);
            setUri(localUri);
            const available = await Sharing.isAvailableAsync();
            if (!available) throw new Error('На устройстве нельзя открыть файл');
            await Sharing.shareAsync(localUri, {
                mimeType: mimeType || 'application/octet-stream',
                dialogTitle: fileName || 'Накладная',
            });
        } catch (err) {
            setError(err.message || 'Не удалось открыть файл накладной');
        }
    };

    return (
        <View style={{ marginTop: 12 }}>
            <Text style={{ color: colors.textSecondary }}>{fileName || 'Файл накладной'}</Text>
            {loading && <ActivityIndicator color={colors.primary} style={{ marginTop: 8 }} />}
            {!!uri && isImage && (
                <Image
                    source={{ uri }}
                    resizeMode="contain"
                    style={{ width: '100%', height: 240, marginTop: 8, backgroundColor: colors.surfaceSecondary, borderRadius: 12 }}
                />
            )}
            <TouchableOpacity onPress={openFile} style={{ marginTop: 8 }}>
                <Text style={{ color: colors.primary, fontWeight: '600' }}>
                    {isImage ? 'Открыть фото' : 'Открыть файл'}
                </Text>
            </TouchableOpacity>
            {!!error && <Text style={{ color: colors.error, marginTop: 6 }}>{error}</Text>}
        </View>
    );
}
