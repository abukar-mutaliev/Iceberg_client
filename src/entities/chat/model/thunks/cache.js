import { createAsyncThunk } from '@reduxjs/toolkit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ChatApi from '@entities/chat/api/chatApi';
import { chatCacheService } from '../../lib/chatCacheService';
import { enrichStopChatMessageFromStore } from '../../lib/enrichStopChatMessageFromStore';

const CACHE_KEYS = {
  ROOMS: 'chat.rooms',
  roomMessages: (roomId) => `chat.messages.${roomId}`,
};

export const loadRoomsCache = createAsyncThunk('chat/loadRoomsCache', async (_, { rejectWithValue }) => {
  try {
    // Сначала пробуем новый ChatCacheService
    const rooms = await chatCacheService.getRooms();
    if (rooms.length > 0) {
      return { rooms };
    }
    
    // Fallback на старый AsyncStorage
    const raw = await AsyncStorage.getItem(CACHE_KEYS.ROOMS);
    const oldRooms = raw ? JSON.parse(raw) : [];
    
    // Мигрируем в новый формат
    if (oldRooms.length > 0) {
      await chatCacheService.saveRooms(oldRooms);
    }
    
    return { rooms: oldRooms };
  } catch (e) {
    return rejectWithValue(e.message || 'Ошибка чтения кэша комнат');
  }
});

// Загрузка сообщений комнаты из кэша
export const loadRoomMessagesCache = createAsyncThunk('chat/loadRoomMessagesCache', async ({ roomId }, { rejectWithValue, getState }) => {
  try {
    // Сначала пробуем новый ChatCacheService
    const messages = await chatCacheService.getMessages(roomId);
    if (messages.length > 0) {
      const state = getState();
      const enriched = messages.map((m) => enrichStopChatMessageFromStore(m, state));
      return { roomId, messages: enriched };
    }
    
    // Fallback на старый AsyncStorage
    const raw = await AsyncStorage.getItem(CACHE_KEYS.roomMessages(roomId));
    const oldMessages = raw ? JSON.parse(raw) : [];
    
    // Мигрируем в новый формат
    if (oldMessages.length > 0) {
      await chatCacheService.saveMessages(roomId, oldMessages);
    }
    
    const state = getState();
    const enriched = oldMessages.map((m) => enrichStopChatMessageFromStore(m, state));
    return { roomId, messages: enriched };
  } catch (e) {
    return rejectWithValue(e.message || 'Ошибка чтения кэша сообщений');
  }
});

// Синхронизация данных с сервером (подгрузка новых сообщений)
export const syncChatData = createAsyncThunk('chat/syncChatData', async ({ roomId }, { rejectWithValue, getState }) => {
  try {
    const state = getState();
    const bucket = state.chat.messages[roomId];
    const lastMessage = bucket?.ids.length > 0 ? bucket.byId[bucket.ids[0]] : null;
    const lastSyncTime = lastMessage?.createdAt || null;
    
    // Загружаем новые сообщения с сервера
    const res = await ChatApi.getMessages(roomId, { 
      limit: 50,
      ...(lastSyncTime && { after: lastSyncTime })
    });
    
    let messages = res?.data?.messages || res?.data?.data || res?.data || [];
    messages = messages.map((m) =>
      enrichStopChatMessageFromStore(m, getState())
    );
    
    // Сохраняем новые сообщения в кэш
    if (messages.length > 0) {
      const existingMessages = await chatCacheService.getMessages(roomId);
      const allMessages = [...messages, ...existingMessages];
      
      // Удаляем дубликаты по id
      const uniqueMessages = allMessages.filter((msg, index, self) => 
        index === self.findIndex(m => m.id === msg.id)
      );
      
      await chatCacheService.saveMessages(roomId, uniqueMessages);
    }
    
    return { roomId, messages, hasMore: messages.length >= 50 };
  } catch (e) {
    return rejectWithValue(e.message || 'Ошибка синхронизации');
  }
});

// Предзагрузка медиа-файлов для комнаты
export const preloadRoomMedia = createAsyncThunk('chat/preloadRoomMedia', async ({ roomId }, { getState }) => {
  try {
    const state = getState();
    const bucket = state.chat.messages[roomId];
    if (!bucket) return { roomId, cached: 0 };
    
    const messages = bucket.ids.map(id => bucket.byId[id]).filter(Boolean);
    let cachedCount = 0;
    
    for (const msg of messages) {
      if (msg.attachments?.length > 0) {
        for (const att of msg.attachments) {
          if (att.path) {
            try {
              if (att.type === 'VOICE') {
                await chatCacheService.cacheAudio(att.path);
                cachedCount++;
              } else if (att.type === 'IMAGE') {
                await chatCacheService.cacheImage(att.path);
                cachedCount++;
              }
            } catch (e) {
              // Продолжаем кэширование других файлов
            }
          }
        }
      }
    }
    
    return { roomId, cached: cachedCount };
  } catch (e) {
    return { roomId, cached: 0, error: e.message };
  }
});
