import React, { useCallback } from 'react';
import { View, Text } from 'react-native';
import { useDispatch } from 'react-redux';
import { sendStop } from '@entities/chat/model/slice';
import { ShareToChatModal } from '@features/share/ShareToChatModal';

export const ShareStopModal = ({ visible, onClose, stopId, stop }) => {
    const dispatch = useDispatch();

    const handleSend = useCallback(async (roomId) => {
        await dispatch(sendStop({ roomId, stopId })).unwrap();
    }, [dispatch, stopId]);

    const renderPreview = useCallback((styles) => {
        if (!stop) return null;

        return (
            <View style={styles.warehousePreview}>
                <Text style={styles.warehouseName} numberOfLines={1}>
                    📍 {stop.address || 'Адрес не указан'}
                </Text>
                {stop.district ? (
                    <Text style={styles.warehouseDistrict} numberOfLines={1}>
                        {stop.district.name}
                    </Text>
                ) : null}
            </View>
        );
    }, [stop]);

    return (
        <ShareToChatModal
            visible={visible}
            onClose={onClose}
            title="Поделиться остановкой"
            renderPreview={renderPreview}
            onSend={handleSend}
            hideSuppliers
            successToRoom="Остановка отправлена в чат"
            successToUser="Остановка отправлена пользователю"
            sendErrorFallback="Не удалось отправить остановку"
            createErrorFallback="Не удалось создать чат или отправить остановку"
        />
    );
};
