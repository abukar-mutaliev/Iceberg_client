// Публичный API сущности «notification» для сущности «auth» (FSD @x).
// Импортировать только из entities/auth: '@entities/notification/@x/auth'.
export { fetchNotificationSettings } from '../model/slice';

// Push-сервис отдаётся лениво: auth/model/slice загружается при создании стора
// и не должен тянуть за собой expo-notifications, firebase и RuStore.
export const getPushNotificationService = () =>
    require('../lib/push/PushNotificationService').default;
