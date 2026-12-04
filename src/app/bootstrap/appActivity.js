import { AppState } from 'react-native';

let currentState = AppState.currentState;
let wasInBackground = false;
let started = false;
const listeners = new Set();

export const isAppActive = () => currentState === 'active';

export const subscribeAppActivity = (listener) => {
    if (!listener) return () => {};
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

const notify = (method) => {
    listeners.forEach((listener) => {
        try {
            listener[method]?.();
        } catch (error) {
            if (__DEV__) {
                console.warn(`appActivity ${method} failed:`, error?.message);
            }
        }
    });
};

export const startAppActivity = () => {
    if (started) return;
    started = true;

    AppState.addEventListener('change', (nextState) => {
        currentState = nextState;

        if (nextState === 'background') {
            wasInBackground = true;
            notify('onBackground');
            return;
        }

        if (nextState === 'active' && wasInBackground) {
            wasInBackground = false;
            notify('onForeground');
        }
    });
};
