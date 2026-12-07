import React, { useEffect, useMemo, useState } from 'react';
import {
    StyleSheet,
    ScrollView,
    BackHandler,
    Platform,
    Keyboard,
    KeyboardAvoidingView,
    TouchableOpacity,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { normalize } from '@shared/lib/normalize';
import { useTheme } from '@shared/theme/ThemeProvider';
import { HeaderWithBackButton } from '@shared/ui/HeaderWithBackButton';
import { AppFeedbackSection } from '@features/help/ui/AppFeedbackSection';
import { ShareAppSurveyModal } from '@features/help/ui/ShareAppSurveyModal';

export const AppWishesScreen = () => {
    const navigation = useNavigation();
    const insets = useSafeAreaInsets();
    const { colors } = useTheme();
    const styles = useMemo(() => createStyles(colors), [colors]);
    const [keyboardHeight, setKeyboardHeight] = useState(0);
    const [shareOpen, setShareOpen] = useState(false);
    const scrollRef = React.useRef(null);

    useEffect(() => {
        const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
        const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
        const onShow = (e) => {
            setKeyboardHeight(e.endCoordinates?.height ?? 0);
        };
        const onHide = () => setKeyboardHeight(0);
        const subShow = Keyboard.addListener(showEvt, onShow);
        const subHide = Keyboard.addListener(hideEvt, onHide);
        return () => {
            subShow.remove();
            subHide.remove();
        };
    }, []);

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

    const tabBarHeight = 80 + insets.bottom;
    const scrollPaddingBottom = keyboardHeight > 0
        ? normalize(16) + (Platform.OS === 'android' ? keyboardHeight : 0)
        : tabBarHeight + normalize(16);

    return (
        <SafeAreaView style={styles.container} edges={['left', 'right']}>
            <HeaderWithBackButton
                title="Ваши пожелания"
                onBackPress={handleBackPress}
                rightContent={(
                    <TouchableOpacity
                        onPress={() => setShareOpen(true)}
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        accessibilityRole="button"
                        accessibilityLabel="Отправить опрос в чат"
                    >
                        <Icon name="share" size={22} color={colors.textPrimary} />
                    </TouchableOpacity>
                )}
            />
            <KeyboardAvoidingView
                style={styles.keyboardAvoid}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                enabled={Platform.OS === 'ios'}
            >
                <ScrollView
                    ref={scrollRef}
                    style={styles.scrollView}
                    contentContainerStyle={[
                        styles.scrollContent,
                        { paddingBottom: scrollPaddingBottom },
                    ]}
                    showsVerticalScrollIndicator={false}
                    scrollIndicatorInsets={{ bottom: keyboardHeight > 0 ? 0 : tabBarHeight }}
                    keyboardShouldPersistTaps="handled"
                    keyboardDismissMode="on-drag"
                >
                    <AppFeedbackSection
                        showTitle={false}
                        onSubmitted={() => {
                            requestAnimationFrame(() => {
                                scrollRef.current?.scrollTo({ y: 0, animated: true });
                            });
                        }}
                    />
                </ScrollView>
            </KeyboardAvoidingView>
            <ShareAppSurveyModal visible={shareOpen} onClose={() => setShareOpen(false)} />
        </SafeAreaView>
    );
};

const createStyles = (colors) => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.background,
    },
    keyboardAvoid: {
        flex: 1,
    },
    scrollView: {
        flex: 1,
    },
    scrollContent: {
        flexGrow: 1,
    },
});
