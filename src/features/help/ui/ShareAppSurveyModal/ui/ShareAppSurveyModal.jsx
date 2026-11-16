import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Modal,
    View,
    Text,
    TextInput,
    FlatList,
    TouchableOpacity,
    StyleSheet,
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from 'react-native-vector-icons/MaterialIcons';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import { normalize, normalizeFont } from '@shared/lib/normalize';
import { FontFamily } from '@app/styles/GlobalStyles';
import { useTheme } from '@app/providers/themeProvider/ThemeProvider';
import { useAuth } from '@entities/auth/hooks/useAuth';
import ChatApi from '@entities/chat/api/chatApi';
import { fetchRooms, fetchRoom, hydrateRooms, sendText } from '@entities/chat';
import { selectRoomsList } from '@entities/chat/model/selectors';
import { buildAppSurveyMessageContent } from '@entities/chat/lib/appSurveyMessage';

const roomTypeLabel = (type) => {
    if (type === 'BROADCAST') return 'Канал';
    if (type === 'GROUP') return 'Группа';
    return 'Личный чат';
};

const personName = (user) => (
    user?.client?.name
    || user?.employee?.name
    || user?.admin?.name
    || user?.driver?.name
    || user?.supplier?.companyName
    || user?.supplier?.contactPerson
    || user?.name
    || user?.email
    || 'Пользователь'
);

export const ShareAppSurveyModal = ({ visible, onClose }) => {
    const navigation = useNavigation();
    const dispatch = useDispatch();
    const { currentUser } = useAuth();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    const rooms = useSelector(selectRoomsList) || [];
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState('chats');
    const [users, setUsers] = useState([]);
    const [searching, setSearching] = useState(false);
    const [sendingId, setSendingId] = useState(null);

    useEffect(() => {
        if (!visible) return;
        dispatch(fetchRooms());
        setQuery('');
        setTab('chats');
        setUsers([]);
    }, [visible, dispatch]);

    const currentUserId = currentUser?.id;
    const role = currentUser?.role;
    const isSuperAdmin = role === 'ADMIN' && Boolean(
        currentUser?.admin?.isSuperAdmin || currentUser?.isSuperAdmin
    );
    const isManager = role === 'EMPLOYEE' && currentUser?.employee?.processingRole === 'MANAGER';

    const visibleRooms = useMemo(() => {
        const needle = query.trim().toLowerCase();
        return rooms.filter((room) => {
            if (!room?.id) return false;
            const type = String(room.type || '').toUpperCase();
            if (type === 'ASSISTANT' || type === 'PRODUCT' || room.title === 'Помощник') return false;
            if (!['DIRECT', 'GROUP', 'BROADCAST'].includes(type)) return false;

            const me = (room.participants || []).find((p) => Number(p?.userId ?? p?.user?.id) === Number(currentUserId));
            const isRoomAdmin = me?.role === 'ADMIN' || me?.role === 'OWNER';

            if (type === 'BROADCAST' && !isSuperAdmin && !isManager && !isRoomAdmin) return false;

            const isLocked = room.isLocked === true || room.isLocked === 1 || String(room.isLocked).toLowerCase() === 'true';
            if (isLocked && type === 'GROUP' && role !== 'ADMIN' && role !== 'SYSADMIN' && !isRoomAdmin) {
                return false;
            }

            if (!needle) return true;
            return getRoomTitle(room, currentUserId).toLowerCase().includes(needle);
        });
    }, [rooms, query, role, currentUserId, isSuperAdmin, isManager]);

    const openChat = useCallback((roomId, roomTitle) => {
        const rootNavigation =
            navigation?.getParent?.('AppStack')
            || navigation?.getParent?.()?.getParent?.()
            || navigation;
        rootNavigation.navigate('ChatRoom', {
            roomId,
            roomTitle: roomTitle || 'Чат',
            roomType: undefined,
            currentUserId,
            fromScreen: 'AppWishes',
        });
    }, [navigation, currentUserId]);

    const sendToRoom = useCallback(async (roomId, roomTitle) => {
        setSendingId(roomId);
        try {
            await dispatch(sendText({
                roomId,
                content: buildAppSurveyMessageContent(),
            })).unwrap();
            onClose?.();
            openChat(roomId, roomTitle);
        } catch (error) {
            const message = typeof error === 'string'
                ? error
                : (error?.message || 'Не удалось отправить опрос');
            Alert.alert('Ошибка', message);
        } finally {
            setSendingId(null);
        }
    }, [dispatch, onClose, openChat]);

    const sendToUser = useCallback(async (user) => {
        if (!user?.id) return;
        setSendingId(`user-${user.id}`);
        try {
            const existing = rooms.find((room) => {
                if (String(room?.type || '').toUpperCase() !== 'DIRECT') return false;
                const participants = room.participants || [];
                return participants.some((p) => Number(p?.userId ?? p?.user?.id) === Number(user.id));
            });

            let roomId = existing?.id;
            let roomTitle = existing ? getRoomTitle(existing, currentUserId) : personName(user);

            if (!roomId) {
                const formData = new FormData();
                formData.append('type', 'DIRECT');
                formData.append('title', personName(user));
                formData.append('members', JSON.stringify([user.id]));
                const response = await ChatApi.createRoom(formData);
                const room = response?.data?.room || response?.data?.data?.room || response?.room;
                roomId = room?.id;
                if (roomId) {
                    const roomResult = await dispatch(fetchRoom(roomId));
                    if (roomResult.payload?.room) {
                        dispatch(hydrateRooms({ rooms: [roomResult.payload.room] }));
                    }
                }
            }

            if (!roomId) {
                throw new Error('Не удалось открыть личный чат');
            }

            await sendToRoom(roomId, roomTitle);
        } catch (error) {
            const message = typeof error === 'string'
                ? error
                : (error?.message || 'Не удалось отправить опрос');
            Alert.alert('Ошибка', message);
            setSendingId(null);
        }
    }, [rooms, currentUserId, dispatch, sendToRoom]);

    const searchPeople = useCallback(async (text) => {
        setQuery(text);
        if (tab !== 'people') return;
        const trimmed = text.trim();
        if (trimmed.length < 2) {
            setUsers([]);
            return;
        }
        setSearching(true);
        try {
            const response = await ChatApi.searchUsers(trimmed);
            const list = response?.data?.users || response?.data?.data?.users || [];
            setUsers(list.filter((user) => Number(user.id) !== Number(currentUserId)));
        } catch {
            setUsers([]);
        } finally {
            setSearching(false);
        }
    }, [tab, currentUserId]);

    const renderRoom = ({ item }) => {
        const type = String(item.type || '').toUpperCase();
        const title = getRoomTitle(item, currentUserId);
        const busy = sendingId === item.id;
        return (
            <TouchableOpacity
                style={styles.row}
                onPress={() => sendToRoom(item.id, title)}
                disabled={Boolean(sendingId)}
            >
                <View style={styles.rowText}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
                    <Text style={styles.rowSubtitle}>{roomTypeLabel(type)}</Text>
                </View>
                {busy ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                    <Icon name="send" size={20} color={colors.primary} />
                )}
            </TouchableOpacity>
        );
    };

    const renderUser = ({ item }) => {
        const busy = sendingId === `user-${item.id}`;
        return (
            <TouchableOpacity
                style={styles.row}
                onPress={() => sendToUser(item)}
                disabled={Boolean(sendingId)}
            >
                <View style={styles.rowText}>
                    <Text style={styles.rowTitle} numberOfLines={1}>{personName(item)}</Text>
                    <Text style={styles.rowSubtitle}>Личный чат</Text>
                </View>
                {busy ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                    <Icon name="send" size={20} color={colors.primary} />
                )}
            </TouchableOpacity>
        );
    };

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
                <KeyboardAvoidingView
                    style={styles.flex}
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                >
                    <View style={styles.header}>
                        <Text style={styles.title}>Отправить опрос</Text>
                        <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
                            <Icon name="close" size={24} color={colors.textPrimary} />
                        </TouchableOpacity>
                    </View>
                    <View style={styles.tabs}>
                        <TouchableOpacity
                            style={[styles.tab, tab === 'chats' && styles.tabActive]}
                            onPress={() => setTab('chats')}
                        >
                            <Text style={[styles.tabText, tab === 'chats' && styles.tabTextActive]}>Чаты</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                            style={[styles.tab, tab === 'people' && styles.tabActive]}
                            onPress={() => setTab('people')}
                        >
                            <Text style={[styles.tabText, tab === 'people' && styles.tabTextActive]}>Люди</Text>
                        </TouchableOpacity>
                    </View>
                    <TextInput
                        style={styles.search}
                        value={query}
                        onChangeText={searchPeople}
                        placeholder={tab === 'chats' ? 'Найти чат, группу или канал' : 'Найти человека'}
                        placeholderTextColor={colors.textTertiary}
                        keyboardAppearance={colors.keyboardAppearance}
                    />
                    {tab === 'chats' ? (
                        <FlatList
                            data={visibleRooms}
                            keyExtractor={(item) => String(item.id)}
                            renderItem={renderRoom}
                            keyboardShouldPersistTaps="handled"
                            ListEmptyComponent={
                                <Text style={styles.empty}>Нет чатов, куда можно отправить опрос</Text>
                            }
                        />
                    ) : (
                        <FlatList
                            data={users}
                            keyExtractor={(item) => String(item.id)}
                            renderItem={renderUser}
                            keyboardShouldPersistTaps="handled"
                            ListEmptyComponent={
                                searching ? (
                                    <ActivityIndicator style={styles.loader} color={colors.primary} />
                                ) : (
                                    <Text style={styles.empty}>
                                        {query.trim().length < 2
                                            ? 'Введите имя, чтобы найти человека'
                                            : 'Никого не нашли'}
                                    </Text>
                                )
                            }
                        />
                    )}
                </KeyboardAvoidingView>
            </SafeAreaView>
        </Modal>
    );
};

function getRoomTitle(room, currentUserId) {
    const type = String(room?.type || '').toUpperCase();
    if (type === 'GROUP' || type === 'BROADCAST') {
        return room.title || (type === 'BROADCAST' ? 'Канал' : 'Группа');
    }
    const partner = (room?.participants || []).find((p) => {
        const id = p?.userId ?? p?.user?.id ?? p?.id;
        return Number(id) !== Number(currentUserId);
    });
    const user = partner?.user || partner;
    return personName(user) || room?.title || 'Личный чат';
}

const createStyles = (colors, isDark) => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: colors.background,
    },
    flex: {
        flex: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: normalize(16),
        paddingVertical: normalize(12),
    },
    title: {
        fontSize: normalizeFont(18),
        fontWeight: '600',
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
    },
    tabs: {
        flexDirection: 'row',
        marginHorizontal: normalize(16),
        marginBottom: normalize(12),
        backgroundColor: isDark ? colors.surfaceElevated : colors.surfaceSecondary,
        borderRadius: normalize(10),
        padding: normalize(4),
    },
    tab: {
        flex: 1,
        alignItems: 'center',
        paddingVertical: normalize(8),
        borderRadius: normalize(8),
    },
    tabActive: {
        backgroundColor: colors.background,
    },
    tabText: {
        fontSize: normalizeFont(14),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
    },
    tabTextActive: {
        color: colors.textPrimary,
        fontWeight: '600',
    },
    search: {
        marginHorizontal: normalize(16),
        marginBottom: normalize(8),
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: normalize(12),
        paddingHorizontal: normalize(12),
        paddingVertical: normalize(10),
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
        fontSize: normalizeFont(15),
        backgroundColor: isDark ? colors.surfaceElevated : colors.inputBackground,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: normalize(16),
        paddingVertical: normalize(12),
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.divider,
    },
    rowText: {
        flex: 1,
        marginRight: normalize(12),
    },
    rowTitle: {
        fontSize: normalizeFont(16),
        color: colors.textPrimary,
        fontFamily: FontFamily.sFProText,
    },
    rowSubtitle: {
        marginTop: normalize(2),
        fontSize: normalizeFont(13),
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
    },
    empty: {
        textAlign: 'center',
        color: colors.textSecondary,
        fontFamily: FontFamily.sFProText,
        fontSize: normalizeFont(14),
        padding: normalize(24),
    },
    loader: {
        marginTop: normalize(24),
    },
});
