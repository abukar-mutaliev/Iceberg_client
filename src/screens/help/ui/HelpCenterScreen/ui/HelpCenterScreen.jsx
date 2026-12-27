import React, { useMemo } from 'react';
import {
    StyleSheet,
    ScrollView,
    View,
    BackHandler,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { normalize } from '@shared/lib/normalize';
import { useTheme } from '@shared/theme/ThemeProvider';
import { HeaderWithBackButton } from '@shared/ui/HeaderWithBackButton';
import { FAQSection } from '@features/help/ui/FAQSection';
import { ContactSection } from '@features/help/ui/ContactSection';
import { AppWishesEntry } from '@features/help/ui/AppWishesEntry';
import { AssistantSection } from '@features/ai-assistant';

/**
 * Главный экран Центра помощи
 */
export const HelpCenterScreen = () => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const { colors } = useTheme();
    const styles = useMemo(() => createStyles(colors), [colors]);

    const handleBackPress = React.useCallback(() => {
        if (navigation.canGoBack()) {
            navigation.goBack();
        } else {
            navigation.navigate('ProfileMain');
        }
    }, [navigation]);

    useFocusEffect(
        React.useCallback(() => {
            const onBackPress = () => {
                handleBackPress();
                return true;
            };

            const backHandler = BackHandler.addEventListener('hardwareBackPress', onBackPress);

            return () => {
                if (backHandler && typeof backHandler.remove === 'function') {
                    backHandler.remove();
                }
            };
        }, [handleBackPress])
    );

    return (
        <SafeAreaView style={styles.container} edges={['left', 'right']}>
            <HeaderWithBackButton
                title="Центр помощи"
                onBackPress={handleBackPress}
            />
            <ScrollView
                style={styles.scrollView}
                contentContainerStyle={[
                    styles.scrollContent,
                    { paddingBottom: 80 + insets.bottom + normalize(24) },
                ]}
                showsVerticalScrollIndicator={false}
            >
                <AssistantSection />
                <View style={styles.divider} />
                <FAQSection />
                <View style={styles.divider} />
                <ContactSection />
                <View style={styles.divider} />
                <AppWishesEntry />
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (colors) => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.background,
    },
    scrollView: {
        flex: 1,
    },
    scrollContent: {
        paddingBottom: 0,
    },
    divider: {
        height: normalize(1),
        backgroundColor: colors.divider,
        marginVertical: normalize(8),
    },
});
