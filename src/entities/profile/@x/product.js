// Публичный API сущности «profile» для сущности «product» (FSD @x).
// Импортировать только из entities/product: '@entities/profile/@x/product'.
export { fetchProfile, selectProfile, selectProfileLoading, selectProfileError } from '../index';
