import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { ChatApi } from '@entities/chat/@x/notification';
import notificationDedup from './NotificationDedup';

let firebaseMessaging = null;
try {
    const fbMessaging = require('@react-native-firebase/messaging');
    firebaseMessaging = fbMessaging;
} catch (_) {}

export const CHAT_NOTIFICATION_CATEGORY = 'chat_message';
export const CHAT_ACTION_REPLY = 'reply';
export const CHAT_ACTION_MARK_READ = 'mark_read';

const BACKGROUND_NOTIFICATION_TASK = 'chat-notification-actions';
const pendingNotificationIds = new Set();
const HANDLED_ACTIONS_KEY = '@chat:handled-notification-actions';
const handledActionKeys = new Set();

async function claimAction(key) {
    if (handledActionKeys.has(key)) return false;
    handledActionKeys.add(key);
    try {
        const raw = await AsyncStorage.getItem(HANDLED_ACTIONS_KEY);
        const list = raw ? JSON.parse(raw) : [];
        const known = Array.isArray(list) ? list : [];
        if (known.includes(key)) return false;
        known.push(key);
        await AsyncStorage.setItem(HANDLED_ACTIONS_KEY, JSON.stringify(known.slice(-40)));
    } catch (_) {}
    return true;
}

async function releaseAction(key) {
    handledActionKeys.delete(key);
    try {
        const raw = await AsyncStorage.getItem(HANDLED_ACTIONS_KEY);
        const list = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(list)) return;
        await AsyncStorage.setItem(
            HANDLED_ACTIONS_KEY,
            JSON.stringify(list.filter((item) => item !== key))
        );
    } catch (_) {}
}

const presentation = (show) => ({
    shouldShowAlert: show,
    shouldShowBanner: show,
    shouldShowList: show,
    shouldPlaySound: show,
    shouldSetBadge: show,
});

export { presentation as chatNotificationPresentation };

export async function ensureChatNotificationCategory() {
    await Notifications.setNotificationCategoryAsync(CHAT_NOTIFICATION_CATEGORY, [
        {
            identifier: CHAT_ACTION_REPLY,
            buttonTitle: 'Ответить',
            textInput: {
                submitButtonTitle: 'Отправить',
                placeholder: 'Сообщение',
            },
            options: {
                opensAppToForeground: false,
            },
        },
        {
            identifier: CHAT_ACTION_MARK_READ,
            buttonTitle: 'Прочитать',
            options: {
                opensAppToForeground: false,
            },
        },
    ]);
}

function readContentData(content) {
    if (!content || typeof content !== 'object') return {};
    if (content.data && typeof content.data === 'object' && !Array.isArray(content.data)) {
        return content.data;
    }
    const raw = content.dataString;
    if (typeof raw === 'string' && raw) {
        try {
            const parsed = JSON.parse(raw);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (_) {
            return {};
        }
    }
    return {};
}

function parseRoomId(value) {
    const roomId = parseInt(String(value), 10);
    return Number.isInteger(roomId) && roomId > 0 ? roomId : null;
}

function stableTemporaryId(identifier, text) {
    const source = `${identifier || 'chat'}|${text}`;
    let hash = 0;
    for (let i = 0; i < source.length; i += 1) {
        hash = (Math.imul(hash, 31) + source.charCodeAt(i)) >>> 0;
    }
    return `notif-${hash.toString(16)}`;
}

function describeChatNotificationAction(response) {
    const actionId = response?.actionIdentifier;
    if (!actionId || actionId === Notifications.DEFAULT_ACTION_IDENTIFIER) return null;
    if (actionId !== CHAT_ACTION_REPLY && actionId !== CHAT_ACTION_MARK_READ) return null;

    const content = response?.notification?.request?.content || {};
    const data = readContentData(content);
    const roomType = String(data.roomType || data.room_type || '').toUpperCase();
    if (roomType === 'BROADCAST') return null;

    const roomId = parseRoomId(data.roomId || data.room_id);
    if (!roomId) return null;

    const userText = typeof response?.userText === 'string' ? response.userText.trim() : '';
    const identifier = response?.notification?.request?.identifier || null;
    const tag = data.tag || data._tag || null;
    const messageId = data.messageId || data.message_id || '';

    return {
        actionId,
        roomId,
        roomType,
        userText: userText.slice(0, 4000),
        identifier,
        tag: tag ? String(tag) : null,
        messageId: messageId ? String(messageId) : '',
        // messageId меняется с каждым новым сообщением. Старый ключ был равен
        // тегу уведомления и навсегда блокировал повторное «Прочитать» в том же чате.
        dedupeKey: `${actionId}:${roomId}:${messageId}:${userText}`,
    };
}

function notificationBelongsToAction(notification, action) {
    const requestId = notification?.request?.identifier ? String(notification.request.identifier) : '';
    const data = readContentData(notification?.request?.content);
    const notificationRoomId = data.roomId || data.room_id;
    const notificationTag = data.tag || data._tag;
    const roomKey = `chat_${action.roomId}_`;

    if (notificationRoomId && String(notificationRoomId) === String(action.roomId)) return true;
    if (action.tag && notificationTag && String(notificationTag) === action.tag) return true;
    if (action.identifier && requestId && requestId === String(action.identifier)) return true;
    if (action.tag && requestId && (requestId === action.tag || requestId.includes(action.tag))) return true;
    if (requestId.includes(roomKey)) return true;
    return false;
}

async function dismissRoomNotifications(action) {
    const identifiers = new Set();
    if (action.identifier) identifiers.add(String(action.identifier));
    if (action.tag) identifiers.add(action.tag);

    try {
        const presented = await Notifications.getPresentedNotificationsAsync();
        for (const notification of presented || []) {
            if (!notificationBelongsToAction(notification, action)) continue;
            const requestId = notification?.request?.identifier;
            if (requestId) identifiers.add(String(requestId));
            const data = readContentData(notification?.request?.content);
            const notificationTag = data.tag || data._tag;
            if (notificationTag) identifiers.add(String(notificationTag));
        }
    } catch (_) {}

    await Promise.all([...identifiers].map(async (id) => {
        try {
            await Notifications.dismissNotificationAsync(id);
        } catch (_) {}
    }));
}

function dismissRoomNotificationsAgain(action) {
    // Android после inline-ответа иногда возвращает уведомление в шторку,
    // когда broadcast действия уже завершился. Повторяем снятие.
    setTimeout(() => {
        dismissRoomNotifications(action).catch(() => {});
    }, 400);
    setTimeout(() => {
        dismissRoomNotifications(action).catch(() => {});
    }, 1200);
}

async function performChatNotificationAction(action) {
    if (action.actionId === CHAT_ACTION_REPLY) {
        if (!action.userText) return;
        const temporaryId = stableTemporaryId(action.identifier, action.userText);
        if (action.roomType === 'ASSISTANT') {
            await ChatApi.askAssistant(action.userText, temporaryId);
        } else {
            const form = new FormData();
            form.append('type', 'TEXT');
            form.append('content', action.userText);
            form.append('temporaryId', temporaryId);
            await ChatApi.sendMessage(action.roomId, form);
        }
    } else {
        await ChatApi.markAsRead(action.roomId);
    }
}

export async function presentDataOnlyChatNotification(remoteMessage) {
    if (Platform.OS !== 'android') return;

    const data = remoteMessage?.data;
    if (!data || typeof data.categoryId !== 'string' || !data.categoryId) return;

    const title = typeof data.title === 'string' ? data.title : '';
    const body = typeof data.message === 'string' ? data.message : '';
    if (!title && !body) return;

    const notificationId = data.notificationId ? String(data.notificationId) : '';
    if (notificationId && (notificationDedup.hasSeen(notificationId) || pendingNotificationIds.has(notificationId))) {
        return;
    }
    if (notificationId) pendingNotificationIds.add(notificationId);

    try {
        await ensureChatNotificationCategory();

        const tag = data.tag ? String(data.tag) : null;
        if (tag) {
            try { await Notifications.dismissNotificationAsync(tag); } catch (_) {}
        }

        await Notifications.scheduleNotificationAsync({
            ...(tag ? { identifier: tag } : {}),
            content: {
                title,
                body,
                data: { ...data, _locallyScheduled: true },
                sound: 'default',
                categoryIdentifier: data.categoryId,
                channelId: data.channelId || 'chat',
            },
            trigger: null,
        });
        if (notificationId) notificationDedup.markSeen(notificationId);
    } finally {
        if (notificationId) pendingNotificationIds.delete(notificationId);
    }
}

export async function handleChatNotificationResponse(response) {
    const action = describeChatNotificationAction(response);
    if (!action) return false;
    if (action.actionId === CHAT_ACTION_REPLY && !action.userText) return true;

    await dismissRoomNotifications(action);
    dismissRoomNotificationsAgain(action);

    const claimed = await claimAction(action.dedupeKey);
    if (!claimed) return true;

    try {
        await performChatNotificationAction(action);
        await dismissRoomNotifications(action);
        Notifications.clearLastNotificationResponseAsync().catch(() => {});
    } catch (error) {
        await releaseAction(action.dedupeKey);
        if (__DEV__) {
            console.warn('[ChatNotificationAction] failed:', error?.message);
        }
    }
    return true;
}

if (!TaskManager.isTaskDefined(BACKGROUND_NOTIFICATION_TASK)) {
    TaskManager.defineTask(BACKGROUND_NOTIFICATION_TASK, async ({ data, error }) => {
        if (error || !data || typeof data !== 'object' || !('actionIdentifier' in data)) {
            return Notifications.BackgroundNotificationTaskResult.NoData;
        }
        try {
            await handleChatNotificationResponse(data);
            return Notifications.BackgroundNotificationTaskResult.NewData;
        } catch (_) {
            return Notifications.BackgroundNotificationTaskResult.Failed;
        }
    });
}

Notifications.registerTaskAsync(BACKGROUND_NOTIFICATION_TASK).catch(() => {});
ensureChatNotificationCategory().catch(() => {});

try {
    if (firebaseMessaging?.getMessaging && firebaseMessaging?.setBackgroundMessageHandler) {
        firebaseMessaging.setBackgroundMessageHandler(
            firebaseMessaging.getMessaging(),
            async (remoteMessage) => {
                try {
                    await presentDataOnlyChatNotification(remoteMessage);
                } catch (_) {}
            }
        );
    }
} catch (_) {}

Notifications.getLastNotificationResponseAsync()
    .then((response) => {
        if (response) return handleChatNotificationResponse(response);
        return null;
    })
    .catch(() => {});
