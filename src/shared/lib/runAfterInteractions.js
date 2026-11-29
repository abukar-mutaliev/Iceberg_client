/**
 * Замена InteractionManager.runAfterInteractions, удалённого в React Native 0.87.
 * Два кадра дают текущей анимации перехода отрисоваться, затем работа уходит
 * в requestIdleCallback. Возвращает { cancel }, как task у InteractionManager.
 */
export function runAfterInteractions(task) {
    let idleId = null;
    let frameId = null;
    let cancelled = false;

    const run = () => {
        if (cancelled) return;
        if (typeof requestIdleCallback === 'function') {
            idleId = requestIdleCallback(() => {
                if (!cancelled) task();
            });
            return;
        }
        task();
    };

    frameId = requestAnimationFrame(() => {
        frameId = requestAnimationFrame(run);
    });

    return {
        cancel() {
            cancelled = true;
            if (frameId != null && typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(frameId);
            }
            if (idleId != null && typeof cancelIdleCallback === 'function') {
                cancelIdleCallback(idleId);
            }
        },
    };
}
