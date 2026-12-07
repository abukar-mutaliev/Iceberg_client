import { Alert, Linking } from 'react-native';

export const INSTAGRAM_USERNAME = 'opt_morojenoe';

const getInstagramUrls = (username) => ({
    appUrl: `instagram://user?username=${username}`,
    webUrl: `https://www.instagram.com/${username}/`,
});

export const openInstagramProfile = async (username = INSTAGRAM_USERNAME) => {
    const { appUrl, webUrl } = getInstagramUrls(username);

    try {
        const canOpenApp = await Linking.canOpenURL(appUrl);
        if (canOpenApp) {
            await Linking.openURL(appUrl);
            return;
        }
    } catch {
        // Схема может быть недоступна для проверки — открываем веб-профиль.
    }

    try {
        await Linking.openURL(webUrl);
    } catch {
        Alert.alert(
            'Не удалось открыть Instagram',
            `Найдите @${username} в приложении Instagram или откройте профиль в браузере.`,
        );
    }
};
