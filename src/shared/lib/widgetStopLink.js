import { AppState } from 'react-native';
import { CommonActions } from '@react-navigation/native';
import { navigationRef } from '@shared/utils/NavigationRef';

const STOP_URL = /^iceberg:\/\/stop\/(\d+)(?:[/?#]|$)/;
const STOPS_URL = /^iceberg:\/\/stops(?:[/?#]|$)/;

let pendingUrl = null;
let flushHandle = null;
let appStateSubscription = null;
let attempts = 0;

const scheduleFlush = () => {
    if (flushHandle) return;
    flushHandle = setTimeout(() => {
        flushHandle = null;
        openPendingWidgetStop();
    }, 150);
};

const ensureAppStateListener = () => {
    if (appStateSubscription) return;
    appStateSubscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') scheduleFlush();
    });
};

export const isWidgetStopUrl = (url) => (
    typeof url === 'string' && (STOP_URL.test(url) || STOPS_URL.test(url))
);

// Ссылка из виджета. Навигацию нельзя делать сразу: на холодном старте сплэш
// ещё заменит экран, а из фона транзакция до onResume роняет активность.
export const rememberWidgetStopUrl = (url) => {
    if (!isWidgetStopUrl(url)) return false;
    pendingUrl = url;
    attempts = 0;
    ensureAppStateListener();
    scheduleFlush();
    return true;
};

export const flushWidgetStopLink = () => {
    if (!pendingUrl) return;
    scheduleFlush();
};

const openPendingWidgetStop = () => {
    if (!pendingUrl) return;
    if (AppState.currentState !== 'active') return;
    if (!navigationRef.isReady()) return;

    const routeName = navigationRef.getCurrentRoute()?.name;
    if (!routeName || routeName === 'Splash') return;

    const url = pendingUrl;
    const stopMatch = url.match(STOP_URL);
    const action = stopMatch
        ? CommonActions.navigate({
            name: 'Main',
            pop: true,
            params: {
                screen: 'MainTab',
                params: {
                    screen: 'StopDetails',
                    initial: false,
                    params: {
                        stopId: parseInt(stopMatch[1], 10),
                        fromDeepLink: true,
                    },
                },
            },
        })
        : CommonActions.navigate({
            name: 'Main',
            pop: true,
            params: {
                screen: 'MainTab',
                params: {
                    screen: 'StopsListScreen',
                    params: { fromDeepLink: true },
                },
            },
        });

    pendingUrl = null;
    try {
        navigationRef.dispatch(action);
    } catch (error) {
        pendingUrl = url;
        attempts += 1;
        if (__DEV__) {
            console.warn('Widget stop navigation failed:', error?.message);
        }
        if (attempts < 8) scheduleFlush();
        return;
    }

    const current = navigationRef.getCurrentRoute();
    const expected = stopMatch ? 'StopDetails' : 'StopsListScreen';
    const openedStop = !stopMatch || Number(current?.params?.stopId) === Number(stopMatch[1]);
    if (current?.name === expected && openedStop) {
        attempts = 0;
        return;
    }

    // Вложенный стек таба может ещё не принять переход сразу после сплэша.
    attempts += 1;
    if (attempts < 8) {
        pendingUrl = url;
        scheduleFlush();
    }
};
