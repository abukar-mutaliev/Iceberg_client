import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { Color, FontFamily } from '@shared/styles/GlobalStyles';
import { ErrorState } from '@shared/ui/states/ErrorState';
import { useTheme } from '@shared/theme/ThemeProvider';

export const ErrorScreen = ({
    error,
    onCancel,
    onRetry
}) => {
    const { colors } = useTheme();

    return (
        <View style={[styles.container, { backgroundColor: colors.background }]}>
            <View style={[styles.header, { backgroundColor: colors.background, borderBottomColor: colors.border }]}>
                <TouchableOpacity onPress={onCancel} style={styles.closeButton}>
                    <Icon name="close" size={24} color={colors.textPrimary} />
                </TouchableOpacity>
                <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>Ошибка</Text>
                <View style={{ width: 40 }} />
            </View>
            <ErrorState
                title="Не удалось выполнить оплату"
                error={error}
                onRetry={onRetry}
                showStatusBar={false}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Color.background || '#FFFFFF'
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: Color.border || '#E0E0E0',
        backgroundColor: Color.background || '#FFFFFF'
    },
    headerTitle: {
        fontSize: 18,
        fontFamily: FontFamily.interSemiBold,
        color: Color.textPrimary,
        flex: 1,
        textAlign: 'center'
    },
    closeButton: {
        width: 40,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center'
    }
});
