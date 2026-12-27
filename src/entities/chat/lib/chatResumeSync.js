import { fetchMessages, fetchRooms, resumePendingVideoUploads } from '../model/slice';

const DEDUPE_MS = 2000;
let lastRunAt = 0;

export const scheduleChatResumeSync = (dispatch, getState) => {
    if (typeof dispatch !== 'function' || typeof getState !== 'function') return;

    const now = Date.now();
    if (now - lastRunAt < DEDUPE_MS) return;
    lastRunAt = now;

    dispatch(fetchRooms({ page: 1, limit: 100, forceRefresh: true }));
    dispatch(resumePendingVideoUploads());

    const roomId = getState()?.chat?.activeRoomId;
    if (roomId) {
        dispatch(fetchMessages({ roomId, limit: 100 }));
    }
};
