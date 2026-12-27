import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';

export function InvoiceCorrection({ scan, colors, disabled, onSubmit }) {
    const lines = (scan.postedLines || []).filter((line) => line.remaining > 0);
    const [reason, setReason] = useState('');
    const [quantities, setQuantities] = useState({});
    const [error, setError] = useState('');

    if (!scan.supplyDocumentId) return null;

    if (!scan.canCorrect) {
        const text = lines.length
            ? 'Корректировка доступна только с полным доступом к учёту.'
            : 'По этой накладной больше нечего сторнировать.';
        return <Text style={{ color: colors.textSecondary, marginTop: 16 }}>{text}</Text>;
    }

    const submit = () => {
        const trimmed = reason.trim();
        if (trimmed.length < 3) {
            setError('Укажите причину корректировки');
            return;
        }
        const payloadLines = [];
        for (const line of lines) {
            const raw = quantities[line.id];
            if (raw == null || raw === '') continue;
            if (!/^\d+$/.test(raw) || Number(raw) < 1) {
                setError(`У ${line.name} укажите целое число коробок`);
                return;
            }
            if (Number(raw) > line.remaining) {
                setError(`У ${line.name} можно сторнировать не больше ${line.remaining}`);
                return;
            }
            payloadLines.push({ lineId: line.id, quantity: Number(raw) });
        }
        if (!payloadLines.length) {
            setError('Укажите, сколько коробок сторнировать');
            return;
        }
        setError('');
        console.log('[Накладная] кнопка «Сторнировать»', { lines: payloadLines.length, reason: trimmed });
        onSubmit({ reason: trimmed, lines: payloadLines });
    };

    return (
        <View style={{ marginTop: 20, padding: 12, borderRadius: 12, backgroundColor: colors.surfaceSecondary }}>
            <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 16 }}>Корректировка</Text>
            <Text style={{ color: colors.textSecondary, marginTop: 6 }}>
                Сторно создаёт новую запись в истории склада. Проведённые движения не переписываются.
            </Text>
            {lines.map((line) => (
                <View key={line.id} style={{ marginTop: 12 }}>
                    <Text style={{ color: colors.textPrimary }}>{line.name}</Text>
                    <Text style={{ color: colors.textSecondary }}>Можно сторнировать: {line.remaining}</Text>
                    <TextInput
                        value={quantities[line.id] || ''}
                        keyboardType="number-pad"
                        placeholder="0"
                        placeholderTextColor={colors.textTertiary}
                        onChangeText={(value) => setQuantities((prev) => ({ ...prev, [line.id]: value }))}
                        style={{
                            marginTop: 4,
                            borderWidth: 1,
                            borderColor: colors.inputBorder,
                            borderRadius: 10,
                            paddingHorizontal: 12,
                            paddingVertical: 10,
                            color: colors.textPrimary,
                            backgroundColor: colors.inputBackground,
                        }}
                    />
                </View>
            ))}
            <TextInput
                value={reason}
                placeholder="Причина корректировки"
                placeholderTextColor={colors.textTertiary}
                onChangeText={setReason}
                style={{
                    marginTop: 12,
                    borderWidth: 1,
                    borderColor: colors.inputBorder,
                    borderRadius: 10,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    color: colors.textPrimary,
                    backgroundColor: colors.inputBackground,
                }}
            />
            {!!error && <Text style={{ color: colors.error, marginTop: 8 }}>{error}</Text>}
            <TouchableOpacity
                onPress={submit}
                disabled={Boolean(disabled)}
                style={{
                    marginTop: 12,
                    backgroundColor: colors.primary,
                    borderRadius: 12,
                    paddingVertical: 12,
                    alignItems: 'center',
                    opacity: disabled ? 0.5 : 1,
                }}
            >
                <Text style={{ color: colors.textInverse, fontWeight: '600' }}>Сторнировать</Text>
            </TouchableOpacity>
        </View>
    );
}
