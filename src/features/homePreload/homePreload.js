import { fetchProducts } from '@entities/product/model/slice';
import { fetchBanners } from '@entities/banner';
import { fetchCategories } from '@entities/category/model/slice';
import { fetchAllStops } from '@entities/stop';
import { selectCurrentUserComplete } from '@entities/user/model/selectors';

export const HOME_PRODUCTS_PER_PAGE = 10;

// Дольше этого результат предзагрузки не считается свежей первой загрузкой главной.
const PRELOAD_MAX_AGE = 5 * 60 * 1000;

/**
 * Полный список /api/products (не public) — для ADMIN/EMPLOYEE сервер отдаёт весь каталог.
 * SUPER_ADMIN не включён: на бэкенде эта роль часто не попадает в ту же ветку, из‑за чего
 * пропадают уже опубликованные товары. Для SUPER_ADMIN: публичный каталог + отдельная подгрузка PENDING.
 */
const FULL_CATALOG_ROLES = new Set(['ADMIN', 'EMPLOYEE']);

export const usesPublicCatalog = (role) => !FULL_CATALOG_ROLES.has(role);

const unwrapAllowDedupe = (actionPromise) =>
    actionPromise.unwrap().catch((error) => {
        // createAsyncThunk condition=false → ConditionError: запрос уже идёт, ждём его в store.
        if (error?.name === 'ConditionError') {
            return null;
        }
        throw error;
    });

/** Запросы главного экрана: первая страница товаров, баннеры, категории, остановки. */
export const loadHomeData = (dispatch, { usePublicCatalog, refresh }) => Promise.all([
    unwrapAllowDedupe(dispatch(fetchProducts({
        page: 1,
        limit: HOME_PRODUCTS_PER_PAGE,
        refresh,
        usePublicCatalog,
    }))),
    unwrapAllowDedupe(dispatch(fetchBanners({
        type: 'MAIN',
        active: true,
        refresh,
    }))),
    unwrapAllowDedupe(dispatch(fetchCategories({ refresh }))),
    dispatch(fetchAllStops(null)),
]);

let preload = null;

/** Есть ли уже данные главной (например после redux-persist) — можно уходить со сплэша сразу. */
export const hasHomeCache = (getState) => {
    const state = typeof getState === 'function' ? getState() : getState;
    return Boolean(
        state?.products?.items?.length > 0 &&
        state?.category?.categories?.length > 0
    );
};

/**
 * Запускает загрузку главной заранее (со сплэша). Повторный вызов возвращает тот же запрос.
 * Промис отклоняется, если загрузка не удалась.
 */
export const startHomePreload = (dispatch, getState) => {
    if (preload) {
        return preload.promise;
    }

    const usePublicCatalog = usesPublicCatalog(selectCurrentUserComplete(getState())?.role);
    // refresh:false — если только что rehydrate'нули свежий кэш, сеть не ждём;
    // если кэш протух, thunk сам сходит на сервер.
    const entry = {
        usePublicCatalog,
        startedAt: Date.now(),
        failed: false,
        promise: loadHomeData(dispatch, { usePublicCatalog, refresh: false }),
    };
    entry.promise.catch(() => {
        entry.failed = true;
    });

    preload = entry;
    return entry.promise;
};

/**
 * Отдаёт предзагрузку главному экрану — один раз. Возвращает null, если её нет,
 * она упала, устарела или делалась для другого каталога (сменилась роль):
 * тогда главная грузит данные сама.
 */
export const takeHomePreload = (usePublicCatalog) => {
    const entry = preload;
    preload = null;

    if (!entry || entry.failed || entry.usePublicCatalog !== usePublicCatalog) {
        return null;
    }
    if (Date.now() - entry.startedAt > PRELOAD_MAX_AGE) {
        return null;
    }

    return entry;
};
