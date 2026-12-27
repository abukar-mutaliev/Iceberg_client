import { createSlice } from '@reduxjs/toolkit';
import { chatCacheService } from '../lib/chatCacheService';
import { resolveStopDistrictId } from '../lib/resolveStopDistrictId';
import { isEssentialListRoom } from '../lib/isEssentialListRoom';
import {
  needsLastMessageHydration,
  mergeChatMessagePayload,
} from '../lib/mergeChatMessage';
import { isTemporaryMessageId } from './messageState';
import {
  loadRoomsCache,
  loadRoomMessagesCache,
  syncChatData,
  preloadRoomMedia,
} from './thunks/cache';
import {
  fetchRooms,
  fetchRoom,
  fetchRoomAvatar,
  createRoom,
  updateRoom,
  toggleGlobalPin,
  addMembers,
  removeMember,
  removeMembers,
  deleteRoom,
  leaveRoom,
} from './thunks/rooms';
import {
  fetchMessages,
  deleteMessage,
  hideMessage,
  markAsRead,
  addReaction,
  removeReaction,
} from './thunks/messages';
import {
  sendVoice,
  sendText,
  sendPoll,
  sendImages,
  sendProduct,
  sendStop,
  sendWarehouse,
  sendContact,
  sendVideo,
  resumePendingVideoUploads,
} from './thunks/send';

const initialState = {
  rooms: {
    ids: [],
    byId: {},
    loading: false,
    error: null,
    page: 1,
    hasMore: true,
  },
  messages: {},
  unreadByRoomId: {},
  lastMarkedReadAtByRoomId: {},
  // Время последней загрузки комнат - используется для предотвращения дублирования счетчиков
  lastRoomsFetchTime: null,
  typingByRoomId: {}, // { [roomId]: { [userId]: { type: 'text' | 'voice', timestamp: number } } }
  lastActivityTypeByRoomId: {}, // { [roomId]: { [userId]: 'text' | 'voice' } } - последний известный тип активности
  activeRoomId: null,
  avatarFetchAttemptedByRoomId: {},
  participants: {
    byUserId: {},
  },
  connection: {
    isConnected: false,
    transport: null,
    lastConnected: null,
    lastDisconnected: null,
    reconnectAttempts: 0,
  },
  // Список удаленных комнат для предотвращения повторной загрузки
  deletedRoomIds: [],
  // Удаление, которое пришло раньше серверного id (картинка ещё грузится).
  // Ключ — temporaryId оптимистичного сообщения.
  pendingDeletedTemporaryIds: {},
  // Уже удалённые серверные id. Ответ send* и повторная загрузка не должны
  // вернуть их в ленту, если HTTP-создание завершилось позже удаления.
  recentlyDeletedMessageIds: {},
  // Минутный тик для пересчёта истекших STOP-сообщений в селекторе
  timeTick: 0,
};

const upsertParticipant = (state, participant) => {
  if (!participant) return;
  const userId = participant?.userId ?? participant?.user?.id ?? participant?.id;
  if (!userId) return;

  const user = participant?.user || participant;
  const existing = state.participants.byUserId[userId] || {};

  const updatedUser = {
    ...existing,
    id: userId,
    name: user?.name || user?.profile?.name || user?.firstName || user?.profile?.firstName || user?.companyName || user?.profile?.companyName || existing.name,
    avatar: user?.avatar || user?.image || user?.profile?.avatar || existing.avatar,
    email: user?.email || existing.email,
    role: user?.role || existing.role,
    profile: user?.profile || existing.profile,
    ...user,
  };

  state.participants.byUserId[userId] = updatedUser;
};


const upsertRooms = (state, rooms) => {
  for (const room of rooms) {
    if (Array.isArray(room?.participants)) {
      for (const p of room.participants) {
        upsertParticipant(state, p);
      }
    }

    let nextRoom = room;
    const incomingLast = room?.lastMessage;
    if (incomingLast?.id) {
      const bucketMsg = state.messages[room.id]?.byId?.[incomingLast.id];
      const existingLast = state.rooms.byId[room.id]?.lastMessage;
      const hydratedIncoming = mergeChatMessagePayload(bucketMsg, incomingLast);
      const existingId = existingLast?.id != null ? String(existingLast.id) : null;
      const incomingId = hydratedIncoming?.id != null ? String(hydratedIncoming.id) : null;
      let nextLast = hydratedIncoming;

      if (existingId && incomingId && existingId !== incomingId) {
        const existingTime = existingLast?.createdAt ? new Date(existingLast.createdAt).getTime() : 0;
        const incomingTime = hydratedIncoming?.createdAt ? new Date(hydratedIncoming.createdAt).getTime() : 0;
        nextLast = incomingTime >= existingTime ? hydratedIncoming : existingLast;
      } else {
        nextLast = mergeChatMessagePayload(existingLast, hydratedIncoming);
      }

      nextRoom = {
        ...room,
        lastMessage: nextLast,
      };
    }

    state.rooms.byId[room.id] = { ...(state.rooms.byId[room.id] || {}), ...nextRoom };
    if (!state.rooms.ids.includes(room.id)) state.rooms.ids.push(room.id);
  }

  state.rooms.ids.sort((a, b) => {
    const ra = state.rooms.byId[a];
    const rb = state.rooms.byId[b];
    const ta = (ra?.updatedAt || ra?.lastMessage?.createdAt || 0);
    const tb = (rb?.updatedAt || rb?.lastMessage?.createdAt || 0);
    return new Date(tb) - new Date(ta);
  });
};

const ensureRoomBucket = (state, roomId) => {
  if (!state.messages[roomId]) {
    state.messages[roomId] = {
      ids: [],
      byId: {},
      loading: false,
      error: null,
      cursorId: null,
      hasMore: true,
    };
  }
};

const PENDING_DELETE_TTL_MS = 2 * 60 * 1000;


const ensureDeleteGuards = (state) => {
  if (!state.pendingDeletedTemporaryIds) state.pendingDeletedTemporaryIds = {};
  if (!state.recentlyDeletedMessageIds) state.recentlyDeletedMessageIds = {};
};

const pruneDeleteGuards = (state) => {
  ensureDeleteGuards(state);
  const now = Date.now();
  Object.entries(state.pendingDeletedTemporaryIds).forEach(([key, value]) => {
    if (!value?.at || now - value.at > PENDING_DELETE_TTL_MS) {
      delete state.pendingDeletedTemporaryIds[key];
    }
  });
  Object.entries(state.recentlyDeletedMessageIds).forEach(([key, at]) => {
    if (!at || now - at > PENDING_DELETE_TTL_MS) {
      delete state.recentlyDeletedMessageIds[key];
    }
  });
};

const rememberDeletedMessage = (state, { temporaryId, messageId, roomId, forAll = true, currentUserId = null }) => {
  pruneDeleteGuards(state);
  if (temporaryId) {
    state.pendingDeletedTemporaryIds[temporaryId] = {
      roomId: roomId ?? null,
      forAll: !!forAll,
      currentUserId,
      at: Date.now(),
    };
  }
  if (messageId != null && !isTemporaryMessageId(messageId)) {
    state.recentlyDeletedMessageIds[String(messageId)] = Date.now();
  }
};

const isIncomingMessageSuppressed = (state, message) => {
  if (!message) return false;
  pruneDeleteGuards(state);
  const temporaryId = message.temporaryId || (isTemporaryMessageId(message.id) ? message.id : null);
  if (temporaryId && state.pendingDeletedTemporaryIds?.[temporaryId]) return true;
  if (message.id != null && !isTemporaryMessageId(message.id) && state.recentlyDeletedMessageIds?.[String(message.id)]) {
    return true;
  }
  return false;
};

const findOptimisticOutgoingMessage = (bucket, message) => {
  if (!bucket?.ids?.length || !message) return null;

  const temporaryId = message.temporaryId;
  if (temporaryId) {
    for (const id of bucket.ids) {
      const msg = bucket.byId[id];
      if (!msg?.isOptimistic) continue;
      if (
        msg.temporaryId === temporaryId ||
        String(msg.id) === String(temporaryId) ||
        String(id) === String(temporaryId)
      ) {
        return { id, msg };
      }
    }
    // Если сервер прислал temporaryId, не угадываем совпадение по времени:
    // иначе можно подтвердить соседнее ещё не ушедшее сообщение.
    return null;
  }

  const messageTime = message.createdAt ? new Date(message.createdAt).getTime() : Date.now();
  for (const id of bucket.ids) {
    const msg = bucket.byId[id];
    if (!msg?.isOptimistic || msg.type !== message.type) continue;

    if (message.type === 'TEXT' && msg.content === message.content) {
      return { id, msg };
    }

    if (message.type === 'POLL') {
      const optimisticQuestion = msg.poll?.question || msg.content;
      const incomingQuestion = message.poll?.question || message.content;
      if (optimisticQuestion && incomingQuestion && optimisticQuestion === incomingQuestion) {
        return { id, msg };
      }
    }

    if (message.type === 'CONTACT') {
      const optimisticContactId = msg.contactUserId || msg.contact?.userId;
      const incomingContactId = message.contactUserId || message.contact?.userId;
      if (optimisticContactId && incomingContactId && String(optimisticContactId) === String(incomingContactId)) {
        return { id, msg };
      }
    }

    const msgTime = new Date(msg.createdAt || msg.timestamp || 0).getTime();
    if (Number.isFinite(msgTime) && Math.abs(messageTime - msgTime) < 15000) {
      return { id, msg };
    }
  }

  return null;
};

const confirmOptimisticOutgoingMessage = (state, roomId, bucket, optimisticId, optimisticMessage, message) => {
  const isLocalMediaMessage = ['VOICE', 'VIDEO', 'VIDEO_NOTE'].includes(message.type)
    || ['VOICE', 'VIDEO', 'VIDEO_NOTE'].includes(optimisticMessage.type);
  const shouldPreserveAttachments = isLocalMediaMessage
    && optimisticMessage.attachments?.length > 0
    && (!message.attachments || message.attachments.length === 0);

  delete bucket.byId[optimisticId];
  const tempIndex = bucket.ids.indexOf(optimisticId);
  if (tempIndex >= 0) {
    bucket.ids.splice(tempIndex, 1);
  }

  bucket.byId[message.id] = {
    ...optimisticMessage,
    ...message,
    attachments: shouldPreserveAttachments
      ? optimisticMessage.attachments
      : (message.attachments?.length > 0 ? message.attachments : (optimisticMessage.attachments || [])),
    temporaryId: optimisticMessage.temporaryId || message.temporaryId || null,
    isOptimistic: false,
    status: message.status || 'SENT',
  };

  if (!bucket.ids.includes(message.id)) {
    if (tempIndex >= 0) {
      bucket.ids.splice(tempIndex, 0, message.id);
    } else {
      bucket.ids.push(message.id);
    }
  }

  bucket.ids = [...new Set(bucket.ids)];
  bucket.ids.sort((a, b) => {
    const ma = bucket.byId[a];
    const mb = bucket.byId[b];
    const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
    const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
    return mbTime - maTime;
  });

  const createdAt = message?.createdAt || optimisticMessage?.createdAt || new Date().toISOString();
  upsertRooms(state, [{
    id: roomId,
    updatedAt: createdAt,
    lastMessage: bucket.byId[message.id],
  }]);
  updateMessageCache(roomId, bucket);
};

const messageMatchesIdentity = (key, message, { messageId, temporaryId }) => {
  const keyStr = key != null ? String(key) : '';
  const idStr = message?.id != null ? String(message.id) : '';
  const tempStr = message?.temporaryId != null ? String(message.temporaryId) : '';
  const targetId = messageId != null ? String(messageId) : '';
  const targetTemp = temporaryId != null ? String(temporaryId) : '';
  if (targetId && (keyStr === targetId || idStr === targetId || tempStr === targetId)) return true;
  if (targetTemp && (keyStr === targetTemp || idStr === targetTemp || tempStr === targetTemp)) return true;
  return false;
};

const removeMatchingMessages = (state, roomId, identity) => {
  const bucket = state.messages?.[roomId];
  if (!bucket) return;
  Object.keys(bucket.byId).forEach((key) => {
    if (messageMatchesIdentity(key, bucket.byId[key], identity)) {
      delete bucket.byId[key];
    }
  });
  bucket.ids = bucket.ids.filter((key) => bucket.byId[key] && !messageMatchesIdentity(key, bucket.byId[key], identity));

  const room = state.rooms.byId?.[roomId];
  if (room?.lastMessage && messageMatchesIdentity(room.lastMessage.id, room.lastMessage, identity)) {
    const remaining = bucket.ids
      .map((id) => bucket.byId[id])
      .filter(Boolean)
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    if (remaining.length > 0) {
      room.lastMessage = remaining[0];
      room.updatedAt = remaining[0].createdAt || room.updatedAt;
    } else {
      delete room.lastMessage;
    }
  }
};

const dropSuppressedOutgoingMessage = (state, { message, temporaryId, roomId, suppressedBecauseDeleted }) => {
  const identity = {
    id: message?.id,
    temporaryId: temporaryId || message?.temporaryId || null,
  };
  const suppressed = !!suppressedBecauseDeleted || isIncomingMessageSuppressed(state, identity);
  if (!suppressed) return false;

  rememberDeletedMessage(state, {
    temporaryId: identity.temporaryId,
    messageId: message?.id,
    roomId,
    forAll: true,
  });
  if (roomId) {
    removeMatchingMessages(state, roomId, {
      messageId: message?.id,
      temporaryId: identity.temporaryId,
    });
    if (state.messages[roomId]) {
      updateMessageCache(roomId, state.messages[roomId]);
    }
  }
  return true;
};


const upsertMessagesDesc = (bucket, messages, guardState = null) => {
  if (!messages || !Array.isArray(messages)) return;
  
  // Дедупликация входных сообщений по ID (только реальные ID, не temporaryId)
  const uniqueMessages = [];
  const seenIds = new Set();
  for (const msg of messages) {
    // Используем только реальный ID, игнорируем временные сообщения без ID
    const msgId = msg?.id;
    if (!msgId) {
      // Пропускаем сообщения без ID (только с temporaryId)
      continue;
    }
    if (guardState && isIncomingMessageSuppressed(guardState, msg)) {
      continue;
    }
    if (seenIds.has(msgId)) continue;
    seenIds.add(msgId);
    uniqueMessages.push(msg);
  }
  
  for (const msg of uniqueMessages) {
    // Убеждаемся, что у сообщения есть createdAt
    if (!msg.createdAt) {
      msg.createdAt = new Date().toISOString();
    }
    // Инициализируем reactions как пустой массив если отсутствует
    if (!msg.reactions) {
      msg.reactions = [];
    }
    
    // Если это сообщение с реальным ID заменяет временное, удаляем временное
    if (msg.temporaryId && bucket.byId[msg.temporaryId]) {
      delete bucket.byId[msg.temporaryId];
      const tempIndex = bucket.ids.indexOf(msg.temporaryId);
      if (tempIndex >= 0) {
        bucket.ids.splice(tempIndex, 1);
      }
    }
    
    // Обновляем сообщение (слияние с существующим если есть)
    bucket.byId[msg.id] = { ...(bucket.byId[msg.id] || {}), ...msg };
    if (!bucket.ids.includes(msg.id)) bucket.ids.push(msg.id);
  }

  // Дедупликация bucket.ids перед сортировкой
  const uniqueIds = [...new Set(bucket.ids)];
  bucket.ids = uniqueIds;
  
  // Удаляем ID которые ссылаются на временные сообщения без ID
  bucket.ids = bucket.ids.filter(id => {
    const msg = bucket.byId[id];
    return msg && msg.id === id; // Оставляем только если ключ совпадает с msg.id
  });

  bucket.ids.sort((a, b) => {
    const ma = bucket.byId[a];
    const mb = bucket.byId[b];
    const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
    const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
    return mbTime - maTime;
  });
};

const getParticipantDisplayName = (participant) => {
  if (!participant) return undefined;
  return (
      participant.companyName ||
      participant.name ||
      participant.firstName ||
      participant.user?.companyName ||
      participant.user?.name ||
      participant.user?.firstName
  );
};

const getParticipantAvatar = (participant) => {
  if (!participant) return null;
  return (
      participant.avatar ||
      participant.image ||
      participant.user?.avatar ||
      participant.user?.image ||
      null
  );
};

const enrichMessageWithSender = (message, room) => {
  if (!room || message?.sender) return message;
  const senderId = message?.senderId;
  const participants = Array.isArray(room.participants) ? room.participants : [];
  const matched = participants.find(
      (p) => (p?.id ?? p?.userId ?? p?.user?.id) === senderId
  );
  if (!matched) return message;
  const sender = {
    id: senderId,
    name: getParticipantDisplayName(matched),
    avatar: getParticipantAvatar(matched),
  };
  return { ...message, sender };
};

// Обновленная функция кэширования с использованием ChatCacheService
// Важно: делаем глубокую копию СРАЗУ для избежания ошибки "Proxy handler is null"
// Debounce для предотвращения частых записей — один общий flush для всех комнат
let globalCacheFlushTimer = null;
let pendingCacheUpdates = {};

const flushPendingCacheUpdates = async () => {
  globalCacheFlushTimer = null;
  const snapshot = pendingCacheUpdates;
  pendingCacheUpdates = {};

  for (const [roomId, messagesToSave] of Object.entries(snapshot)) {
    if (!messagesToSave?.length) continue;

    try {
      await chatCacheService.saveMessages(roomId, messagesToSave);

      const recentMessages = messagesToSave.slice(0, 20);
      recentMessages.forEach((msg) => {
        if (msg.attachments?.length > 0) {
          msg.attachments.forEach((att) => {
            if (att.path) {
              if (att.type === 'VOICE') {
                chatCacheService.cacheAudio(att.path).catch(() => {});
              } else if (att.type === 'IMAGE') {
                chatCacheService.cacheImage(att.path).catch(() => {});
              }
            }
          });
        }
      });
    } catch (e) {
      if (__DEV__) {
        console.warn('updateMessageCache: Failed to save:', e?.message);
      }
    }
  }
};

const scheduleCacheFlush = () => {
  if (globalCacheFlushTimer) {
    clearTimeout(globalCacheFlushTimer);
  }
  globalCacheFlushTimer = setTimeout(flushPendingCacheUpdates, 500);
};

const updateMessageCache = (roomId, bucket) => {
  // КРИТИЧНО: Создаем копию данных СРАЗУ, пока Proxy еще валиден
  // Не делаем это внутри setTimeout, так как к тому времени Proxy может быть уже null
  try {
    const messagesToCache = bucket.ids.map(id => {
      const msg = bucket.byId[id];
      if (!msg) return null;
      
      // Пропускаем временные сообщения
      // Временные сообщения имеют temporaryId в качестве ключа или ID в виде строки "temp_..."
      const msgId = msg.id;
      if (!msgId) {
        // Нет ID - временное сообщение
        return null;
      }
      if (typeof msgId === 'string' && msgId.startsWith('temp_')) {
        // ID начинается с "temp_" - временное сообщение
        return null;
      }
      if (msgId === id && typeof id === 'string' && id.startsWith('temp_')) {
        // Ключ - временный ID - временное сообщение
        return null;
      }
      
      // Делаем копию через JSON для полного отделения от Proxy
      try {
        return JSON.parse(JSON.stringify(msg));
      } catch {
        return null;
      }
    }).filter(Boolean);
    
    if (messagesToCache.length === 0) return;
    
    // Сохраняем данные для последующей пакетной записи
    pendingCacheUpdates[roomId] = messagesToCache;
  } catch (e) {
    // Ошибка создания копии - игнорируем
    console.warn('updateMessageCache: Failed to create copy:', e?.message);
    return;
  }

  scheduleCacheFlush();
};

export {
  loadRoomsCache,
  loadRoomMessagesCache,
  syncChatData,
  preloadRoomMedia,
  fetchRooms,
  fetchRoom,
  fetchRoomAvatar,
  createRoom,
  updateRoom,
  toggleGlobalPin,
  addMembers,
  removeMember,
  removeMembers,
  deleteRoom,
  leaveRoom,
  fetchMessages,
  deleteMessage,
  hideMessage,
  markAsRead,
  addReaction,
  removeReaction,
  sendVoice,
  sendText,
  sendPoll,
  sendImages,
  sendProduct,
  sendStop,
  sendWarehouse,
  sendContact,
  sendVideo,
  resumePendingVideoUploads,
};

const chatSlice = createSlice({
  name: 'chat',
  initialState,
  reducers: {
    stopRoomsPagination(state) {
      state.rooms.loading = false;
      state.rooms.hasMore = false;
    },
    setActiveRoom(state, action) {
      const prevRoomId = state.activeRoomId != null ? Number(state.activeRoomId) : null;
      const nextRoomId = action.payload != null && action.payload !== ''
        ? Number(action.payload)
        : null;

      state.activeRoomId = action.payload || null;

      if (prevRoomId && !nextRoomId) {
        state.unreadByRoomId[prevRoomId] = 0;
        if (!state.lastMarkedReadAtByRoomId) {
          state.lastMarkedReadAtByRoomId = {};
        }
        state.lastMarkedReadAtByRoomId[prevRoomId] = Date.now();
      }
    },
    tickTime(state) {
      state.timeTick = Date.now();
    },
    setTyping(state, action) {
      const { roomId, userIds } = action.payload || {};
      if (!state.typingByRoomId[roomId]) {
        state.typingByRoomId[roomId] = {};
      }

      // Очищаем старые записи
      Object.keys(state.typingByRoomId[roomId]).forEach(userId => {
        if (!userIds || !userIds.includes(userId)) {
          delete state.typingByRoomId[roomId][userId];
        }
      });

      // Добавляем новые записи (по умолчанию тип 'text')
      if (Array.isArray(userIds)) {
        userIds.forEach(userId => {
          if (!state.typingByRoomId[roomId][userId]) {
            state.typingByRoomId[roomId][userId] = {
              type: 'text',
              timestamp: Date.now()
            };
          }
        });
      }
    },

    setTypingActivity(state, action) {
      const { roomId, userId, type } = action.payload || {};

      // Приведем к строкам для консистентности
      const roomKey = String(roomId);
      const userKey = String(userId);

      if (!roomKey || !userKey) return;

      // Инициализируем объект комнаты если его нет
      if (!state.typingByRoomId) {
        state.typingByRoomId = {};
      }

      if (!state.typingByRoomId[roomKey]) {
        state.typingByRoomId[roomKey] = {};
      }

      if (type) {
        // Добавляем активность
        state.typingByRoomId[roomKey][userKey] = {
          type,
          timestamp: Date.now()
        };
      } else {
        // Удаляем активность
        if (state.typingByRoomId[roomKey][userKey]) {
          delete state.typingByRoomId[roomKey][userKey];
        }
      }
    },
    setLastActivityType(state, action) {
      const { roomId, userId, type } = action.payload || {};
      const roomKey = String(roomId);
      const userKey = String(userId);

      if (!roomKey || !userKey) return;

      // Инициализируем объект комнаты если его нет
      if (!state.lastActivityTypeByRoomId) {
        state.lastActivityTypeByRoomId = {};
      }

      if (!state.lastActivityTypeByRoomId[roomKey]) {
        state.lastActivityTypeByRoomId[roomKey] = {};
      }

      if (type) {
        // Сохраняем последний тип активности
        state.lastActivityTypeByRoomId[roomKey][userKey] = type;
      } else {
        // Удаляем последний тип активности
        if (state.lastActivityTypeByRoomId[roomKey][userKey]) {
          delete state.lastActivityTypeByRoomId[roomKey][userKey];
        }
      }
    },
    // Добавляем optimistic сообщение немедленно в UI
    addOptimisticMessage(state, action) {
      const { roomId, message } = action.payload;
      if (!roomId || !message) return;
      
      ensureRoomBucket(state, roomId);
      
      // Добавляем сообщение с флагом isOptimistic для отслеживания статуса
      const optimisticMessage = {
        ...message,
        isOptimistic: true,
        status: 'SENDING',
        createdAt: new Date().toISOString(),
      };
      
      upsertMessagesDesc(state.messages[roomId], [optimisticMessage], state);
      
      // Обновляем lastMessage комнаты
      const roomUpdate = { 
        id: roomId, 
        updatedAt: optimisticMessage?.createdAt || new Date().toISOString(), 
        lastMessage: optimisticMessage 
      };
      upsertRooms(state, [roomUpdate]);
      
      // Обновляем кэш
      updateMessageCache(roomId, state.messages[roomId]);
    },
    // Обновляем счётчик попыток отправки
    updateMessageRetryCount(state, action) {
      const { temporaryId, retryCount, maxRetries } = action.payload;
      if (!temporaryId) return;
      
      Object.keys(state.messages).forEach(roomId => {
        const bucket = state.messages[roomId];
        if (!bucket) return;
        
        Object.keys(bucket.byId).forEach(messageId => {
          const message = bucket.byId[messageId];
          if (message?.temporaryId === temporaryId) {
            message.retryCount = retryCount;
            message.maxRetries = maxRetries;
            message.status = 'SENDING';
          }
        });
      });
    },
    updateVideoUploadProgress(state, action) {
      const { temporaryId, progress } = action.payload || {};
      if (!temporaryId) return;

      const nextProgress = Math.max(0, Math.min(1, Number(progress) || 0));
      Object.keys(state.messages).forEach((roomId) => {
        const bucket = state.messages[roomId];
        if (!bucket) return;

        Object.keys(bucket.byId).forEach((messageId) => {
          const message = bucket.byId[messageId];
          if (message?.temporaryId === temporaryId) {
            message.uploadProgress = nextProgress;
            message.status = 'SENDING';
          }
        });
      });
    },
    // Отмена отправки сообщения
    cancelFailedMessage(state, action) {
      const { temporaryId, roomId } = action.payload;
      if (!temporaryId || !roomId) return;

      rememberDeletedMessage(state, { temporaryId, roomId, forAll: true });
      
      const bucket = state.messages[roomId];
      if (!bucket) return;
      
      // Удаляем сообщение из хранилища
      Object.keys(bucket.byId).forEach(messageId => {
        const message = bucket.byId[messageId];
        if (message?.temporaryId === temporaryId) {
          delete bucket.byId[messageId];
          const index = bucket.ids.indexOf(messageId);
          if (index >= 0) {
            bucket.ids.splice(index, 1);
          }
          
          // Обновляем lastMessage если это было последнее сообщение
          if (state.rooms.byId[roomId]?.lastMessage?.temporaryId === temporaryId ||
              state.rooms.byId[roomId]?.lastMessage?.id === messageId) {
            // Находим новое последнее сообщение
            const lastMessageId = bucket.ids[bucket.ids.length - 1];
            const newLastMessage = lastMessageId ? bucket.byId[lastMessageId] : null;
            
            if (newLastMessage) {
              state.rooms.byId[roomId].lastMessage = newLastMessage;
            }
          }
          
          updateMessageCache(roomId, bucket);
        }
      });
    },
    // Помечаем сообщение как ошибочное при неудачной отправке
    markOptimisticMessageFailed(state, action) {
      const { temporaryId, error, retryCount = 0, isRetryable = false } = action.payload;
      if (!temporaryId) return;
      
      // Ищем сообщение во всех комнатах
      Object.keys(state.messages).forEach(roomId => {
        const bucket = state.messages[roomId];
        if (!bucket) return;
        
        Object.keys(bucket.byId).forEach(messageId => {
          const message = bucket.byId[messageId];
          if (message?.temporaryId === temporaryId) {
            message.status = 'FAILED';
            message.error = error;
            message.retryCount = retryCount;
            message.isRetryable = isRetryable;
            message.error = error;
            updateMessageCache(roomId, bucket);
          }
        });
      });
    },
    // Обновляем оптимистичное сообщение данными с сервера
    updateOptimisticMessage(state, action) {
      const { roomId, temporaryId, newMessage } = action.payload;
      if (!roomId || !temporaryId || !newMessage) {
        if (__DEV__) {
          console.warn('⚠️ updateOptimisticMessage: Missing required parameters', {
            hasRoomId: !!roomId,
            hasTemporaryId: !!temporaryId,
            hasNewMessage: !!newMessage
          });
        }
        return;
      }
      
      // Убеждаемся, что у сообщения есть обязательные поля
      if (!newMessage.id) {
        if (__DEV__) {
          console.warn('⚠️ updateOptimisticMessage: newMessage missing id', { newMessage });
        }
        return;
      }
      
      if (!newMessage.createdAt) {
        newMessage.createdAt = new Date().toISOString();
      }
      
      const bucket = state.messages[roomId];
      if (!bucket) return;
      
      // ✅ Ищем сообщение по temporaryId - оно может быть как ключом, так и полем
      let foundMessageKey = null;
      
      // Сначала проверяем, есть ли сообщение с ключом === temporaryId
      if (bucket.byId[temporaryId]) {
        foundMessageKey = temporaryId;
      } else {
        // Если нет, ищем по полю temporaryId
        for (const messageId of Object.keys(bucket.byId)) {
          const msg = bucket.byId[messageId];
          if (msg?.temporaryId === temporaryId) {
            foundMessageKey = messageId;
            break;
          }
        }
      }
      
      if (!foundMessageKey) {
        // Сообщение не найдено, возможно уже было обновлено
        if (__DEV__) {
          console.warn('⚠️ updateOptimisticMessage: Temporary message not found', { 
            temporaryId, 
            roomId,
            availableKeys: Object.keys(bucket.byId).slice(0, 5) 
          });
        }
        return;
      }
      
      // Проверяем, не существует ли уже серверное сообщение
      if (bucket.byId[newMessage.id]) {
        const existingServerMessage = bucket.byId[newMessage.id];
        const oldMessage = bucket.byId[foundMessageKey];
        
        // Для голосовых сообщений всегда сохраняем attachments из временного сообщения,
        // так как сервер может не вернуть их в HTTP ответе (они придут через WebSocket позже)
        const isVoiceMessage = newMessage.type === 'VOICE' || oldMessage?.type === 'VOICE';
        const hasTemporaryAttachments = oldMessage?.attachments && oldMessage.attachments.length > 0;
        // Для голосовых сообщений всегда обновляем attachments, если временное сообщение их имеет
        const needsAttachments = isVoiceMessage && hasTemporaryAttachments &&
          (!existingServerMessage.attachments || existingServerMessage.attachments.length === 0);
        // Также проверяем, нужно ли обновить сообщение в списке
        const needsListUpdate = !bucket.ids.includes(newMessage.id);
        
        if (needsAttachments) {
          // Обновляем серверное сообщение данными из временного
          bucket.byId[newMessage.id] = {
            ...existingServerMessage,
            ...newMessage,
            attachments: oldMessage.attachments, // Сохраняем attachments из временного
            id: newMessage.id,
            // Сохраняем temporaryId для стабильности keyExtractor
            temporaryId: oldMessage?.temporaryId,
            isOptimistic: false,
            status: newMessage.status || 'SENT'
          };
          
          // Убеждаемся, что серверное сообщение есть в списке ids
          if (!bucket.ids.includes(newMessage.id)) {
            bucket.ids.push(newMessage.id);
          }
          
          // Обновляем lastMessage если нужно
          if (state.rooms.byId[roomId]?.lastMessage?.id === newMessage.id ||
              state.rooms.byId[roomId]?.lastMessage?.temporaryId === temporaryId) {
            const createdAt = newMessage?.createdAt || existingServerMessage?.createdAt || new Date().toISOString();
            const roomUpdate = { 
              id: roomId, 
              updatedAt: createdAt, 
              lastMessage: bucket.byId[newMessage.id]
            };
            upsertRooms(state, [roomUpdate]);
          }
          
          // Сортируем сообщения после обновления
          bucket.ids.sort((a, b) => {
            const ma = bucket.byId[a];
            const mb = bucket.byId[b];
            const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
            const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
            return mbTime - maTime;
          });
          
          updateMessageCache(roomId, bucket);
          
          if (__DEV__) {
            console.log('✅ updateOptimisticMessage: Updated server message with attachments from temporary', {
              temporaryId,
              serverId: newMessage.id,
              roomId,
              attachmentsCount: oldMessage.attachments?.length || 0
            });
          }
        } else {
          // Серверное сообщение уже есть, но нужно проверить attachments для голосовых
          // ВСЕГДА обновляем attachments для голосовых сообщений, если временное сообщение их имеет
          if (isVoiceMessage && hasTemporaryAttachments) {
            // Обновляем серверное сообщение attachments из временного
            bucket.byId[newMessage.id] = {
              ...existingServerMessage,
              ...newMessage,
              attachments: oldMessage.attachments, // ВСЕГДА используем attachments из временного
              temporaryId: oldMessage?.temporaryId, // Сохраняем для стабильности keyExtractor
              isOptimistic: false,
              status: newMessage.status || existingServerMessage.status || 'SENT'
            };
            
            if (__DEV__) {
              console.log('✅ updateOptimisticMessage: Updated server message attachments', {
                temporaryId,
                serverId: newMessage.id,
                roomId,
                attachmentsCount: oldMessage.attachments?.length || 0
              });
            }
          }
          
          // Убеждаемся, что серверное сообщение есть в списке
          if (!bucket.ids.includes(newMessage.id)) {
            bucket.ids.push(newMessage.id);
          }
          
          // Сортируем сообщения после обновления
          bucket.ids.sort((a, b) => {
            const ma = bucket.byId[a];
            const mb = bucket.byId[b];
            const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
            const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
            return mbTime - maTime;
          });
          
          // Обновляем lastMessage для голосовых сообщений
          const currentLastMessage = state.rooms.byId[roomId]?.lastMessage;
          const shouldUpdateLastMessage = isVoiceMessage && (
            !currentLastMessage || 
            currentLastMessage?.id === newMessage.id ||
            currentLastMessage?.temporaryId === temporaryId ||
            new Date(newMessage.createdAt || 0) >= new Date(currentLastMessage.createdAt || 0)
          );
          
          if (shouldUpdateLastMessage) {
            const createdAt = newMessage?.createdAt || existingServerMessage?.createdAt || new Date().toISOString();
            const roomUpdate = { 
              id: roomId, 
              updatedAt: createdAt, 
              lastMessage: bucket.byId[newMessage.id]
            };
            upsertRooms(state, [roomUpdate]);
            
            if (__DEV__) {
              console.log('✅ updateOptimisticMessage: Updated lastMessage for voice', {
                roomId,
                messageId: newMessage.id
              });
            }
          }
          
          if (__DEV__) {
            console.log('✅ updateOptimisticMessage: Removed duplicate temporary message', {
              temporaryId,
              serverId: newMessage.id,
              roomId,
              isInIds: bucket.ids.includes(newMessage.id),
              hasAttachments: !!bucket.byId[newMessage.id]?.attachments?.length,
              updatedAttachments: isVoiceMessage && hasTemporaryAttachments
            });
          }
        }
        
        // Удаляем временное сообщение
        delete bucket.byId[foundMessageKey];
        const tempIndex = bucket.ids.indexOf(foundMessageKey);
        if (tempIndex >= 0) {
          bucket.ids.splice(tempIndex, 1);
        }
        
        // КРИТИЧНО: Убеждаемся, что серверное сообщение есть в списке после удаления временного
        if (!bucket.ids.includes(newMessage.id)) {
          bucket.ids.push(newMessage.id);
          // Сортируем сообщения
          bucket.ids.sort((a, b) => {
            const ma = bucket.byId[a];
            const mb = bucket.byId[b];
            const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
            const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
            return mbTime - maTime;
          });
          
          if (__DEV__) {
            console.log('✅ updateOptimisticMessage: Added server message to ids after removing temporary', {
              messageId: newMessage.id,
              roomId,
              idsLength: bucket.ids.length
            });
          }
        }
        
        updateMessageCache(roomId, bucket);
        return;
      }
      
      const oldMessage = bucket.byId[foundMessageKey];
      
      // Для голосовых сообщений сохраняем attachments из временного сообщения,
      // если серверное сообщение не содержит attachments
      const shouldPreserveAttachments = newMessage.type === 'VOICE' && 
        (!newMessage.attachments || newMessage.attachments.length === 0) &&
        oldMessage.attachments && oldMessage.attachments.length > 0;
      
      const updatedMessage = {
        ...oldMessage,
        ...newMessage,
        id: newMessage.id,
        // Сохраняем attachments из временного сообщения, если серверное не содержит их
        attachments: shouldPreserveAttachments ? oldMessage.attachments : (newMessage.attachments || oldMessage.attachments),
        // Сохраняем temporaryId для стабильности keyExtractor в FlatList
        // Это позволит FlatList правильно обновить элемент при изменении ключа
        temporaryId: oldMessage.temporaryId,
        isOptimistic: false,
        status: newMessage.status || 'SENT'
      };
      
      if (__DEV__ && shouldPreserveAttachments) {
        console.log('✅ updateOptimisticMessage: Preserved attachments from temporary message', {
          temporaryId,
          newId: newMessage.id,
          attachmentsCount: oldMessage.attachments?.length || 0
        });
      }
      
      // ✅ Обновляем сообщение in-place для более плавного перехода
      // Если ключ изменился (temporaryId -> serverId), переносим данные
      if (foundMessageKey !== newMessage.id) {
        delete bucket.byId[foundMessageKey];
        bucket.byId[newMessage.id] = updatedMessage;
        
        // Заменяем ключ в массиве ids
        const tempIndex = bucket.ids.indexOf(foundMessageKey);
        if (tempIndex >= 0) {
          bucket.ids[tempIndex] = newMessage.id;
        } else {
          // Если временного сообщения не было в списке, добавляем серверное
          bucket.ids.push(newMessage.id);
        }
      } else {
        // Если ключ не изменился, просто обновляем данные
        bucket.byId[newMessage.id] = updatedMessage;
        // Убеждаемся, что сообщение есть в списке
        if (!bucket.ids.includes(newMessage.id)) {
          bucket.ids.push(newMessage.id);
        }
      }
      
      // КРИТИЧНО: Убеждаемся, что сообщение есть в списке ids
      if (!bucket.ids.includes(newMessage.id)) {
        bucket.ids.push(newMessage.id);
        if (__DEV__) {
          console.log('⚠️ updateOptimisticMessage: Message was not in ids, added it', {
            messageId: newMessage.id,
            roomId
          });
        }
      }
      
      // Сортируем сообщения после обновления
      bucket.ids.sort((a, b) => {
        const ma = bucket.byId[a];
        const mb = bucket.byId[b];
        const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
        const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
        return mbTime - maTime;
      });
      
      if (__DEV__) {
        console.log('✅ updateOptimisticMessage: Message updated in list', {
          temporaryId,
          newId: newMessage.id,
          roomId,
          isInIds: bucket.ids.includes(newMessage.id),
          idsLength: bucket.ids.length,
          hasAttachments: !!updatedMessage.attachments?.length,
          messageIndex: bucket.ids.indexOf(newMessage.id)
        });
      }
      
      // Обновляем lastMessage - всегда обновляем для голосовых сообщений или если это последнее сообщение
      const currentLastMessage = state.rooms.byId[roomId]?.lastMessage;
      const shouldUpdateLastMessage = 
        currentLastMessage?.temporaryId === temporaryId || 
        currentLastMessage?.id === foundMessageKey ||
        currentLastMessage?.id === newMessage.id ||
        (newMessage.type === 'VOICE' && (!currentLastMessage || 
          new Date(updatedMessage.createdAt || newMessage.createdAt || 0) >= 
          new Date(currentLastMessage.createdAt || 0)));
      
      if (shouldUpdateLastMessage) {
        const createdAt = updatedMessage?.createdAt || newMessage?.createdAt || oldMessage?.createdAt || new Date().toISOString();
        const roomUpdate = { 
          id: roomId, 
          updatedAt: createdAt, 
          lastMessage: updatedMessage 
        };
        upsertRooms(state, [roomUpdate]);
        
        if (__DEV__) {
          console.log('✅ updateOptimisticMessage: Updated lastMessage', {
            roomId,
            messageId: newMessage.id,
            messageType: newMessage.type,
            hasAttachments: !!updatedMessage.attachments?.length
          });
        }
      }
      
      updateMessageCache(roomId, bucket);
      
      if (__DEV__) {
        console.log('✅ updateOptimisticMessage: Successfully updated', {
          temporaryId,
          newId: newMessage.id,
          roomId
        });
      }
    },
    receiveSocketMessage(state, action) {
      const { roomId, message, currentUserId } = action.payload || {};

      if (!roomId || !message) {
        return;
      }

      if (isIncomingMessageSuppressed(state, message)) {
        removeMatchingMessages(state, roomId, {
          messageId: message.id,
          temporaryId: message.temporaryId,
        });
        return;
      }

      // Проверяем, не обрабатывали ли мы уже это сообщение
      const existingMessage = state.messages[roomId]?.byId?.[message.id];
      if (existingMessage) {
        // Сообщение уже существует - полностью игнорируем WebSocket сообщение
        // Это предотвращает перезапись сообщения, которое уже было обновлено через updateOptimisticMessage
        const bucket = state.messages[roomId];
        
        // КРИТИЧНО: Убеждаемся, что сообщение есть в списке ids
        if (bucket && !bucket.ids.includes(message.id)) {
          bucket.ids.push(message.id);
          bucket.ids.sort((a, b) => {
            const ma = bucket.byId[a];
            const mb = bucket.byId[b];
            const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
            const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
            return mbTime - maTime;
          });
          
          if (__DEV__) {
            console.log('⚠️ receiveSocketMessage: Message was not in ids, added it', {
              messageId: message.id,
              roomId
            });
          }
        }
        
        if (__DEV__) {
          console.log('✅ receiveSocketMessage: Ignoring duplicate WebSocket message', {
            messageId: message.id,
            roomId,
            hasAttachments: !!existingMessage.attachments?.length,
            isInIds: bucket?.ids.includes(message.id) || false
          });
        }
        // Игнорируем дубликат
        return;
      }
      
      // Проверяем, не является ли это наше собственное сообщение, которое уже обработано через HTTP
      if (currentUserId && message.senderId === currentUserId) {
        const bucket = state.messages[roomId];
        // Если локальной истории ещё нет, не выходим: ниже обновим lastMessage
        // и создадим bucket, иначе список чатов останется со старым превью.
        if (bucket) {
        // Проверяем, есть ли уже сообщение с таким ID (обработанное через sendPoll.fulfilled, sendVoice.fulfilled или updateOptimisticMessage)
        const existingById = bucket.byId[message.id];
        if (existingById) {
          // Для собственных сообщений полностью игнорируем WebSocket, если сообщение уже существует
          // Это предотвращает перезапись сообщения, которое уже было обновлено через updateOptimisticMessage
          if (__DEV__) {
            console.log('✅ receiveSocketMessage: Ignoring WebSocket message for own message (already processed)', {
              messageId: message.id,
              roomId,
              type: message.type,
              hasPoll: !!existingById.poll,
              hasAttachments: !!existingById.attachments?.length,
              isOptimistic: existingById.isOptimistic,
              isInIds: bucket.ids.includes(message.id)
            });
          }
          return;
        }

        // Своё сообщение уже создано на сервере: сразу меняем оптимистичную
        // копию на серверную и ставим SENT. HTTP-ответ может прийти позже,
        // fulfilled-редьюсер тогда просто смержит уже подтверждённую запись.
        const optimisticMatch = findOptimisticOutgoingMessage(bucket, message);
        if (optimisticMatch) {
          confirmOptimisticOutgoingMessage(
            state,
            roomId,
            bucket,
            optimisticMatch.id,
            optimisticMatch.msg,
            message
          );
          return;
        }
        
        // Дополнительная проверка для опросов: ищем по temporaryId
        if (message.type === 'POLL' && message.temporaryId) {
          const foundByTemporaryId = bucket.ids.find(id => {
            const msg = bucket.byId[id];
            return msg?.temporaryId === message.temporaryId || 
                   String(msg?.id) === String(message.temporaryId) ||
                   String(id) === String(message.temporaryId) ||
                   (msg?.id === message.id && msg?.temporaryId);
          });
          
          if (foundByTemporaryId) {
            // Сообщение уже обработано через sendPoll.fulfilled
            if (__DEV__) {
              console.log('✅ receiveSocketMessage: Ignoring WebSocket poll message (already processed via sendPoll.fulfilled)', {
                messageId: message.id,
                temporaryId: message.temporaryId,
                roomId
              });
            }
            return;
          }
        }
        
        // Дополнительная проверка: ищем сообщения с temporaryId, которые могли быть обновлены
        if (message.temporaryId) {
          const foundByTemporaryId = bucket.ids.find(id => {
            const msg = bucket.byId[id];
            return msg?.temporaryId === message.temporaryId || 
                   String(msg?.id) === String(message.temporaryId) ||
                   String(id) === String(message.temporaryId) ||
                   (msg?.id === message.id && msg?.temporaryId);
          });
          
          if (foundByTemporaryId) {
            // Сообщение уже обработано через updateOptimisticMessage
            return;
          }
        }
        
        if (bucket) {
          let optimisticMessage = null;
          let optimisticMessageId = null;
          
          // Для текстовых сообщений ищем по content
          if (message.type === 'TEXT' && message.content) {
            optimisticMessage = bucket.ids
              .map(id => ({ id, msg: bucket.byId[id] }))
              .find(({ msg }) => 
                msg?.isOptimistic && 
                msg?.content === message.content &&
                msg?.type === message.type
              );
          }
          
          // Для опросов проверяем, не обновлено ли уже сообщение через sendPoll.fulfilled
          else if (message.type === 'POLL') {
            // Если сообщение уже существует с таким ID и не является оптимистичным, пропускаем
            if (bucket.byId[message.id] && !bucket.byId[message.id].isOptimistic) {
              // Сообщение уже обновлено через sendPoll.fulfilled
              if (__DEV__) {
                console.log('✅ receiveSocketMessage: Poll message already updated via sendPoll.fulfilled', {
                  messageId: message.id,
                  roomId
                });
              }
              return;
            }
            
            // Ищем оптимистичное сообщение по question
            if (message.poll?.question) {
              optimisticMessage = bucket.ids
                .map(id => ({ id, msg: bucket.byId[id] }))
                .find(({ msg }) => 
                  msg?.isOptimistic && 
                  msg?.type === 'POLL' &&
                  msg?.poll?.question === message.poll.question
                );
              
              if (optimisticMessage) {
                optimisticMessageId = optimisticMessage.id;
                optimisticMessage = optimisticMessage.msg;
              }
            }
          } 
          // Для голосовых сообщений ищем по типу и времени (близкое время создания - в пределах 5 секунд)
          else if (message.type === 'VOICE') {
            // Проверяем, не обновлено ли уже сообщение через updateOptimisticMessage
            // Если сообщение уже существует с таким ID и не является оптимистичным, пропускаем
            if (bucket.byId[message.id] && !bucket.byId[message.id].isOptimistic) {
              // Сообщение уже обновлено через updateOptimisticMessage
              if (__DEV__) {
                console.log('✅ receiveSocketMessage: Voice message already updated via updateOptimisticMessage', {
                  messageId: message.id,
                  roomId
                });
              }
              return;
            }
            
            if (!message.createdAt) {
              // Если нет createdAt, пропускаем поиск по времени
              return;
            }
            const messageTime = new Date(message.createdAt).getTime();
            const found = bucket.ids
              .map(id => ({ id, msg: bucket.byId[id] }))
              .find(({ msg }) => {
                if (!msg?.isOptimistic || msg?.type !== 'VOICE') return false;
                
                // Проверяем по temporaryId если есть
                if (msg.temporaryId && message.temporaryId && msg.temporaryId === message.temporaryId) {
                  return true;
                }
                
                // Или проверяем по времени создания (в пределах 5 секунд)
                const msgTime = new Date(msg.createdAt || msg.timestamp || 0).getTime();
                const timeDiff = Math.abs(messageTime - msgTime);
                return timeDiff < 5000; // 5 секунд
              });
            
            if (found) {
              optimisticMessageId = found.id;
              optimisticMessage = found.msg;
            }
          }
          // Для изображений ищем по типу и времени
          else if (message.type === 'IMAGE') {
            const messageTime = message.createdAt ? new Date(message.createdAt).getTime() : null;
            const found = bucket.ids
              .map(id => ({ id, msg: bucket.byId[id] }))
              .find(({ id, msg }) => {
                if (!msg?.isOptimistic || msg?.type !== 'IMAGE') return false;
                if (
                  message.temporaryId &&
                  (msg.temporaryId === message.temporaryId ||
                    String(msg.id) === String(message.temporaryId) ||
                    String(id) === String(message.temporaryId))
                ) {
                  return true;
                }
                if (messageTime == null) return false;
                const msgTime = new Date(msg.createdAt || msg.timestamp || 0).getTime();
                const timeDiff = Math.abs(messageTime - msgTime);
                return timeDiff < 5000; // 5 секунд
              });
            
            if (found) {
              optimisticMessageId = found.id;
              optimisticMessage = found.msg;
            }
          }
          // Для контактов ищем по типу, temporaryId или contactUserId
          else if (message.type === 'CONTACT') {
            // Проверяем, не обновлено ли уже сообщение через sendContact.fulfilled
            if (bucket.byId[message.id] && !bucket.byId[message.id].isOptimistic) {
              // Сообщение уже обновлено через sendContact.fulfilled
              if (__DEV__) {
                console.log('✅ receiveSocketMessage: Contact message already updated via sendContact.fulfilled', {
                  messageId: message.id,
                  roomId
                });
              }
              return;
            }
            
            const contactUserId = message.contactUserId || (message.contact?.userId);
            const found = bucket.ids
              .map(id => ({ id, msg: bucket.byId[id] }))
              .find(({ msg }) => {
                if (!msg?.isOptimistic || msg?.type !== 'CONTACT') return false;
                
                // Проверяем по temporaryId если есть
                if (msg.temporaryId && message.temporaryId && msg.temporaryId === message.temporaryId) {
                  return true;
                }
                
                // Проверяем по contactUserId
                const msgContactUserId = msg.contactUserId || (msg.contact?.userId);
                if (contactUserId && msgContactUserId && contactUserId === msgContactUserId) {
                  // Также проверяем по времени (в пределах 5 секунд)
                  if (message.createdAt && msg.createdAt) {
                    const messageTime = new Date(message.createdAt).getTime();
                    const msgTime = new Date(msg.createdAt || msg.timestamp || 0).getTime();
                    const timeDiff = Math.abs(messageTime - msgTime);
                    return timeDiff < 5000; // 5 секунд
                  }
                  return true;
                }
                
                return false;
              });
            
            if (found) {
              optimisticMessageId = found.id;
              optimisticMessage = found.msg;
            }
          }
          
          if (optimisticMessage && optimisticMessageId) {
            // Для голосовых сообщений сохраняем attachments из оптимистичного сообщения
            const isVoiceMessage = message.type === 'VOICE' || optimisticMessage.type === 'VOICE';
            const hasOptimisticAttachments = optimisticMessage.attachments && optimisticMessage.attachments.length > 0;
            const shouldPreserveAttachments = isVoiceMessage && hasOptimisticAttachments &&
              (!message.attachments || message.attachments.length === 0);
            
            // Удаляем временное сообщение
            delete bucket.byId[optimisticMessageId];
            const tempIndex = bucket.ids.indexOf(optimisticMessageId);
            if (tempIndex >= 0) {
              bucket.ids.splice(tempIndex, 1);
            }
            
            // Добавляем серверное сообщение
            bucket.byId[message.id] = {
              ...optimisticMessage,
              ...message,
              // Сохраняем attachments из оптимистичного сообщения для голосовых
              attachments: shouldPreserveAttachments ? optimisticMessage.attachments : (message.attachments || optimisticMessage.attachments),
              // Сохраняем temporaryId для стабильности keyExtractor
              temporaryId: optimisticMessage.temporaryId,
              isOptimistic: false,
              status: message.status || 'SENT'
            };
            
            if (tempIndex >= 0) {
              bucket.ids.splice(tempIndex, 0, message.id);
            } else {
              bucket.ids.push(message.id);
            }
            
            // Сортируем сообщения после обновления
            bucket.ids.sort((a, b) => {
              const ma = bucket.byId[a];
              const mb = bucket.byId[b];
              const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
              const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
              return mbTime - maTime;
            });
            
            // Обновляем lastMessage если это было последнее сообщение
            if (state.rooms.byId[roomId]?.lastMessage?.id === optimisticMessageId ||
                state.rooms.byId[roomId]?.lastMessage?.temporaryId === optimisticMessage?.temporaryId ||
                (isVoiceMessage && (!state.rooms.byId[roomId]?.lastMessage || 
                  new Date(message.createdAt || 0) >= new Date(state.rooms.byId[roomId]?.lastMessage?.createdAt || 0)))) {
              const createdAt = message?.createdAt || optimisticMessage?.createdAt || new Date().toISOString();
              const roomUpdate = { 
                id: roomId, 
                updatedAt: createdAt, 
                lastMessage: bucket.byId[message.id]
              };
              upsertRooms(state, [roomUpdate]);
            }
            
            updateMessageCache(roomId, bucket);
            
            if (__DEV__ && shouldPreserveAttachments) {
              console.log('✅ receiveSocketMessage: Preserved attachments from optimistic message', {
                messageId: message.id,
                roomId,
                attachmentsCount: optimisticMessage.attachments?.length || 0
              });
            }
            
            return;
          }
        }
        }
      }

      // Обрабатываем информацию об отправителе для обогащения участников
      if (message.sender && message.senderId) {
        upsertParticipant(state, {
          userId: message.senderId,
          user: message.sender
        });
      }

      // Обновляем комнату с новым сообщением
      const createdAt = message?.createdAt || new Date().toISOString();
      
      // Для голосовых сообщений проверяем, есть ли уже сообщение с attachments
      const bucket = state.messages[roomId];
      if (bucket && message.type === 'VOICE' && bucket.byId[message.id]) {
        const existingMessage = bucket.byId[message.id];
        // Если существующее сообщение имеет attachments, сохраняем их
        if (existingMessage.attachments && existingMessage.attachments.length > 0 &&
            (!message.attachments || message.attachments.length === 0)) {
          message.attachments = existingMessage.attachments;
          message.temporaryId = existingMessage.temporaryId;
        }
        // Убеждаемся, что сообщение есть в списке
        if (!bucket.ids.includes(message.id)) {
          bucket.ids.push(message.id);
          bucket.ids.sort((a, b) => {
            const ma = bucket.byId[a];
            const mb = bucket.byId[b];
            const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
            const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
            return mbTime - maTime;
          });
        }
      }
      
      const roomUpdate = { 
        id: roomId, 
        updatedAt: createdAt, 
        lastMessage: message 
      };
      upsertRooms(state, [roomUpdate]);
      
      // Обновляем сообщения в комнате
      ensureRoomBucket(state, roomId);
      upsertMessagesDesc(state.messages[roomId], [message], state);

      // Обновляем кэш
      updateMessageCache(roomId, state.messages[roomId]);

      // Увеличиваем счетчик непрочитанных если:
      // - комната не активна
      // - сообщение не от текущего пользователя
      // - STOP-сообщение видимо для пользователя (не из чужого района, не просрочено)
      const isOwnMessage = currentUserId && (message.senderId === currentUserId || Number(message.senderId) === Number(currentUserId));

      if (Number(state.activeRoomId) !== Number(roomId) && !isOwnMessage) {
        const messageTime = new Date(message.createdAt).getTime();
        const shouldIncrement = !state.lastRoomsFetchTime || messageTime > state.lastRoomsFetchTime;

        if (shouldIncrement) {
          const userDistrictIds = action.payload?.userDistrictIds || [];
          const msgType = String(message.type || '').toUpperCase();
          let isVisible = true;

          if (msgType === 'STOP') {
            let stopData = message.stop || null;
            if (!stopData && message.content && typeof message.content === 'string') {
              try { stopData = JSON.parse(message.content); } catch (e) { stopData = null; }
            }

            if (stopData) {
              const stopStatus = String(stopData.status || '').toUpperCase();
              const isDeleted = Boolean(
                stopData.isDeleted || stopData.deletedAt || stopData.cancelledAt ||
                stopStatus === 'CANCELLED' || stopStatus === 'CANCELED' || stopStatus === 'DELETED'
              );
              if (isDeleted) {
                isVisible = false;
              }

              const endTime = stopData.endTime || stopData.startTime || null;
              if (endTime) {
                const endMs = new Date(endTime).getTime();
                if (Number.isFinite(endMs) && endMs < Date.now()) {
                  isVisible = false;
                }
              }

              if (isVisible && userDistrictIds.length > 0) {
                const stopDistrictRaw = resolveStopDistrictId(stopData);
                if (stopDistrictRaw !== null && stopDistrictRaw !== '') {
                  const normalizedStopId = typeof stopDistrictRaw === 'string'
                    ? parseInt(stopDistrictRaw, 10) : stopDistrictRaw;
                  isVisible = userDistrictIds.some(id => {
                    const n = typeof id === 'string' ? parseInt(id, 10) : id;
                    return n === normalizedStopId;
                  });
                }
              }

              if (__DEV__) {
                console.log('[slice] STOP unread check', {
                  roomId,
                  isVisible,
                  userDistrictIds,
                  stopDistrictId: resolveStopDistrictId(stopData),
                  isDeleted,
                  endTime,
                });
              }
            }
          }

          if (isVisible) {
            const normalizedRoomId = Number(roomId);
            const oldUnread = state.unreadByRoomId[normalizedRoomId] || 0;
            state.unreadByRoomId[normalizedRoomId] = oldUnread + 1;
            if (state.lastMarkedReadAtByRoomId?.[normalizedRoomId]) {
              delete state.lastMarkedReadAtByRoomId[normalizedRoomId];
            }
          }
        }
      }

      // Принудительно пересортировываем комнаты по времени последнего сообщения
      state.rooms.ids.sort((a, b) => {
        const ra = state.rooms.byId[a];
        const rb = state.rooms.byId[b];
        const ta = (ra?.updatedAt || ra?.lastMessage?.createdAt || 0);
        const tb = (rb?.updatedAt || rb?.lastMessage?.createdAt || 0);
        return new Date(tb) - new Date(ta);
      });
    },

    receiveMessage(state, action) {
      const { roomId, message } = action.payload || {};

      if (!roomId || !message) {
        return;
      }

      // Обрабатываем информацию об отправителе для обогащения участников
      if (message.sender && message.senderId) {
        upsertParticipant(state, {
          userId: message.senderId,
          user: message.sender
        });
      }

      // Добавляем сообщение в хранилище сообщений комнаты
      if (!state.messages[roomId]) {
        state.messages[roomId] = { ids: [], byId: {} };
      }

      const bucket = state.messages[roomId];
      if (bucket) {
        // Если сообщение уже существует, обновляем его
        if (bucket.byId[message.id]) {
          bucket.byId[message.id] = mergeChatMessagePayload(bucket.byId[message.id], message);
        } else if (!needsLastMessageHydration(message)) {
          // Добавляем новое сообщение (урезанные снимки из /rooms пропускаем)
          bucket.ids.push(message.id);
          bucket.byId[message.id] = message;

          bucket.ids.sort((a, b) => {
            const ma = bucket.byId[a];
            const mb = bucket.byId[b];
            const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
            const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
            return mbTime - maTime;
          });

          // Ограничиваем количество сообщений в памяти (ids[0] — самое новое)
          if (bucket.ids.length > 50) {
            const oldestId = bucket.ids.pop();
            delete bucket.byId[oldestId];
          }
        }

        const mergedMessage = bucket.byId[message.id];
        if (mergedMessage && !needsLastMessageHydration(mergedMessage)) {
          updateMessageCache(roomId, bucket);
        }
      }
    },

    updatePollInMessage(state, action) {
      const { messageId, roomId, poll } = action.payload || {};
      
      if (!messageId || !roomId || !poll) {
        return;
      }
      
      const bucket = state.messages[roomId];
      if (!bucket) return;
      
      const message = bucket.byId[messageId];
      if (message) {
        // Обновляем опрос в сообщении
        message.poll = poll;
        message._pollUpdated = Date.now();

        const room = state.rooms.byId[roomId];
        if (room?.lastMessage?.id === messageId) {
          room.lastMessage = {
            ...(room.lastMessage || {}),
            poll,
            _pollUpdated: message._pollUpdated,
          };
        }

        // Обновляем кэш
        updateMessageCache(roomId, bucket);
      }
    },

    receiveMessageUpdated(state, action) {
      const { roomId, message } = action.payload || {};

      if (!roomId || !message?.id) {
        return;
      }

      ensureRoomBucket(state, roomId);
      const bucket = state.messages[roomId];

      const existing = bucket.byId[message.id];
      bucket.byId[message.id] = {
        ...(existing || {}),
        ...message,
        ...(message?.poll ? { _pollUpdated: Date.now() } : {}),
      };
      if (!bucket.ids.includes(message.id)) {
        bucket.ids.push(message.id);
      }

      const room = state.rooms.byId[roomId];
      if (room?.lastMessage?.id === message.id) {
        room.lastMessage = { ...(room.lastMessage || {}), ...message };
      }

      updateMessageCache(roomId, bucket);
    },
    
    receiveMessageDeleted(state, action) {
      const { roomId, messageId, forAll } = action.payload || {};
      
      if (__DEV__) {
        console.log('🔍 receiveMessageDeleted: Starting deletion', {
          roomId,
          messageId,
          messageIdType: typeof messageId,
          forAll,
          payload: action.payload
        });
      }
      
      if (!roomId || !messageId) {
        if (__DEV__) {
          console.warn('⚠️ receiveMessageDeleted: Missing roomId or messageId', { roomId, messageId });
        }
        return;
      }

      // Нормализуем messageId (может быть число или строка) — нужно до проверки bucket
      const normalizedMessageId = String(messageId);
      const numericMessageId = Number(messageId);

      const clearRoomLastMessageIfMatches = () => {
        const room = state.rooms.byId[roomId];
        if (!room?.lastMessage) return;
        const lm = room.lastMessage;
        const lastMsgId = String(lm.id ?? '');
        const lastMsgTemporaryId = String(lm.temporaryId ?? '');
        const matches =
          lastMsgId === normalizedMessageId ||
          (!isNaN(Number(lm.id)) && Number(lm.id) === numericMessageId) ||
          lastMsgTemporaryId === normalizedMessageId ||
          lm.id === messageId;
        if (matches) {
          delete room.lastMessage;
        }
      };

      const bumpUnreadDownOnDelete = () => {
        if (forAll === false) return;
        const u = state.unreadByRoomId[roomId] || 0;
        if (u > 0) {
          state.unreadByRoomId[roomId] = u - 1;
        }
      };

      const bucket = state.messages[roomId];
      if (!bucket) {
        if (__DEV__) {
          console.warn('⚠️ receiveMessageDeleted: Bucket not found — правим lastMessage/unread', { roomId });
        }
        const unreadBefore = state.unreadByRoomId[roomId];
        const hadLast = !!state.rooms.byId[roomId]?.lastMessage;
        clearRoomLastMessageIfMatches();
        bumpUnreadDownOnDelete();
 
        return;
      }
      
      // Ищем сообщение по ID (может быть как serverId, так и temporaryId)
      let foundMessageKey = null;
      let foundMessage = null;
      
      // Сначала проверяем по serverId (как строка и как число)
      if (bucket.byId[normalizedMessageId]) {
        foundMessageKey = normalizedMessageId;
        foundMessage = bucket.byId[normalizedMessageId];
      } else if (!isNaN(numericMessageId) && bucket.byId[numericMessageId]) {
        foundMessageKey = numericMessageId;
        foundMessage = bucket.byId[numericMessageId];
      } else {
        // Если не найдено, ищем по temporaryId и id в сообщениях
        for (const id of bucket.ids) {
          const msg = bucket.byId[id];
          if (!msg) continue;
          
          // Проверяем по id (нормализуем для сравнения)
          const msgId = String(msg.id || '');
          const msgNumericId = Number(msg.id);
          
          // Проверяем по temporaryId
          const msgTemporaryId = String(msg.temporaryId || '');
          
          if (msgId === normalizedMessageId || 
              (!isNaN(msgNumericId) && msgNumericId === numericMessageId) ||
              msgTemporaryId === normalizedMessageId ||
              msg.id === messageId) {
            foundMessageKey = id;
            foundMessage = msg;
            break;
          }
        }
      }
      
      const linkedTemporaryId = foundMessage
        ? (foundMessage.temporaryId
          || (isTemporaryMessageId(foundMessage.id) ? foundMessage.id : null)
          || (isTemporaryMessageId(foundMessageKey) ? foundMessageKey : null))
        : null;
      
      if (!foundMessageKey || !foundMessage) {
        // Сообщение не найдено в bucket (уже убрано), но lastMessage/unread могли остаться
        if (__DEV__) {
          console.warn('⚠️ receiveMessageDeleted: Message not found', {
            messageId,
            normalizedMessageId,
            numericMessageId,
            roomId,
            totalMessages: bucket.ids.length,
            availableIds: bucket.ids.slice(0, 10).map(id => ({
              id,
              type: typeof id,
              msgId: bucket.byId[id]?.id,
              msgTemporaryId: bucket.byId[id]?.temporaryId
            }))
          });
        }
        const unreadBeforeNf = state.unreadByRoomId[roomId];
        const hadLastNf = !!state.rooms.byId[roomId]?.lastMessage;
        clearRoomLastMessageIfMatches();
        bumpUnreadDownOnDelete();
   
        return;
      }
      
      
      // Если forAll === false, просто скрываем сообщение для текущего пользователя
      // Но для WebSocket событий обычно forAll === true (удаление для всех)
      if (forAll === false) {
        if (!foundMessage.hiddenForUserIds) {
          foundMessage.hiddenForUserIds = [];
        }
        // Сообщение скрыто, но не удалено - селектор отфильтрует его
        // Обновляем кэш, чтобы сохранить состояние скрытия
        updateMessageCache(roomId, bucket);
        
   
        return;
      }
      
      // Удаляем сообщение из store (forAll === true или не указано)
      rememberDeletedMessage(state, {
        temporaryId: linkedTemporaryId,
        messageId: foundMessage.id ?? messageId,
        roomId,
        forAll: true,
      });
      // Удаляем из byId
      delete bucket.byId[foundMessageKey];
      if (linkedTemporaryId) {
        removeMatchingMessages(state, roomId, {
          temporaryId: linkedTemporaryId,
          messageId: linkedTemporaryId,
        });
      }
      
      // Удаляем из ids - создаем новый массив для правильного обновления state
      const initialIdsLength = bucket.ids.length;
      const filteredIds = bucket.ids.filter(id => {
        // Сравниваем как строки и как числа
        const idStr = String(id);
        const idNum = Number(id);
        const foundKeyStr = String(foundMessageKey);
        const foundKeyNum = Number(foundMessageKey);
        
        // Исключаем найденный ключ всеми способами
        return idStr !== normalizedMessageId && 
               idStr !== foundKeyStr &&
               id !== foundMessageKey &&
               (!isNaN(idNum) && !isNaN(numericMessageId) ? idNum !== numericMessageId : true) &&
               (!isNaN(idNum) && !isNaN(foundKeyNum) ? idNum !== foundKeyNum : true);
      });
      
      // Присваиваем новый массив для правильного обновления state в Immer
      bucket.ids = filteredIds;
      
      // Проверяем, что сообщение действительно удалено
      const stillExists = bucket.byId[foundMessageKey] || bucket.ids.includes(foundMessageKey);
      
      if (__DEV__) {
        console.log('✅ receiveMessageDeleted: Message removed from store', {
          messageId,
          foundMessageKey,
          initialIdsLength,
          finalIdsLength: bucket.ids.length,
          removed: initialIdsLength - bucket.ids.length,
          stillExists,
          stillInById: !!bucket.byId[foundMessageKey],
          stillInIds: bucket.ids.includes(foundMessageKey)
        });
        
        if (stillExists) {
          console.error('❌ receiveMessageDeleted: Message still exists after deletion!', {
            messageId,
            foundMessageKey,
            bucketIds: bucket.ids.slice(0, 5)
          });
        }
      }
      
      // Обновляем lastMessage в комнате, если удаленное сообщение было последним
      const room = state.rooms.byId[roomId];
      if (room?.lastMessage) {
        const lastMsgId = String(room.lastMessage.id || '');
        const lastMsgTemporaryId = String(room.lastMessage.temporaryId || '');
        const wasLastMessage = lastMsgId === normalizedMessageId || 
                               lastMsgId === String(foundMessageKey) ||
                               lastMsgTemporaryId === normalizedMessageId ||
                               room.lastMessage.id === messageId ||
                               room.lastMessage.id === foundMessageKey ||
                               room.lastMessage.temporaryId === messageId;
        
        if (wasLastMessage) {
          // Находим новое последнее сообщение
          const remainingMessages = bucket.ids
            .map(id => bucket.byId[id])
            .filter(Boolean)
            .sort((a, b) => {
              const maTime = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
              const mbTime = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
              return mbTime - maTime;
            });

          if (remainingMessages.length > 0) {
            room.lastMessage = remainingMessages[0];
            room.updatedAt = remainingMessages[0].createdAt || new Date().toISOString();
          } else {
            delete room.lastMessage;
            room.updatedAt = room.createdAt || new Date().toISOString();
          }
          
          if (__DEV__) {
            console.log('✅ receiveMessageDeleted: Updated lastMessage', {
              newLastMessageId: room.lastMessage?.id,
              remainingCount: remainingMessages.length
            });
          }
        }
      }
      
      // Обновляем кэш сообщений (удаляем удаленное сообщение из кэша)
      updateMessageCache(roomId, bucket);
      
      // Удаляем сообщение из кэша асинхронно
      if (forAll && foundMessage?.id) {
        chatCacheService.removeMessageFromCache(roomId, foundMessage.id).catch((error) => {
          if (__DEV__) {
            console.warn('⚠️ receiveMessageDeleted: Failed to remove message from cache', error);
          }
        });
      }
      
      if (__DEV__) {
        console.log('✅ receiveMessageDeleted: Message deletion complete', {
          messageId,
          foundMessageKey,
          roomId,
          forAll,
          finalBucketSize: bucket.ids.length
        });
      }
    },
    updateMessageReactions(state, action) {
      const { messageId, reactions } = action.payload || {};

      if (!messageId) {
        if (__DEV__) {
          console.error('❌ updateMessageReactions: No messageId provided', action.payload);
        }
        return;
      }

      if (__DEV__) {
        console.log('📥 updateMessageReactions: STARTING', {
          messageId,
          reactionsReceived: reactions,
          reactionsCount: reactions?.length || 0,
          availableRooms: Object.keys(state.messages || {}),
          stateMessagesKeys: Object.keys(state.messages || {})
        });
      }

      let foundInAnyRoom = false;

      // Обновляем реакции во всех комнатах где есть это сообщение
      Object.keys(state.messages || {}).forEach((roomId) => {
        const roomMessages = state.messages[roomId];
        if (!roomMessages) {
          if (__DEV__) {
            console.warn('⚠️ updateMessageReactions: No roomMessages for roomId', roomId);
          }
          return;
        }

        if (roomMessages?.byId?.[messageId]) {
          foundInAnyRoom = true;
          const oldMessage = roomMessages.byId[messageId];
          
          if (__DEV__) {
            console.log('🔍 updateMessageReactions: Found message in room', {
              messageId,
              roomId,
              oldReactionsCount: oldMessage.reactions?.length || 0,
              oldReactions: oldMessage.reactions
            });
          }
          
          // Создаем новый объект сообщения чтобы триггернуть перерисовку
          // ВАЖНО: Создаем полностью новый объект, чтобы React увидел изменение
          // ВАЖНО: Сервер является источником правды - всегда используем реакции от сервера
          const reactionsTimestamp = Date.now();
          
          // Нормализуем реакции: убеждаемся, что все поля присутствуют
          const normalizedReactions = Array.isArray(reactions) 
            ? reactions.map(r => ({
                id: r.id,
                emoji: r.emoji,
                userId: r.userId,
                createdAt: r.createdAt,
                user: r.user || { id: r.userId }
              }))
            : [];
          
          const updatedMessage = {
            ...oldMessage,
            reactions: normalizedReactions, // Всегда используем реакции от сервера
            _reactionsUpdated: reactionsTimestamp // timestamp для гарантированного обновления
          };
          
          // Обновляем сообщение в byId - создаем новый объект для гарантированного обновления
          const newById = {
            ...roomMessages.byId,
            [messageId]: updatedMessage
          };
          
          // Создаем новый массив ids чтобы селектор вернул новый массив сообщений
          const newIds = [...roomMessages.ids];
          
          // Обновляем bucket полностью новым объектом для гарантированного обновления селектора
          state.messages[roomId] = {
            ...roomMessages,
            byId: newById,
            ids: newIds
          };
          
          if (__DEV__) {
            const finalMessage = state.messages[roomId]?.byId?.[messageId];
            console.log('✅ updateMessageReactions: Message updated in Redux', {
              messageId,
              roomId,
              oldReactionsCount: oldMessage.reactions?.length || 0,
              newReactionsCount: normalizedReactions?.length || 0,
              newReactions: normalizedReactions,
              oldReactions: oldMessage.reactions,
              timestamp: finalMessage?._reactionsUpdated,
              messageUpdated: oldMessage !== finalMessage,
              idsArrayUpdated: true,
              bucketUpdated: state.messages[roomId] !== roomMessages,
              finalReactionsInState: finalMessage?.reactions
            });
          }
        } else {
          if (__DEV__) {
            console.log('🔍 updateMessageReactions: Message not found in room', {
              messageId,
              roomId,
              availableMessageIds: Object.keys(roomMessages?.byId || {}).slice(0, 10)
            });
          }
        }
      });

      if (!foundInAnyRoom && __DEV__) {
        console.error('❌ updateMessageReactions: Message not found in any room', {
          messageId,
          availableRooms: Object.keys(state.messages || {}),
          roomsInfo: Object.keys(state.messages || {}).map(roomId => ({
            roomId,
            messageCount: state.messages[roomId]?.ids?.length || 0,
            messageIds: state.messages[roomId]?.ids?.slice(0, 5) || []
          }))
        });
      }
    },
    updateMessageStatus(state, action) {
      const { roomId, messageId, status, deliveredAt, readAt } = action.payload || {};

      if (!roomId || !messageId || !status) return;

      const roomMessages = state.messages[roomId];
      if (roomMessages?.byId?.[messageId]) {
        const message = roomMessages.byId[messageId];

        // Обновляем статус и временные метки
        message.status = status;
        if (deliveredAt) message.deliveredAt = deliveredAt;
        if (readAt) message.readAt = readAt;

        // Обновляем кэш сообщений
        updateMessageCache(roomId, roomMessages);
      }

      // Если это последнее сообщение в комнате, обновляем его статус в списке чатов
      const room = state.rooms.byId[roomId];
      if (room?.lastMessage?.id === messageId) {
        room.lastMessage = {
          ...room.lastMessage,
          status,
          deliveredAt: deliveredAt || room.lastMessage.deliveredAt,
          readAt: readAt || room.lastMessage.readAt
        };
      }
    },
    updateUserOnlineStatus(state, action) {
      const { userId, lastSeenAt } = action.payload || {};

      if (!userId) return;

      if (state.participants.byUserId[userId]) {
        state.participants.byUserId[userId].lastSeenAt = lastSeenAt;
      }
    },
    hydrateRooms(state, action) {
      const rooms = action.payload?.rooms || [];
      if (!Array.isArray(rooms) || rooms.length === 0) return;
      upsertRooms(state, rooms);
    },
    updateRoomFromSocket(state, action) {
      const room = action.payload;
      if (room && room.id) {
        upsertRooms(state, [room]);
      }
    },
    hydrateRoomMessages(state, action) {
      const { roomId, messages } = action.payload || {};
      if (!roomId || !Array.isArray(messages) || messages.length === 0) return;
      ensureRoomBucket(state, roomId);
      
      // Если в Redux уже есть сообщения, добавляем только новые
      const existingIds = new Set(state.messages[roomId].ids);
      const newMessages = messages.filter(msg => {
        const msgId = msg?.id || msg?.temporaryId;
        if (!msgId || existingIds.has(msgId)) return false;
        if (needsLastMessageHydration(msg)) return false;
        return true;
      });
      
      // Добавляем только новые сообщения
      if (newMessages.length > 0) {
        upsertMessagesDesc(state.messages[roomId], newMessages, state);
      }
      
      state.messages[roomId].cursorId = state.messages[roomId].ids.length
          ? state.messages[roomId].ids[state.messages[roomId].ids.length - 1]
          : null;
    },
    setConnectionStatus(state, action) {
      const { isConnected, transport, reconnectAttempts } = action.payload || {};
      state.connection.isConnected = !!isConnected;
      state.connection.transport = transport || null;
      state.connection.reconnectAttempts = reconnectAttempts || 0;
      
      if (isConnected) {
        state.connection.lastConnected = new Date().toISOString();
      } else {
        state.connection.lastDisconnected = new Date().toISOString();
      }
    },
    handleRoomDeleted(state, action) {
      const { roomId } = action.payload || {};
      
      if (!roomId) return;
      
      console.log('🗑️ [REDUX] Processing room deletion:', { roomId });
      
      // Добавляем в список удаленных комнат
      if (!state.deletedRoomIds.includes(roomId)) {
        state.deletedRoomIds.push(roomId);
      }
      
      // Удаляем комнату из списка
      delete state.rooms.byId[roomId];
      state.rooms.ids = state.rooms.ids.filter(id => id !== roomId);
      
      // Удаляем сообщения комнаты
      delete state.messages[roomId];
      
      // Удаляем счетчики непрочитанных
      delete state.unreadByRoomId[roomId];
      
      // Удаляем индикатор печати
      delete state.typingByRoomId[roomId];
      
      // Если это была активная комната, очищаем
      if (state.activeRoomId === roomId) {
        state.activeRoomId = null;
      }
      
      // Очищаем кэш сообщений
      try {
        chatCacheService.clearRoomCache(roomId);
      } catch (e) {
        console.error('Error clearing room messages cache:', e);
      }
    },
  },
  extraReducers: (builder) => {
    builder
        .addCase(loadRoomsCache.fulfilled, (state, action) => {
          const { rooms } = action.payload || {};
          upsertRooms(state, rooms || []);
        })
        .addCase(loadRoomMessagesCache.fulfilled, (state, action) => {
          const { roomId, messages } = action.payload || {};
          ensureRoomBucket(state, roomId);
          upsertMessagesDesc(state.messages[roomId], messages || [], state);
          state.messages[roomId].cursorId = state.messages[roomId].ids.length
              ? state.messages[roomId].ids[state.messages[roomId].ids.length - 1]
              : null;
        })
        .addCase(fetchRooms.pending, (state, action) => {
          state.rooms.loading = true;
          state.rooms.error = null;
          // Сохраняем время начала запроса — сообщения, пришедшие по WebSocket ПОСЛЕ
          // этого момента, точно не были учтены сервером в ответе fetchRooms.
          if (action.meta?.arg?.page === 1 || !action.meta?.arg?.page) {
            state.lastRoomsFetchTime = Date.now();
          }
        })
        .addCase(fetchRooms.fulfilled, (state, action) => {
          const { rooms, page, hasMore } = action.payload;
          const forceRefresh = Boolean(action.meta?.arg?.forceRefresh);
          const essentialBackup = page === 1
            ? state.rooms.ids
                .map((id) => state.rooms.byId[id])
                .filter(isEssentialListRoom)
            : [];

          if (page === 1 && forceRefresh) {
            state.rooms.ids = [];
            state.rooms.byId = {};
            state.avatarFetchAttemptedByRoomId = {};
          } else if (page === 1) {
            const serverIds = new Set((rooms || []).map((room) => Number(room.id)).filter(Boolean));
            state.rooms.ids = state.rooms.ids.filter((id) => {
              const room = state.rooms.byId[id];
              if (!room) return false;
              if (serverIds.has(Number(id))) return true;
              return isEssentialListRoom(room);
            });
            Object.keys(state.rooms.byId).forEach((id) => {
              const numericId = Number(id);
              if (!state.rooms.ids.includes(numericId) && !state.rooms.ids.includes(id)) {
                delete state.rooms.byId[id];
              }
            });
          }

          if (rooms && Array.isArray(rooms)) {
            rooms.forEach(room => {
              if (!room.id) return;
              const roomId = Number(room.id);
              const serverUnread = Number(room.unreadCount ?? room.unread ?? 0) || 0;
              const localUnread = Number(state.unreadByRoomId[roomId]) || 0;
              const lastMarkedReadAt = state.lastMarkedReadAtByRoomId?.[roomId] || 0;
              const recentlyMarkedRead = lastMarkedReadAt && (Date.now() - lastMarkedReadAt) < 120000;

              if (page === 1) {
                // Ноль после markAsRead не отдаём обратно: ответ списка мог уйти
                // раньше, чем сервер обнулил unreadCount.
                // Для каналов и групп серверный unreadCount — источник бейджа.
                // Игнорировать его нельзя: превью нового поста обновляется, а
                // бейдж остаётся пустым, как будто сообщение уже прочитано.
                // Локальный счётчик выше серверного — сокет успел прибавить
                // сообщение, пока шёл этот запрос.
                if (recentlyMarkedRead && localUnread === 0 && !forceRefresh) {
                  state.unreadByRoomId[roomId] = 0;
                } else if (!forceRefresh && localUnread > serverUnread) {
                  state.unreadByRoomId[roomId] = localUnread;
                } else {
                  state.unreadByRoomId[roomId] = serverUnread;
                }
              } else if (state.unreadByRoomId[roomId] === undefined) {
                state.unreadByRoomId[roomId] = serverUnread;
              }
            });
          }

          upsertRooms(state, rooms || []);

          if (page === 1 && essentialBackup.length) {
            const serverRoomIds = new Set((rooms || []).map((room) => Number(room.id)).filter(Boolean));
            const missingEssential = essentialBackup.filter(
              (room) => room.id && !serverRoomIds.has(Number(room.id)) && !state.deletedRoomIds.includes(room.id)
            );
            if (missingEssential.length) {
              upsertRooms(state, missingEssential);
            }
          }

          state.rooms.page = page;
          state.rooms.hasMore = !!hasMore;
          state.rooms.loading = false;
        })
        .addCase(fetchRooms.rejected, (state, action) => {
          state.rooms.loading = false;
          state.rooms.error = action.payload || 'Не удалось загрузить чаты';
          state.rooms.hasMore = false;
        })
        .addCase(fetchRoom.pending, (state) => {
          state.rooms.loading = true;
          state.rooms.error = null;
        })
        .addCase(fetchRoom.fulfilled, (state, action) => {
          const { room: rawRoom } = action.payload;
          if (rawRoom && rawRoom.id) {
            let room = rawRoom;

            if (Array.isArray(room?.participants)) {
              for (const p of room.participants) {
                upsertParticipant(state, p);
              }

              room = {
                ...room,
                participants: room.participants.map((p) => {
                  const userId = p?.userId ?? p?.user?.id ?? p?.id;
                  const cached = userId ? state.participants.byUserId[userId] : null;
                  if (!cached) return p;

                  const mergedUser = {
                    ...cached,
                    ...(p.user || {}),
                    role: p.user?.role || cached.role,
                    admin: p.user?.admin || cached.admin,
                    employee: p.user?.employee || cached.employee,
                    driver: p.user?.driver || cached.driver,
                    supplier: p.user?.supplier || cached.supplier,
                    client: p.user?.client || cached.client,
                  };

                  return { ...p, user: mergedUser };
                }),
              };
            }

            const existingRoom = state.rooms.byId[room.id] || {};
            const existingLast = existingRoom.lastMessage;
            const incomingLast = room.lastMessage;
            let nextLast = incomingLast || existingLast || null;
            if (existingLast && incomingLast) {
              const existingId = existingLast.id != null ? String(existingLast.id) : null;
              const incomingId = incomingLast.id != null ? String(incomingLast.id) : null;
              if (existingId && incomingId && existingId !== incomingId) {
                const existingTime = existingLast.createdAt ? new Date(existingLast.createdAt).getTime() : 0;
                const incomingTime = incomingLast.createdAt ? new Date(incomingLast.createdAt).getTime() : 0;
                nextLast = existingTime > incomingTime ? existingLast : incomingLast;
              } else {
                nextLast = mergeChatMessagePayload(existingLast, incomingLast);
              }
            }

            state.rooms.byId[room.id] = { ...existingRoom, ...room, lastMessage: nextLast };
            if (!state.rooms.ids.includes(room.id)) {
              state.rooms.ids.push(room.id);
            }
          }
          state.rooms.loading = false;
        })
        .addCase(fetchRoom.rejected, (state, action) => {
          state.rooms.loading = false;
          const payload = action.payload;
          const errorMessage = typeof payload === 'string' ? payload : (payload?.message || 'Не удалось загрузить комнату');
          state.rooms.error = errorMessage;
          
          // Если комната не найдена (404), помечаем её как удаленную
          if (payload?.isNotFound && payload?.roomId) {
            const roomId = payload.roomId;
            if (!state.deletedRoomIds.includes(roomId)) {
              state.deletedRoomIds.push(roomId);
            }
            // Очищаем данные комнаты
            delete state.rooms.byId[roomId];
            state.rooms.ids = state.rooms.ids.filter(id => id !== roomId);
            delete state.messages[roomId];
            delete state.unreadByRoomId[roomId];
            delete state.typingByRoomId[roomId];
            // Если это была активная комната, очищаем
            if (state.activeRoomId === roomId) {
              state.activeRoomId = null;
            }
          }
        })
        .addCase(fetchMessages.pending, (state, action) => {
          const { roomId } = action.meta.arg;
          ensureRoomBucket(state, roomId);
          state.messages[roomId].loading = true;
          state.messages[roomId].error = null;
        })
        .addCase(fetchMessages.fulfilled, (state, action) => {
          const { roomId, messages, hasMore } = action.payload;
          const { cursorId: requestCursorId } = action.meta?.arg || {};
          ensureRoomBucket(state, roomId);
          
          // Удаляем временные сообщения (только с temporaryId, без реального ID)
          // перед добавлением сообщений с сервера
          if (messages && Array.isArray(messages) && messages.length > 0) {
            const realMessageIds = new Set(messages.map(m => m.id).filter(Boolean));
            const idsToRemove = [];
            
            state.messages[roomId].ids.forEach(id => {
              const msg = state.messages[roomId].byId[id];
              // Удаляем временные сообщения, которые теперь имеют реальные ID
              if (msg && (!msg.id || msg.id !== id || msg.temporaryId)) {
                // Если у временного сообщения теперь есть реальный ID в новых сообщениях
                if (msg.temporaryId && realMessageIds.has(msg.id)) {
                  idsToRemove.push(id);
                }
                // Также удаляем временные сообщения без ID
                else if (!msg.id || msg.id !== id) {
                  idsToRemove.push(id);
                }
              }
            });
            
            // Удаляем найденные временные сообщения
            idsToRemove.forEach(id => {
              delete state.messages[roomId].byId[id];
              const index = state.messages[roomId].ids.indexOf(id);
              if (index >= 0) {
                state.messages[roomId].ids.splice(index, 1);
              }
            });
          }
          
          // Reconciliation удаленных сообщений: если это первая страница (без курсора),
          // сервер вернул актуальный снапшот последних N сообщений с отфильтрованными
          // isDeletedForAll. Локальные сообщения, попадающие во временной диапазон ответа
          // и отсутствующие в нем, были удалены на сервере, но WS-событие могло быть
          // пропущено (офлайн/реконнект). Принудительно убираем их из стора и кэша,
          // чтобы участники не видели "призрачные" сообщения после удаления.
          if (!requestCursorId && Array.isArray(messages) && messages.length > 0) {
            const bucket = state.messages[roomId];
            const serverIds = new Set();
            let oldestTs = Infinity;
            let newestTs = -Infinity;
            for (const m of messages) {
              if (m?.id != null) serverIds.add(m.id);
              const ts = m?.createdAt ? new Date(m.createdAt).getTime() : NaN;
              if (!isNaN(ts)) {
                if (ts < oldestTs) oldestTs = ts;
                if (ts > newestTs) newestTs = ts;
              }
            }

            if (oldestTs !== Infinity && newestTs !== -Infinity) {
              const deletedLocalIds = [];
              for (const localKey of bucket.ids) {
                const msg = bucket.byId[localKey];
                if (!msg) continue;
                // Пропускаем оптимистичные/неотправленные сообщения без серверного id
                if (!msg.id) continue;
                if (typeof msg.id === 'string' && msg.id.startsWith('temp_')) continue;
                if (typeof localKey === 'string' && localKey.startsWith('temp_')) continue;
                if (msg.isOptimistic) continue;
                if (msg.status === 'FAILED' || msg.status === 'SENDING') continue;

                const ts = msg.createdAt ? new Date(msg.createdAt).getTime() : NaN;
                if (isNaN(ts)) continue;
                // Только сообщения внутри временного диапазона серверного снапшота
                if (ts < oldestTs || ts > newestTs) continue;
                if (serverIds.has(msg.id)) continue;

                deletedLocalIds.push({ key: localKey, messageId: msg.id });
              }

              if (deletedLocalIds.length > 0) {
                const keysToDelete = new Set(deletedLocalIds.map(d => d.key));
                deletedLocalIds.forEach(({ key }) => {
                  delete bucket.byId[key];
                });
                bucket.ids = bucket.ids.filter(id => !keysToDelete.has(id));

                // Подчищаем lastMessage комнаты, если оно ссылалось на удаленное сообщение
                const room = state.rooms.byId[roomId];
                if (room?.lastMessage?.id != null) {
                  const removedIds = new Set(deletedLocalIds.map(d => d.messageId));
                  if (removedIds.has(room.lastMessage.id)) {
                    const remaining = bucket.ids
                      .map(id => bucket.byId[id])
                      .filter(Boolean)
                      .sort((a, b) => {
                        const at = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
                        const bt = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
                        return bt - at;
                      });
                    if (remaining.length > 0) {
                      room.lastMessage = remaining[0];
                      room.updatedAt = remaining[0].createdAt || room.updatedAt;
                    } else {
                      delete room.lastMessage;
                    }
                  }
                }

                // Чистим SQLite-кэш асинхронно — saveRoomMessages работает только в upsert,
                // поэтому без явного удаления удаленные сообщения остаются в кэше навсегда.
                deletedLocalIds.forEach(({ messageId }) => {
                  chatCacheService.removeMessageFromCache(roomId, messageId).catch(() => {});
                });

                if (__DEV__) {
                  console.log('🧹 fetchMessages: reconciled deleted messages', {
                    roomId,
                    removed: deletedLocalIds.length,
                    ids: deletedLocalIds.map(d => d.messageId),
                  });
                }
              }
            }
          }
          
          // Обновляем сообщения с новыми статусами
          if (messages && Array.isArray(messages)) {
            messages.forEach(newMessage => {
              const existingMessage = state.messages[roomId].byId[newMessage.id];
              if (existingMessage) {
                // Обновляем статус если он изменился
                if (newMessage.status && newMessage.status !== existingMessage.status) {
                  existingMessage.status = newMessage.status;
                  existingMessage.deliveredAt = newMessage.deliveredAt;
                  existingMessage.readAt = newMessage.readAt;
                }
              }
            });
          }
          
          upsertMessagesDesc(state.messages[roomId], messages || [], state);
          state.messages[roomId].hasMore = !!hasMore;
          const ids = state.messages[roomId].ids;
          state.messages[roomId].cursorId = ids.length ? ids[ids.length - 1] : null;
          state.messages[roomId].loading = false;
        })
        .addCase(fetchMessages.rejected, (state, action) => {
          const { roomId } = action.meta.arg;
          const payload = action.payload;
          
          // Проверяем, является ли ошибка 404 (комната не найдена/удалена)
          const isNotFound = typeof payload === 'object' && payload?.isNotFound ||
                             (typeof payload === 'string' && (
                               payload.includes('404') ||
                               payload.includes('не найдена') ||
                               payload.includes('not found')
                             ));
          
          // Если комната не найдена (404), помечаем её как удаленную
          if (isNotFound && roomId) {
            if (!state.deletedRoomIds.includes(roomId)) {
              state.deletedRoomIds.push(roomId);
            }
            // Очищаем данные комнаты
            delete state.rooms.byId[roomId];
            state.rooms.ids = state.rooms.ids.filter(id => id !== roomId);
            delete state.messages[roomId];
            delete state.unreadByRoomId[roomId];
            delete state.typingByRoomId[roomId];
            // Если это была активная комната, очищаем
            if (state.activeRoomId === roomId) {
              state.activeRoomId = null;
            }
            return;
          }
          
          ensureRoomBucket(state, roomId);
          state.messages[roomId].loading = false;
          state.messages[roomId].error = typeof payload === 'string' ? payload : (payload?.message || 'Не удалось загрузить сообщения');
        })
        .addCase(sendText.fulfilled, (state, action) => {
          const payload = action.payload;
          const message = payload?.message || payload;
          const temporaryId = payload?.temporaryId || action.meta?.arg?.temporaryId;
          const roomId = message?.roomId;
          
          if (!roomId || !message) return;
          if (dropSuppressedOutgoingMessage(state, {
            message,
            temporaryId,
            roomId,
            suppressedBecauseDeleted: payload?.suppressedBecauseDeleted,
          })) return;
          
          ensureRoomBucket(state, roomId);
          
          // Проверяем, не существует ли уже сообщение с таким id (пришло через WebSocket)
          const messageAlreadyExists = state.messages[roomId].byId[message.id];
          
          const bucket = state.messages[roomId];
          let foundMessageKey = null;

          if (temporaryId && bucket.byId[temporaryId]) {
            foundMessageKey = temporaryId;
          } else if (temporaryId) {
            for (const currentMessageId of bucket.ids) {
              const currentMessage = bucket.byId[currentMessageId];
              if (currentMessage?.temporaryId === temporaryId) {
                foundMessageKey = currentMessageId;
                break;
              }
            }
          }

          const optimisticMessage = foundMessageKey ? bucket.byId[foundMessageKey] : null;
          const mergedMessage = {
            ...(optimisticMessage || {}),
            ...(messageAlreadyExists || {}),
            ...message,
            id: message.id,
            temporaryId:
              optimisticMessage?.temporaryId ||
              messageAlreadyExists?.temporaryId ||
              temporaryId ||
              null,
            isOptimistic: false,
            status: message.status || messageAlreadyExists?.status || 'SENT',
          };

          if (foundMessageKey && foundMessageKey !== message.id) {
            delete bucket.byId[foundMessageKey];
          }

          bucket.byId[message.id] = mergedMessage;

          if (foundMessageKey) {
            const tempIndex = bucket.ids.indexOf(foundMessageKey);
            if (tempIndex >= 0) {
              bucket.ids[tempIndex] = message.id;
            }
          }

          if (!bucket.ids.includes(message.id)) {
            bucket.ids.push(message.id);
          }

          bucket.ids = [...new Set(bucket.ids)];
          bucket.ids.sort((a, b) => {
            const ma = bucket.byId[a];
            const mb = bucket.byId[b];
            const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
            const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
            return mbTime - maTime;
          });

          const createdAt4 = mergedMessage?.createdAt || new Date().toISOString();
          upsertRooms(state, [{ id: roomId, updatedAt: createdAt4, lastMessage: mergedMessage }]);
          updateMessageCache(roomId, bucket);
        })
        .addCase(sendImages.fulfilled, (state, action) => {
          const payload = action.payload;
          const message = payload?.message || payload;
          const temporaryId = payload?.temporaryId || action.meta?.arg?.temporaryId;
          const roomId = message?.roomId;
          
          if (!roomId || !message || !message.id) return;
          if (dropSuppressedOutgoingMessage(state, {
            message,
            temporaryId,
            roomId,
            suppressedBecauseDeleted: payload?.suppressedBecauseDeleted,
          })) return;
          
          ensureRoomBucket(state, roomId);

          const bucket = state.messages[roomId];
          const existingMessage = bucket.byId[message.id];
          let foundMessageKey = null;

          if (temporaryId && bucket.byId[temporaryId]) {
            foundMessageKey = temporaryId;
          } else if (temporaryId) {
            for (const currentMessageId of bucket.ids) {
              const currentMessage = bucket.byId[currentMessageId];
              if (currentMessage?.temporaryId === temporaryId) {
                foundMessageKey = currentMessageId;
                break;
              }
            }
          }

          const optimisticMessage = foundMessageKey ? bucket.byId[foundMessageKey] : null;
          const mergedMessage = {
            ...(optimisticMessage || {}),
            ...(existingMessage || {}),
            ...message,
            id: message.id,
            temporaryId:
              optimisticMessage?.temporaryId ||
              existingMessage?.temporaryId ||
              temporaryId ||
              null,
            attachments:
              message.attachments?.length > 0
                ? message.attachments
                : (optimisticMessage?.attachments || existingMessage?.attachments || []),
            isOptimistic: false,
            status: message.status || existingMessage?.status || 'SENT',
          };

          if (foundMessageKey && foundMessageKey !== message.id) {
            delete bucket.byId[foundMessageKey];
          }

          bucket.byId[message.id] = mergedMessage;

          if (foundMessageKey) {
            const tempIndex = bucket.ids.indexOf(foundMessageKey);
            if (tempIndex >= 0) {
              bucket.ids[tempIndex] = message.id;
            }
          }

          if (!bucket.ids.includes(message.id)) {
            bucket.ids.push(message.id);
          }

          bucket.ids = [...new Set(bucket.ids)];
          bucket.ids.sort((a, b) => {
            const ma = bucket.byId[a];
            const mb = bucket.byId[b];
            const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
            const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
            return mbTime - maTime;
          });

          const createdAt = mergedMessage?.createdAt || new Date().toISOString();
          upsertRooms(state, [{ id: roomId, updatedAt: createdAt, lastMessage: mergedMessage }]);
          updateMessageCache(roomId, bucket);
        })
        .addCase(sendPoll.fulfilled, (state, action) => {
          // Работаем как sendVoice.fulfilled - обновляем оптимистичное сообщение
          const payload = action.payload;
          const message = payload?.message || payload;
          const temporaryId = payload?.temporaryId || action.meta?.arg?.temporaryId;
          const roomId = message?.roomId;
          
          if (!roomId || !message || !message.id) return;
          if (dropSuppressedOutgoingMessage(state, {
            message,
            temporaryId,
            roomId,
            suppressedBecauseDeleted: payload?.suppressedBecauseDeleted,
          })) return;
          
          ensureRoomBucket(state, roomId);
          
          // Проверяем, не существует ли уже сообщение с таким id (пришло через WebSocket)
          const messageAlreadyExists = state.messages[roomId].byId[message.id];
          
          const bucket = state.messages[roomId];
          let foundMessageKey = null;

          if (temporaryId && bucket.byId[temporaryId]) {
            foundMessageKey = temporaryId;
          } else if (temporaryId) {
            for (const currentMessageId of bucket.ids) {
              const currentMessage = bucket.byId[currentMessageId];
              if (currentMessage?.temporaryId === temporaryId) {
                foundMessageKey = currentMessageId;
                break;
              }
            }
          }

          const optimisticMessage = foundMessageKey ? bucket.byId[foundMessageKey] : null;
          const mergedMessage = {
            ...(optimisticMessage || {}),
            ...(messageAlreadyExists || {}),
            ...message,
            id: message.id,
            temporaryId:
              optimisticMessage?.temporaryId ||
              messageAlreadyExists?.temporaryId ||
              temporaryId ||
              null,
            isOptimistic: false,
            status: message.status || messageAlreadyExists?.status || 'SENT',
          };

          if (foundMessageKey && foundMessageKey !== message.id) {
            delete bucket.byId[foundMessageKey];
          }

          bucket.byId[message.id] = mergedMessage;

          if (foundMessageKey) {
            const tempIndex = bucket.ids.indexOf(foundMessageKey);
            if (tempIndex >= 0) {
              bucket.ids[tempIndex] = message.id;
            }
          }

          if (!bucket.ids.includes(message.id)) {
            bucket.ids.push(message.id);
          }

          bucket.ids = [...new Set(bucket.ids)];

          const createdAt = mergedMessage?.createdAt || new Date().toISOString();
          upsertRooms(state, [{ id: roomId, updatedAt: createdAt, lastMessage: mergedMessage }]);
          updateMessageCache(roomId, bucket);
        })
        .addCase(sendVoice.fulfilled, (state, action) => {
          const payload = action.payload;
          const message = payload?.message || payload;
          const temporaryId = payload?.temporaryId || action.meta?.arg?.temporaryId;
          const roomId = message?.roomId;
          
          if (!roomId || !message || !message.id) return;
          if (dropSuppressedOutgoingMessage(state, {
            message,
            temporaryId,
            roomId,
            suppressedBecauseDeleted: payload?.suppressedBecauseDeleted,
          })) return;
          
          ensureRoomBucket(state, roomId);

          const bucket = state.messages[roomId];
          const existingMessage = bucket.byId[message.id];
          let foundMessageKey = null;

          if (temporaryId && bucket.byId[temporaryId]) {
            foundMessageKey = temporaryId;
          } else if (temporaryId) {
            for (const currentMessageId of bucket.ids) {
              const currentMessage = bucket.byId[currentMessageId];
              if (currentMessage?.temporaryId === temporaryId) {
                foundMessageKey = currentMessageId;
                break;
              }
            }
          }

          const optimisticMessage = foundMessageKey ? bucket.byId[foundMessageKey] : null;
          const mergedMessage = {
            ...(optimisticMessage || {}),
            ...(existingMessage || {}),
            ...message,
            id: message.id,
            temporaryId:
              optimisticMessage?.temporaryId ||
              existingMessage?.temporaryId ||
              temporaryId ||
              null,
            attachments:
              message.attachments?.length > 0
                ? message.attachments
                : (optimisticMessage?.attachments || existingMessage?.attachments || []),
            isOptimistic: false,
            status: message.status || existingMessage?.status || 'SENT',
          };

          if (foundMessageKey && foundMessageKey !== message.id) {
            delete bucket.byId[foundMessageKey];
          }

          bucket.byId[message.id] = mergedMessage;

          if (foundMessageKey) {
            const tempIndex = bucket.ids.indexOf(foundMessageKey);
            if (tempIndex >= 0) {
              bucket.ids[tempIndex] = message.id;
            }
          }

          if (!bucket.ids.includes(message.id)) {
            bucket.ids.push(message.id);
          }

          bucket.ids = [...new Set(bucket.ids)];
          bucket.ids.sort((a, b) => {
            const ma = bucket.byId[a];
            const mb = bucket.byId[b];
            const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
            const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
            return mbTime - maTime;
          });

          const createdAt = mergedMessage?.createdAt || new Date().toISOString();
          upsertRooms(state, [{ id: roomId, updatedAt: createdAt, lastMessage: mergedMessage }]);
          updateMessageCache(roomId, bucket);
        })
        .addCase(sendVideo.fulfilled, (state, action) => {
          const payload = action.payload;
          const message = payload?.message || payload;
          const temporaryId = payload?.temporaryId || action.meta?.arg?.temporaryId;
          const roomId = message?.roomId;

          if (!roomId || !message || !message.id) return;
          if (dropSuppressedOutgoingMessage(state, {
            message,
            temporaryId,
            roomId,
            suppressedBecauseDeleted: payload?.suppressedBecauseDeleted,
          })) return;

          ensureRoomBucket(state, roomId);

          const bucket = state.messages[roomId];
          const existingMessage = bucket.byId[message.id];
          let foundMessageKey = null;

          if (temporaryId && bucket.byId[temporaryId]) {
            foundMessageKey = temporaryId;
          } else if (temporaryId) {
            for (const currentMessageId of bucket.ids) {
              const currentMessage = bucket.byId[currentMessageId];
              if (currentMessage?.temporaryId === temporaryId) {
                foundMessageKey = currentMessageId;
                break;
              }
            }
          }

          const optimisticMessage = foundMessageKey ? bucket.byId[foundMessageKey] : null;
          const mergedMessage = {
            ...(optimisticMessage || {}),
            ...(existingMessage || {}),
            ...message,
            id: message.id,
            temporaryId:
              optimisticMessage?.temporaryId ||
              existingMessage?.temporaryId ||
              temporaryId ||
              null,
            attachments:
              message.attachments?.length > 0
                ? message.attachments
                : (optimisticMessage?.attachments || existingMessage?.attachments || []),
            isOptimistic: false,
            status: message.status || existingMessage?.status || 'SENT',
          };

          if (foundMessageKey && foundMessageKey !== message.id) {
            delete bucket.byId[foundMessageKey];
          }

          bucket.byId[message.id] = mergedMessage;

          if (foundMessageKey) {
            const tempIndex = bucket.ids.indexOf(foundMessageKey);
            if (tempIndex >= 0) {
              bucket.ids[tempIndex] = message.id;
            }
          }

          if (!bucket.ids.includes(message.id)) {
            bucket.ids.push(message.id);
          }

          bucket.ids = [...new Set(bucket.ids)];
          bucket.ids.sort((a, b) => {
            const ma = bucket.byId[a];
            const mb = bucket.byId[b];
            const maTime = ma?.createdAt ? new Date(ma.createdAt).getTime() : 0;
            const mbTime = mb?.createdAt ? new Date(mb.createdAt).getTime() : 0;
            return mbTime - maTime;
          });

          const createdAt = mergedMessage?.createdAt || new Date().toISOString();
          upsertRooms(state, [{ id: roomId, updatedAt: createdAt, lastMessage: mergedMessage }]);
          updateMessageCache(roomId, bucket);
        })
        .addCase(sendProduct.fulfilled, (state, action) => {
          const message = action.payload?.message || action.payload;
          const roomId = message?.roomId;
          if (!roomId) return;
          const createdAt4 = message?.createdAt || new Date().toISOString();
          upsertRooms(state, [{ id: roomId, updatedAt: createdAt4, lastMessage: message }]);
          ensureRoomBucket(state, roomId);
          upsertMessagesDesc(state.messages[roomId], [message], state);
          updateMessageCache(roomId, state.messages[roomId]);
        })
        .addCase(sendStop.fulfilled, (state, action) => {
          const message = action.payload?.message || action.payload;
          const roomId = message?.roomId;
          if (!roomId) return;
          const createdAt5 = message?.createdAt || new Date().toISOString();
          upsertRooms(state, [{ id: roomId, updatedAt: createdAt5, lastMessage: message }]);
          ensureRoomBucket(state, roomId);
          upsertMessagesDesc(state.messages[roomId], [message], state);
          updateMessageCache(roomId, state.messages[roomId]);
        })
        .addCase(sendWarehouse.fulfilled, (state, action) => {
          const message = action.payload?.message || action.payload;
          const roomId = message?.roomId;
          if (!roomId) return;
          const createdAt6 = message?.createdAt || new Date().toISOString();
          upsertRooms(state, [{ id: roomId, updatedAt: createdAt6, lastMessage: message }]);
          ensureRoomBucket(state, roomId);
          upsertMessagesDesc(state.messages[roomId], [message], state);
          updateMessageCache(roomId, state.messages[roomId]);
        })
        .addCase(sendContact.fulfilled, (state, action) => {
          // Работаем как sendVoice.fulfilled и sendImages.fulfilled - обновляем оптимистичное сообщение
          const payload = action.payload;
          // Поддерживаем оба формата: { message, temporaryId } и просто message
          const message = payload?.message || payload;
          const temporaryId = payload?.temporaryId || action.meta?.arg?.temporaryId;
          const roomId = message?.roomId;
          
          if (!roomId || !message || !message.id) return;
          if (dropSuppressedOutgoingMessage(state, {
            message,
            temporaryId,
            roomId,
            suppressedBecauseDeleted: payload?.suppressedBecauseDeleted,
          })) return;
          
          ensureRoomBucket(state, roomId);
          
          // Проверяем, не существует ли уже сообщение с таким id (пришло через WebSocket)
          const messageAlreadyExists = state.messages[roomId].byId[message.id];
          
          // Если использовались оптимистичные обновления, находим и удаляем временное сообщение
          if (temporaryId && state.messages[roomId]) {
            let foundMessageKey = null;
            
            if (state.messages[roomId].byId[temporaryId]) {
              foundMessageKey = temporaryId;
            } else {
              // Ищем по temporaryId в других сообщениях
              for (const messageId of state.messages[roomId].ids) {
                const msg = state.messages[roomId].byId[messageId];
                if (msg?.temporaryId === temporaryId && msg?.isOptimistic) {
                  foundMessageKey = messageId;
                  break;
                }
              }
            }
            
            if (foundMessageKey && foundMessageKey !== message.id) {
              // Удаляем временное сообщение
              delete state.messages[roomId].byId[foundMessageKey];
              const tempIndex = state.messages[roomId].ids.indexOf(foundMessageKey);
              if (tempIndex >= 0) {
                state.messages[roomId].ids.splice(tempIndex, 1);
              }
            }
          }
          
          // Если сообщение уже существует (пришло через WebSocket), не добавляем его снова
          if (messageAlreadyExists && !messageAlreadyExists.isOptimistic) {
            return;
          }
          
          // Обновляем оптимистичное сообщение или добавляем новое
          if (temporaryId && state.messages[roomId].byId[temporaryId]) {
            // Обновляем существующее оптимистичное сообщение
            const oldMessage = state.messages[roomId].byId[temporaryId];
            const updatedMessage = {
              ...oldMessage,
              ...message,
              id: message.id,
              temporaryId: oldMessage.temporaryId,
              isOptimistic: false,
              status: message.status || 'SENT'
            };
            
            // Если ключ изменился (temporaryId -> serverId), переносим данные
            if (temporaryId !== message.id) {
              delete state.messages[roomId].byId[temporaryId];
              state.messages[roomId].byId[message.id] = updatedMessage;
              
              // Заменяем ключ в массиве ids
              const tempIndex = state.messages[roomId].ids.indexOf(temporaryId);
              if (tempIndex >= 0) {
                state.messages[roomId].ids[tempIndex] = message.id;
              } else {
                state.messages[roomId].ids.push(message.id);
              }
            } else {
              state.messages[roomId].byId[message.id] = updatedMessage;
            }
          } else {
            // Добавляем новое сообщение
            upsertMessagesDesc(state.messages[roomId], [message], state);
          }
          
          const createdAt7 = message?.createdAt || new Date().toISOString();
          upsertRooms(state, [{ id: roomId, updatedAt: createdAt7, lastMessage: message }]);
          updateMessageCache(roomId, state.messages[roomId]);
        })
        .addCase(deleteMessage.fulfilled, (state, action) => {
            const { messageId, roomId: rid, deletedForAll, currentUserId, temporaryId, localOnly } = action.payload;

            // Если указан roomId, используем его, иначе ищем по messageId
            const roomId = rid || Object.keys(state.messages).find(r =>
                state.messages[r]?.byId?.[messageId] ||
                (temporaryId && state.messages[r]?.byId?.[temporaryId])
            );

            rememberDeletedMessage(state, {
                temporaryId,
                messageId,
                roomId,
                forAll: deletedForAll,
                currentUserId,
            });

            if (!roomId) {
                return;
            }

            ensureRoomBucket(state, roomId);

            // Пока картинка ещё грузится, в ленте может лежать и temp-id, и уже
            // пришедшая серверная копия. Убираем обе, иначе ответ sendImages вернёт пузырь.
            if (deletedForAll || localOnly) {
                removeMatchingMessages(state, roomId, { messageId, temporaryId });

                if (messageId && !isTemporaryMessageId(messageId)) {
                    chatCacheService.removeMessageFromCache(roomId, messageId).catch((error) => {
                        if (__DEV__) {
                            console.warn('⚠️ deleteMessage.fulfilled: Failed to remove message from cache:', error);
                        }
                    });
                }
            } else {
                const message = state.messages[roomId].byId[messageId];
                if (message) {
                    if (!message.hiddenForUserIds) {
                        message.hiddenForUserIds = [];
                    }

                    // Добавляем текущего пользователя в список скрытых
                    if (currentUserId && !message.hiddenForUserIds.includes(currentUserId)) {
                        message.hiddenForUserIds.push(currentUserId);
                    }
                }
                if (temporaryId) {
                    removeMatchingMessages(state, roomId, { temporaryId, messageId: temporaryId });
                }
            }

            // Обновляем кэш сообщений для синхронизации состояния
            updateMessageCache(roomId, state.messages[roomId]);
        })
        .addCase(markAsRead.pending, (state, action) => {
          const roomId = action.meta?.arg?.roomId;
          if (roomId == null || roomId === '') return;
          const normalizedId = Number(roomId);
          state.unreadByRoomId[normalizedId] = 0;
          if (!state.lastMarkedReadAtByRoomId) {
            state.lastMarkedReadAtByRoomId = {};
          }
          state.lastMarkedReadAtByRoomId[normalizedId] = Date.now();
          if (String(roomId) !== String(normalizedId)) {
            delete state.unreadByRoomId[roomId];
          }
        })
        .addCase(markAsRead.fulfilled, (state, action) => {
          const { roomId } = action.payload;
          const normalizedId = Number(roomId);
          state.unreadByRoomId[normalizedId] = 0;
          if (!state.lastMarkedReadAtByRoomId) {
            state.lastMarkedReadAtByRoomId = {};
          }
          state.lastMarkedReadAtByRoomId[normalizedId] = Date.now();
          if (String(roomId) !== String(normalizedId)) {
            delete state.unreadByRoomId[roomId];
          }

          const currentUserId = action.meta?.arg?.currentUserId;
          const roomMessages = state.messages[roomId];

          if (roomMessages?.byId && currentUserId) {
            Object.values(roomMessages.byId).forEach(message => {
              if (message && message.senderId !== currentUserId) {
                if (message.status === 'SENT' || message.status === 'DELIVERED') {
                  message.status = 'read';
                }
              }
            });
          }
        })
        .addCase(createRoom.fulfilled, (state, action) => {
          const room = action.payload;
          upsertRooms(state, [room]);
        })
        .addCase(updateRoom.fulfilled, (state, action) => {
          const room = action.payload;
          upsertRooms(state, [room]);
        })
        .addCase(toggleGlobalPin.fulfilled, (state, action) => {
          const room = action.payload;
          upsertRooms(state, [room]);
        })
        .addCase(addMembers.fulfilled, (state) => {})
        .addCase(removeMember.fulfilled, (state) => {})
        .addCase(removeMembers.fulfilled, (state) => {})

        .addCase(deleteRoom.fulfilled, (state, action) => {
            const { roomId } = action.payload;

            delete state.rooms.byId[roomId];
            state.rooms.ids = state.rooms.ids.filter(id => id !== roomId);
            delete state.messages[roomId];
            delete state.unreadByRoomId[roomId];
            delete state.typingByRoomId[roomId];

            if (state.activeRoomId === roomId) {
                state.activeRoomId = null;
            }

            try {
                chatCacheService.clearRoomCache(roomId);
            } catch (e) {
                // Ошибка очистки кэша сообщений
            }
        })
        .addCase(leaveRoom.fulfilled, (state, action) => {
            const { roomId } = action.payload;

            delete state.rooms.byId[roomId];
            state.rooms.ids = state.rooms.ids.filter(id => id !== roomId);
            delete state.messages[roomId];
            delete state.unreadByRoomId[roomId];
            delete state.typingByRoomId[roomId];

            if (state.activeRoomId === roomId) {
                state.activeRoomId = null;
            }

            try {
                chatCacheService.clearRoomCache(roomId);
            } catch (e) {
                // Ошибка очистки кэша сообщений
            }
        })
        .addCase(fetchRoomAvatar.fulfilled, (state, action) => {
          const { roomId, user, avatar } = action.payload || {};
          if (!roomId || !user) return;

          state.avatarFetchAttemptedByRoomId[roomId] = true;

          const userId = user?.id;
          if (userId) {
            upsertParticipant(state, { ...user, avatar });
          }

          const room = state.rooms.byId[roomId];
          if (!room || !Array.isArray(room.participants)) return;
          const idx = room.participants.findIndex(p => (p?.userId ?? p?.user?.id ?? p?.id) === userId);
          if (idx >= 0) {
            const updated = { ...room.participants[idx] };
            updated.user = { ...(updated.user || {}), ...user };
            if (avatar && !updated.user.avatar) updated.user.avatar = avatar;
            room.participants[idx] = updated;
          }
        })
        .addCase(fetchRoomAvatar.rejected, (state, action) => {
          const roomId = action.meta?.arg;
          if (roomId) state.avatarFetchAttemptedByRoomId[roomId] = true;
        })
        .addCase(updateMessageStatus, (state, action) => {
            const { roomId, messageId, status, deliveredAt, readAt, updatedBy } = action.payload;

            // Update message status in messages store
            if (state.messages[roomId]?.byId[messageId]) {
                const message = state.messages[roomId].byId[messageId];
                message.status = status;
                if (deliveredAt) message.deliveredAt = deliveredAt;
                if (readAt) message.readAt = readAt;
            }

            // Update lastMessage status in room if this is the last message
            const room = state.rooms.byId[roomId];
            if (room?.lastMessage?.id === messageId) {
                room.lastMessage.status = status;
                if (deliveredAt) room.lastMessage.deliveredAt = deliveredAt;
                if (readAt) room.lastMessage.readAt = readAt;
            }
        });
  },
});

export const {
  stopRoomsPagination,
  setActiveRoom,
  tickTime,
  setTyping,
  setTypingActivity,
  setLastActivityType,
  receiveSocketMessage,
  receiveMessage,
  receiveMessageDeleted,
  receiveMessageUpdated,
  updateMessageStatus,
  updateMessageReactions,
  updateUserOnlineStatus,
  setConnectionStatus,
  addOptimisticMessage,
  markOptimisticMessageFailed,
  updateOptimisticMessage,
  updateMessageRetryCount,
  updateVideoUploadProgress,
  cancelFailedMessage,
  handleRoomDeleted,
  hydrateRooms,
  hydrateRoomMessages,
  updatePollInMessage,
  updateRoomFromSocket,
} = chatSlice.actions;
export default chatSlice.reducer;