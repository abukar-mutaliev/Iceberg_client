// Публичный API сущности «feedback» для сущности «supplier» (FSD @x).
// Импортировать только из entities/supplier: '@entities/feedback/@x/supplier'.
export { selectFeedbackState } from '../model/selectors';
export { fetchSupplierFeedbacks } from '../model/slice';
