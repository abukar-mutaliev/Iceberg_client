import { useEffect, useRef } from 'react';
import { CommonActions } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import { selectNeedsProfile } from '@entities/auth/model/selectors';
import { navigationRef } from '@shared/utils/NavigationRef';
import { fetchFavorites, removeFromFavorites } from '@entities/favorites';
import { fetchProducts } from '@entities/product';

// Возврат к незавершённому онбордингу.
// Аккаунт из телефонного потока создаётся без имени и района. Если человек
// закрыл приложение посреди онбординга, при следующем запуске он войдёт по
// сохранённым токенам и без этой проверки попал бы в приложение с пустым профилем.
export const useOnboardingGuard = (isAuthenticated) => {
    const needsProfile = useSelector(selectNeedsProfile);

    useEffect(() => {
        if (!isAuthenticated || !needsProfile || !navigationRef.isReady()) {
            return;
        }

        const currentRoute = navigationRef.getCurrentRoute()?.name;
        if (currentRoute === 'Onboarding' || currentRoute === 'PrivacyPolicy') {
            return;
        }

        navigationRef.dispatch(
            CommonActions.reset({
                index: 0,
                routes: [{ name: 'Onboarding' }],
            })
        );
    }, [isAuthenticated, needsProfile]);
};

// Очистка избранного один раз за сессию, с задержкой, чтобы не конкурировать со стартом.
export const useFavoritesCleanup = (isAuthenticated) => {
    const dispatch = useDispatch();
    const hasCleanedUp = useRef(false);

    useEffect(() => {
        if (!isAuthenticated || hasCleanedUp.current) return;

        const timer = setTimeout(() => {
            if (hasCleanedUp.current) return;
            hasCleanedUp.current = true;

            dispatch(fetchFavorites())
                .then(favoritesResult => {
                    if (!favoritesResult || !Array.isArray(favoritesResult.payload)) return;

                    dispatch(fetchProducts())
                        .then(productsResult => {
                            if (!productsResult || !Array.isArray(productsResult.payload)) return;

                            const validProductIds = new Set(
                                productsResult.payload.map(p => Number(p.id))
                            );

                            favoritesResult.payload.forEach(favorite => {
                                const favoriteProductId = favorite.product?.id || favorite.productId;

                                if (favoriteProductId && !validProductIds.has(Number(favoriteProductId))) {
                                    console.warn(`Удаляем несуществующий продукт ${favoriteProductId} из избранного`);
                                    dispatch(removeFromFavorites(favoriteProductId));
                                }
                            });
                        });
                });
        }, 30000);

        return () => clearTimeout(timer);
    }, [isAuthenticated, dispatch]);
};
