import React, { useEffect, useState, useRef } from 'react';
import { useNavigation } from '@react-navigation/native';
import { Animated, View, Dimensions, Image } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useDispatch, useStore } from 'react-redux';
import Text from '@shared/ui/Text/Text';
import { SafeFonts } from '@shared/lib/fontUtils';
import PushNotificationService from '@entities/notification/lib/push/PushNotificationService';
import { useTheme } from '@shared/theme/ThemeProvider';
import { hasHomeCache, startHomePreload } from '@features/homePreload';

const HAS_SEEN_WELCOME_KEY = '@iceberg/hasSeenWelcome';
// Столько длится приветственная анимация первого запуска. Для остальных это
// только верхняя граница: дольше данные главной на сплэше не ждём.
const SPLASH_MAX_DURATION = 3000;

export const SplashScreen = () => {
    const navigation = useNavigation();
    const dispatch = useDispatch();
    const store = useStore();
    const { colors, isDark } = useTheme();

    const [logoScale] = useState(new Animated.Value(1));
    const [logoPosition] = useState(new Animated.Value(70));
    const [textOpacity] = useState(new Animated.Value(0));
    const [textPosition] = useState(new Animated.Value(50));

    const { height, width } = Dimensions.get('window');

    const hasSeenWelcomeRef = useRef(null);

    const RenderLogo = () => {
        try {
            return (
                <Image
                    source={require('@assets/logo/logo.png')}
                    style={{
                        width: 250,
                        height: 213,
                        resizeMode: 'contain',
                    }}
                />
            );
        } catch (error) {
            return (
                <View style={{ 
                    width: 250, 
                    height: 213, 
                    backgroundColor: isDark ? colors.primary : '#3339B0',
                    borderRadius: 20,
                    justifyContent: 'center',
                    alignItems: 'center',
                    shadowColor: isDark ? '#000' : '#3339B0',
                    shadowOffset: { width: 0, height: 8 },
                    shadowOpacity: isDark ? 0.5 : 0.3,
                    shadowRadius: 16,
                    elevation: 8,
                }}>
                    <Text style={{ fontSize: 48, color: '#fff' }}>🍦</Text>
                </View>
            );
        }
    };

    useEffect(() => {
        Animated.sequence([
            Animated.delay(1000),

            Animated.timing(logoPosition, {
                toValue: -height * 0.90,
                duration: 1500,
                useNativeDriver: true,
            }),
        ]).start();

        Animated.timing(logoScale, {
            toValue: 0.3,
            duration: 1500,
            delay: 1000,
            useNativeDriver: true,
        }).start();

        Animated.sequence([
            Animated.delay(1500),
            Animated.parallel([
                Animated.timing(textOpacity, {
                    toValue: 1,
                    duration: 800,
                    useNativeDriver: true,
                }),
                Animated.timing(textPosition, {
                    toValue: -height * 0.2,
                    duration: 800,
                    useNativeDriver: true,
                }),
            ]),

            Animated.delay(2000),

            Animated.timing(textOpacity, {
                toValue: 0,
                duration: 800,
                useNativeDriver: true,
            }),
        ]).start();

        let checkInterval = null;
        let safetyTimeout = null;
        let timer = null;
        let hasNavigated = false;
        let hasLeft = false;
        let isActive = true;

        const performNavigation = () => {
            if (hasNavigated) return;
            hasNavigated = true;
            const destination = hasSeenWelcomeRef.current ? 'Main' : 'Welcome';
            navigation.replace(destination);
        };

        const leaveSplash = () => {
            if (hasLeft || !isActive) return;
            hasLeft = true;
            clearTimeout(timer);

            const hasPending = PushNotificationService.hasPendingNotificationNavigation;
            
            if (hasPending) {
                checkInterval = setInterval(() => {
                    const stillPending = PushNotificationService.hasPendingNotificationNavigation;
                    
                    if (!stillPending) {
                        if (checkInterval) clearInterval(checkInterval);
                        if (safetyTimeout) clearTimeout(safetyTimeout);
                    }
                }, 500);
                
                safetyTimeout = setTimeout(() => {
                    if (checkInterval) clearInterval(checkInterval);
                    performNavigation();
                }, 10000);
            } else {
                performNavigation();
            }
        };

        timer = setTimeout(leaveSplash, SPLASH_MAX_DURATION);

        const welcomeSeen = AsyncStorage.getItem(HAS_SEEN_WELCOME_KEY)
            .then(value => value === 'true')
            .catch(() => false)
            .then(seen => {
                hasSeenWelcomeRef.current = seen;
                return seen;
            });

        // Главная грузится, пока идёт сплэш; MainScreen заберёт этот же запрос.
        const homeData = startHomePreload(dispatch, store.getState).catch(() => {});

        welcomeSeen.then((seen) => {
            // Первый запуск досматривает приветствие и уходит на Welcome по таймеру.
            if (!seen) return;
            // После persist можно уйти сразу — свежие данные догрузятся на главной.
            if (hasHomeCache(store.getState)) {
                leaveSplash();
                return;
            }
            homeData.then(() => leaveSplash());
        });

        return () => {
            isActive = false;
            clearTimeout(timer);
            if (checkInterval) clearInterval(checkInterval);
            if (safetyTimeout) clearTimeout(safetyTimeout);
        };
    }, [navigation, dispatch, store, logoScale, logoPosition, textOpacity, textPosition, height]);

    const titleColor = isDark ? colors.textPrimary : '#3339B0';
    const titleShadowColor = isDark ? 'rgba(0, 0, 0, 0.6)' : '#3339B0';

    return (
        <View
            style={{
                flex: 1,
                backgroundColor: isDark ? colors.background : 'white',
                justifyContent: 'center',
                alignItems: 'center',
            }}
        >
            {/* Анимированный логотип */}
            <Animated.View
                style={{
                    transform: [
                        { scale: logoScale },
                        { translateY: logoPosition },
                    ],
                }}
            >
                <RenderLogo />
            </Animated.View>

            {/* Анимированный текст */}
            <Animated.View
                style={{
                    opacity: textOpacity,
                    transform: [{ translateY: textPosition }],
                    marginTop: 100,
                    width: width - 100,
                    paddingHorizontal: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                }}
            >
                <Text
                    style={{
                        fontSize: 26,
                        fontWeight: '600',
                        color: titleColor,
                        textAlign: 'center',
                        fontFamily: SafeFonts.BezierSans,
                        letterSpacing: 0.5,
                        lineHeight: 34,
                        shadowColor: titleShadowColor,
                        shadowOffset: { width: 0, height: 2 },
                        shadowOpacity: isDark ? 0.4 : 0.1,
                        shadowRadius: 4,
                        elevation: 2,
                    }}
                >
                    Добро пожаловать{'\n'}в Айсберг
                </Text>
            </Animated.View>
        </View>
    );
};