import { useEffect, useRef } from 'react';
import { Linking } from 'react-native';
import { CommonActions, useNavigation } from '@react-navigation/native';
import { rememberWidgetStopUrl } from '@shared/lib/widgetStopLink';

// Компонент для обработки deep links при холодном старте приложения
export const DeepLinkHandler = () => {
    const navigation = useNavigation();
    const processedLinks = useRef(new Set());

    useEffect(() => {
        // Обработка deep link при холодном старте приложения
        const handleInitialURL = async () => {
            try {
                const initialUrl = await Linking.getInitialURL();
                if (initialUrl) {
                    console.log('🔗 Initial deep link detected:', initialUrl);
                    await handleDeepLink(initialUrl);
                }
            } catch (error) {
                console.error('❌ Error handling initial URL:', error);
            }
        };

        // Обработка deep links когда приложение уже запущено
        const handleLinkingURL = (event) => {
            console.log('🔗 Deep link received while app running:', event.url);
            handleDeepLink(event.url);
        };

        // Задержка для инициализации навигации
        const timer = setTimeout(() => {
            handleInitialURL();
        }, 1000);

        const subscription = Linking.addEventListener('url', handleLinkingURL);

        return () => {
            clearTimeout(timer);
            subscription?.remove();
        };
    }, []);

    const handleDeepLink = async (url) => {
        if (!url || !navigation) {
            console.log('❌ No URL or navigation available');
            return;
        }

        const isRepeatableWidgetLink = /iceberg:\/\/(?:stop\/\d+|stops)(?:$|[/?#])/.test(url);
        if (!isRepeatableWidgetLink && processedLinks.current.has(url)) {
            console.log('🚫 Deep link already processed:', url);
            return;
        }

        if (!isRepeatableWidgetLink) {
            processedLinks.current.add(url);
        }

        if (rememberWidgetStopUrl(url)) {
            return;
        }

        if (processedLinks.current.size > 5) {
            const linksArray = Array.from(processedLinks.current);
            processedLinks.current.clear();
            linksArray.slice(-3).forEach(link => processedLinks.current.add(link));
        }


        try {
            // Обработка deep link для оплаты
            if (url.includes('payment-result') || url.includes('icebergapp://payment-result')) {
                console.log('💳 Payment result deep link detected:', url);

                const currentRoute = navigation.getCurrentRoute?.();
                if (currentRoute?.name === 'PaymentScreen') {
                    console.log('💳 Already on PaymentScreen — deep link handled by WebView');
                    return;
                }

                navigation.dispatch(
                    CommonActions.navigate({
                        name: 'PaymentScreen',
                        params: {
                            fromDeepLink: true,
                            originalUrl: url
                        }
                    })
                );
                return;
            }

            if (/(?:iceberg:\/\/stops)(?:$|[/?#])/.test(url)) {
                navigation.dispatch(
                    CommonActions.navigate({
                        name: 'Main',
                        params: {
                            screen: 'MainTab',
                            params: {
                                screen: 'StopsListScreen',
                                params: { fromDeepLink: true },
                            },
                        },
                    })
                );
                return;
            }

            const stopId = extractStopIdFromUrl(url);

            if (!stopId) {
                return;
            }

            // StopDetails открываем в стеке главного таба — на экране остаётся нижний таббар.
            // initial: false оставляет главный экран под деталями, чтобы «назад» вёл на него;
            // pop: true возвращает к уже открытому Main, а не кладёт второй поверх стека.
            navigation.dispatch(
                CommonActions.navigate({
                    name: 'Main',
                    pop: true,
                    params: {
                        screen: 'MainTab',
                        params: {
                            screen: 'StopDetails',
                            initial: false,
                            params: {
                                stopId: parseInt(stopId, 10),
                                fromDeepLink: true,
                                originalUrl: url,
                            },
                        },
                    },
                })
            );

        } catch (error) {

            navigation.dispatch(
                CommonActions.navigate({
                    name: 'Main',
                    params: {
                        screen: 'MainTab',
                        params: {
                            screen: 'Main'
                        }
                    }
                })
            );
        }
    };

    const extractStopIdFromUrl = (url) => {
        try {
            const patterns = [
                /iceberg:\/\/stop\/(\d+)/,
                /\/stop\/(\d+)/,
                /stopId[=:](\d+)/,
                /[?&]stopId=(\d+)/,
                /[?&]stop=(\d+)/,
            ];

            for (const pattern of patterns) {
                const match = url.match(pattern);
                if (match && match[1]) {
                    return match[1];
                }
            }

            if (__DEV__ && url.includes('exp://')) {
                try {
                    const urlObj = new URL(url);
                    const redirectUrl = urlObj.searchParams.get('url');
                    
                    if (redirectUrl) {
                        return extractStopIdFromUrl(redirectUrl);
                    }
                } catch (urlError) {
                }
            }

            return null;
        } catch (error) {
            console.error('❌ Error extracting stopId from URL:', error);
            return null;
        }
    };

    return null;
};

export default DeepLinkHandler;