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

Object.defineProperty(ReactNative, 'InteractionManager', {
    configurable: true,
    enumerable: true,
    get: () => interactionManager,
});
