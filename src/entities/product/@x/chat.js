// Публичный API сущности «product» для сущности «chat» (FSD @x).
// Импортировать только из entities/chat: '@entities/product/@x/chat'.
export { selectIsProductDeleted, selectProductById, selectCurrentProduct } from '../model/selectors';
export { fetchProductById } from '../model/slice';
export { ProductCard } from '../ui/ProductCard';
