const ReactNative = require('react-native');

// RN 0.88 removed InteractionManager. @react-navigation/stack still calls it.
const interactionManager = {
    createInteractionHandle() {
        return 1;
    },
    clearInteractionHandle() {},
    runAfterInteractions(task) {
        return Promise.resolve().then(() => {
            if (typeof task === 'function') {
                return task();
            }
            if (task && typeof task.gen === 'function') {
                return task.gen();
            }
            return undefined;
        });
    },
    addListener() {
        return { remove() {} };
    },
    setDeadline() {},
};

// В release-сборке RN 0.88 вообще не объявляет InteractionManager.
// Стековый навигатор вызывает его в момент анимации перехода со сплэша.
try {
    Object.defineProperty(ReactNative, 'InteractionManager', {
        configurable: true,
        enumerable: true,
        writable: true,
        value: interactionManager,
    });
} catch (_) {
    ReactNative.InteractionManager = interactionManager;
}
