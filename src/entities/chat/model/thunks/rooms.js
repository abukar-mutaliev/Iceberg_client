import { createAsyncThunk } from '@reduxjs/toolkit';
import ChatApi from '@entities/chat/api/chatApi';
import { userApi } from '@entities/user/@x/chat';
import { chatCacheService } from '../../lib/chatCacheService';
import { isEssentialListRoom } from '../../lib/isEssentialListRoom';
import { enrichStopChatMessageFromStore } from '../../lib/enrichStopChatMessageFromStore';
import {
  needsLastMessageHydration,
  mergeChatMessagePayload,
  prioritizeRoomsForLastMessageHydration,
} from '../../lib/mergeChatMessage';

const chatSliceActions = () => require('../slice');

const LAST_MESSAGE_PREFETCH_CONCURRENCY = 3;
const LAST_MESSAGE_PREFETCH_MAX = 24;

const runInConcurrentBatches = async (items, concurrency, fn) => {
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    await Promise.allSettled(batch.map(fn));
  }
};

export const fetchRooms = createAsyncThunk(
    'chat/fetchRooms',
    async ({ page = 1, limit = 100, forceRefresh = false } = {}, { rejectWithValue, dispatch, getState }) => {
        try {
            // Проверяем авторизацию перед загрузкой
            const state = getState();
            const isAuthenticated = state.auth?.isAuthenticated;
            const currentUserId = state.auth?.user?.id;
            const accessToken = state.auth?.tokens?.accessToken;
            
            if (!isAuthenticated || !currentUserId || !accessToken) {
                return rejectWithValue('Требуется авторизация для просмотра чатов');
            }
            
            const res = await ChatApi.getRooms({ page, limit });
            const root = (res && res.data) ? res.data : {};
            const dataNode = root?.data ?? root ?? {};
            let roomsRaw = Array.isArray(dataNode)
                ? dataNode
                : (dataNode.rooms ?? dataNode.items ?? dataNode.data ?? []);
            if (!Array.isArray(roomsRaw)) roomsRaw = [];

        const rooms = roomsRaw.map((it) => {
          if (it && it.room && typeof it.room === 'object') {
            const room = { ...it.room };
            if (!room.product && it.product) room.product = it.product;
            // Добавляем lastMessage если оно есть в room
            if (!room.lastMessage && it.room.lastMessage) room.lastMessage = it.room.lastMessage;

            // Копируем счетчик непрочитанных из внешнего объекта
            if (it.unreadCount !== undefined) room.unreadCount = it.unreadCount;
            if (it.unread !== undefined) room.unread = it.unread;

            return room;
          }
          return it;
        }).filter(r => r && r.id);

        // lastMessage из /rooms часто урезан (STOP без content, IMAGE без attachments).
        // Полный снимок — только через GET .../messages?limit=1, батчами.
        if (page === 1 && rooms.length > 0) {
          const roomsToHydrate = [];
          const roomsWithCompletePreview = [];

          for (const room of rooms) {
            if (!room?.lastMessage?.id || needsLastMessageHydration(room.lastMessage)) {
              roomsToHydrate.push(room);
            } else {
              roomsWithCompletePreview.push(room);
            }
          }

          for (const room of roomsWithCompletePreview) {
            dispatch(chatSliceActions().receiveMessage({
              roomId: room.id,
              message: enrichStopChatMessageFromStore(room.lastMessage, getState()),
            }));
          }

          const targets = prioritizeRoomsForLastMessageHydration(roomsToHydrate)
            .slice(0, LAST_MESSAGE_PREFETCH_MAX);

          await runInConcurrentBatches(targets, LAST_MESSAGE_PREFETCH_CONCURRENCY, async (room) => {
            try {
              const messagesRes = await ChatApi.getMessages(
                room.id,
                { limit: 1 },
                { silentError: true }
              );
              const messagesData = messagesRes?.data?.data || messagesRes?.data || [];

              if (Array.isArray(messagesData) && messagesData.length > 0) {
                const hydrated = enrichStopChatMessageFromStore(messagesData[0], getState());
                const sameLastMessage = room.lastMessage?.id != null
                  && hydrated?.id != null
                  && String(room.lastMessage.id) === String(hydrated.id);
                if (sameLastMessage) {
                  room.lastMessage = mergeChatMessagePayload(room.lastMessage, hydrated);
                } else if (hydrated) {
                  const currentTime = room.lastMessage?.createdAt
                    ? new Date(room.lastMessage.createdAt).getTime()
                    : 0;
                  const hydratedTime = hydrated.createdAt
                    ? new Date(hydrated.createdAt).getTime()
                    : 0;
                  if (!room.lastMessage || hydratedTime >= currentTime) {
                    room.lastMessage = hydrated;
                  }
                }
                dispatch(chatSliceActions().receiveMessage({
                  roomId: room.id,
                  message: hydrated,
                }));
              }
            } catch {
              // Фоновая подгрузка превью — не критична для UX
            }
          });
        }

        const pagination = root?.pagination ?? dataNode?.pagination ?? dataNode?.meta ?? null;

        if (page === 1) {
          try {
            const cachedRooms = await chatCacheService.getRooms();
            const essentialCached = (cachedRooms || []).filter(isEssentialListRoom);
            const mergedForCache = [];
            const seenIds = new Set();
            for (const room of [...(rooms || []), ...essentialCached]) {
              if (!room?.id || seenIds.has(room.id)) continue;
              seenIds.add(room.id);
              mergedForCache.push(room);
            }
            await chatCacheService.saveRooms(mergedForCache);
          } catch {}
        }

        return { rooms, page, hasMore: pagination ? !!(pagination.hasMore ?? pagination.has_next) : (Array.isArray(rooms) && rooms.length >= limit) };
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка загрузки чатов');
      }
    }
);

export const fetchRoom = createAsyncThunk(
    'chat/fetchRoom',
    async (roomId, { rejectWithValue, getState }) => {
      const normalizedRoomId = roomId != null && roomId !== '' ? String(roomId) : null;
      if (!normalizedRoomId || normalizedRoomId === 'undefined' || normalizedRoomId === 'null') {
        return rejectWithValue({
          message: 'roomId required',
          roomId,
          isNotFound: false,
        });
      }

      const { auth } = getState();
      if (!auth?.user?.id || !auth?.tokens?.accessToken) {
        return rejectWithValue({
          message: 'Требуется авторизация',
          roomId: normalizedRoomId,
          isNotFound: false,
        });
      }

      try {
        const res = await ChatApi.getRoom(normalizedRoomId);
        const root = (res && res.data) ? res.data : {};
        const node = root?.data ?? root ?? {};
        const room = node?.room ?? node ?? {};
        return { room };
      } catch (e) {
        // Проверяем, является ли ошибка 404 (комната не найдена/удалена)
        const isNotFound = e?.response?.status === 404 || e?.status === 404 || 
                          e?.message?.includes('не найдена') || 
                          e?.message?.includes('not found');
        return rejectWithValue({ 
          message: e.message || 'Ошибка загрузки комнаты',
          roomId: normalizedRoomId,
          isNotFound
        });
      }
    }
);

export const fetchRoomAvatar = createAsyncThunk(
    'chat/fetchRoomAvatar',
    async (roomId, { getState, rejectWithValue }) => {
      try {
        const state = getState();
        if (state?.chat?.avatarFetchAttemptedByRoomId?.[roomId]) {
          return rejectWithValue('already-attempted');
        }

        const room = state?.chat?.rooms?.byId?.[roomId]?.room || state?.chat?.rooms?.byId?.[roomId];
        const currentUserId = state?.auth?.user?.id;
        const participants = Array.isArray(room?.participants) ? room.participants : [];
        const other = currentUserId
            ? (participants.find(p => ((p?.userId ?? p?.user?.id)) !== currentUserId) || participants[0])
            : participants[0];
        const otherUserId = other?.userId ?? other?.user?.id ?? other?.id;

        if (!otherUserId) {
          return rejectWithValue('Нет собеседника для комнаты');
        }

        const res = await userApi.getUserById(otherUserId);
        const root = res?.data?.data || res?.data || {};
        const user = root?.user || root;
        const avatar = user?.avatar || user?.image || user?.profile?.avatar || null;
        return { roomId, user, avatar };
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка загрузки аватара собеседника');
      }
    }
);


export const createRoom = createAsyncThunk(
    'chat/createRoom',
    async (formData, { rejectWithValue }) => {
      try {
        const res = await ChatApi.createRoom(formData);
        // Исправляем извлечение комнаты из ответа сервера
        return res?.data?.data?.room || res?.data?.room || res?.data?.data || res?.data;
      } catch (e) {
        // Извлекаем сообщение об ошибке из ответа сервера
        const errorMessage = e?.response?.data?.message || 
                            e?.response?.data?.error || 
                            e?.message || 
                            'Ошибка создания комнаты';
        return rejectWithValue(errorMessage);
      }
    }
);

export const updateRoom = createAsyncThunk(
    'chat/updateRoom',
    async ({ roomId, formData }, { rejectWithValue }) => {
      try {
        const res = await ChatApi.updateRoom(roomId, formData);
        // Исправляем извлечение комнаты из ответа сервера
        return res?.data?.data?.room || res?.data?.room || res?.data?.data || res?.data;
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка обновления комнаты');
      }
    }
);

export const toggleGlobalPin = createAsyncThunk(
    'chat/toggleGlobalPin',
    async ({ roomId, isPinned }, { rejectWithValue }) => {
      try {
        const res = await ChatApi.toggleGlobalPin(roomId, isPinned);
        return res?.data?.data?.room || res?.data?.room || res?.data?.data || res?.data;
      } catch (e) {
        const errorMessage = e?.response?.data?.message ||
                            e?.response?.data?.error ||
                            e?.message ||
                            'Ошибка закрепления канала';
        return rejectWithValue(errorMessage);
      }
    }
);

export const addMembers = createAsyncThunk(
    'chat/addMembers',
    async ({ roomId, userIds, makeAdmins = [] }, { rejectWithValue }) => {
      try {
        const res = await ChatApi.addMembers(roomId, { userIds, makeAdmins });
        return res?.data?.data || { roomId, userIds, makeAdmins };
      } catch (e) {
        // Извлекаем сообщение об ошибке из ответа сервера
        const errorMessage = e?.response?.data?.message || 
                            e?.response?.data?.error || 
                            e?.message || 
                            'Ошибка добавления участников';
        return rejectWithValue(errorMessage);
      }
    }
);

export const removeMember = createAsyncThunk(
    'chat/removeMember',
    async ({ roomId, userId }, { rejectWithValue }) => {
      try {
        const res = await ChatApi.removeMember(roomId, userId);
        return res?.data?.data || { roomId, userId };
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка удаления участника');
      }
    }
);

export const removeMembers = createAsyncThunk(
	'chat/removeMembers',
	async ({ roomId, userIds }, { rejectWithValue }) => {
		try {
			const res = await ChatApi.removeMembers(roomId, { userIds });
			return res?.data?.data || { roomId, userIds };
		} catch (e) {
			return rejectWithValue(e.message || 'Ошибка удаления участников');
		}
	}
);

export const deleteRoom = createAsyncThunk(
    'chat/deleteRoom',
    async ({ roomId }, { rejectWithValue }) => {
      try {
        const res = await ChatApi.deleteRoom(roomId);
        return { roomId, ...(res?.data?.data || res?.data || {}) };
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка удаления чата');
      }
    }
);

export const leaveRoom = createAsyncThunk(
    'chat/leaveRoom',
    async ({ roomId, deleteMessages = false }, { rejectWithValue }) => {
      try {
        const res = await ChatApi.leaveRoom(roomId, { deleteMessages });
        return { roomId, deleteMessages, ...(res?.data?.data || res?.data || {}) };
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка выхода из группы');
      }
    }
);
