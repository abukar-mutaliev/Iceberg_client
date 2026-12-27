export const SUPPORT_ROOM_TITLE = 'Поддержка Iceberg';

const SUPPORT_ROOM_TITLE_SEPARATOR = ' · ';
const PLACEHOLDER_CLIENT_NAME = 'Новый клиент';

const getRoomTitleValue = (room) => String(
    room?.title || room?.roomTitle || room?.displayName || ''
).trim();

const getSupportTitleSuffix = () => `${SUPPORT_ROOM_TITLE_SEPARATOR}${SUPPORT_ROOM_TITLE}`;

export const isOfficialSupportRoom = (room) => {
    if (!room) return false;
    const title = getRoomTitleValue(room);
    if (!title) return false;
    if (title === SUPPORT_ROOM_TITLE) return true;
    return title.endsWith(getSupportTitleSuffix());
};

const getParticipantUser = (participant) => participant?.user || participant || null;

const getRoomParticipants = (room) => {
    if (Array.isArray(room?.participants)) return room.participants;
    if (Array.isArray(room?.room?.participants)) return room.room.participants;
    return [];
};

const getSupportClientName = (room) => {
    const clientParticipant = getRoomParticipants(room).find((participant) => {
        const user = getParticipantUser(participant);
        return String(user?.role || '').toUpperCase() === 'CLIENT';
    });
    if (!clientParticipant) return '';

    const user = getParticipantUser(clientParticipant);
    const rawName = String(
        user?.client?.name
        || user?.name
        || user?.displayName
        || user?.client?.companyName
        || ''
    ).trim();
    const clientId = user?.id ?? clientParticipant?.userId ?? null;

    if (!rawName || rawName === PLACEHOLDER_CLIENT_NAME) {
        return clientId ? `Клиент #${clientId}` : rawName;
    }

    return rawName;
};

/**
 * Клиент видит «Поддержка Iceberg».
 * Сотрудник видит имя клиента, чтобы отличать обращения в списке чатов.
 */
export const getOfficialSupportRoomTitle = (room, currentUser) => {
    if (!isOfficialSupportRoom(room)) return null;

    if (String(currentUser?.role || '').toUpperCase() === 'CLIENT') {
        return SUPPORT_ROOM_TITLE;
    }

    const clientName = getSupportClientName(room);
    if (clientName) {
        return `${clientName}${getSupportTitleSuffix()}`;
    }

    const existingTitle = getRoomTitleValue(room);
    if (existingTitle && existingTitle !== SUPPORT_ROOM_TITLE) {
        return existingTitle;
    }

    return SUPPORT_ROOM_TITLE;
};
