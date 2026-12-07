// Публичный API сущности «auth» для сущности «cart» (FSD @x).
// Импортировать только из entities/cart: '@entities/auth/@x/cart'.
export { useAuth } from '../hooks/useAuth';
export { selectIsAuthenticated } from '../model/selectors';
