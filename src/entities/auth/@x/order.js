// Публичный API сущности «auth» для сущности «order» (FSD @x).
// Импортировать только из entities/order: '@entities/auth/@x/order'.
export { useAuth } from '../hooks/useAuth';
export { selectUser, selectIsAuthenticated } from '../index';
export { loadUserProfile } from '../model/slice';
