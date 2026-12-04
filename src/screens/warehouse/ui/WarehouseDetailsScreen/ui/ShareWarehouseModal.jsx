import React, { useCallback } from 'react';
import { View, Text } from 'react-native';
import { useDispatch } from 'react-redux';
import { sendWarehouse } from '@entities/chat/model/slice';
import { ShareToChatModal } from '@features/share/ShareToChatModal';

export const ShareWarehouseModal = ({ visible, onClose, warehouseId, warehouse }) => {
    const dispatch = useDispatch();

    const handleSend = useCallback(async (roomId) => {
        await dispatch(sendWarehouse({ roomId, warehouseId })).unwrap();
    }, [dispatch, warehouseId]);

    const renderPreview = useCallback((styles) => {
        if (!warehouse) return null;

        return (
            <View style={styles.warehousePreview}>
                <Text style={styles.warehouseName} numberOfLines={1}>
                    🏢 {warehouse.name || 'Склад'}
                </Text>
                {warehouse.address ? (
                    <Text style={styles.warehouseAddress} numberOfLines={1}>
                        📍 {warehouse.address}
                    </Text>
                ) : null}
                {warehouse.district ? (
                    <Text style={styles.warehouseDistrict} numberOfLines={1}>
                        {warehouse.district.name}
                    </Text>
                ) : null}
            </View>
        );
    }, [warehouse]);

    return (
        <ShareToChatModal
            visible={visible}
            onClose={onClose}
            title="Поделиться складом"
            renderPreview={renderPreview}
            onSend={handleSend}
            successToRoom="Склад отправлен в чат"
            successToUser="Склад отправлен пользователю"
            sendErrorFallback="Не удалось отправить склад"
            createErrorFallback="Не удалось создать чат или отправить склад"
        />
    );
};
