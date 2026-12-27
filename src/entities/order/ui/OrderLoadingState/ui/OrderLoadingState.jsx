import React from 'react';
import { View, Text, ActivityIndicator, StatusBar } from 'react-native';
import { useOrderDetailsStyles } from '@entities/order/ui/OrderDetailsStyles';
import { useTheme } from '@shared/theme/ThemeProvider';
import { ErrorState } from '@shared/ui/states/ErrorState';

export const OrderLoadingSkeleton = () => {
    const { colors } = useTheme();
    const styles = useOrderDetailsStyles();

    return (
        <View style={styles.container}>
            <StatusBar barStyle={colors.statusBarStyle} />
            <View style={styles.scrollContainer}>
                <View style={styles.headerContainer}>
                    <View style={styles.headerGradient}>
                        <View style={styles.headerContent}>
                            <View style={styles.headerTop}>
                                <View style={styles.orderNumberContainer}>
                                    <View style={{ height: 16, width: 120, backgroundColor: 'rgba(255,255,255,0.3)', borderRadius: 8, marginBottom: 8 }} />
                                    <View style={{ height: 12, width: 80, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 6 }} />
                                </View>
                                <View style={{ height: 24, width: 100, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 12 }} />
                            </View>
                            <View style={{ height: 6, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 3, marginTop: 12 }} />
                        </View>
                    </View>
                </View>

                {[1, 2].map((i) => (
                    <View key={i} style={styles.modernCard}>
                        <View style={{ height: 18, width: 160, backgroundColor: colors.surfaceSecondary || colors.surface, borderRadius: 8, marginBottom: 16 }} />
                        <View style={{ height: 14, width: '80%', backgroundColor: colors.surfaceSecondary || colors.surface, borderRadius: 6, marginBottom: 10 }} />
                        <View style={{ height: 14, width: '60%', backgroundColor: colors.surfaceSecondary || colors.surface, borderRadius: 6, marginBottom: 10 }} />
                        <View style={{ height: 14, width: '70%', backgroundColor: colors.surfaceSecondary || colors.surface, borderRadius: 6 }} />
                    </View>
                ))}
            </View>
        </View>
    );
};

export const OrderErrorState = ({ error, onRetry }) => {
    return (
        <ErrorState
            title="Не удалось загрузить заказ"
            error={error}
            onRetry={onRetry}
        />
    );
};

export const OrderLoadingState = () => {
    const { colors } = useTheme();
    const styles = useOrderDetailsStyles();

    return (
        <View style={styles.loadingContainer}>
            <StatusBar barStyle={colors.statusBarStyle} />
            <View style={styles.loadingContent}>
                <ActivityIndicator size="large" color="#FFFFFF" />
                <Text style={styles.loadingText}>Загрузка заказа...</Text>
            </View>
        </View>
    );
};
