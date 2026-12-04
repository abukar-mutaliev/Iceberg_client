import { createAsyncThunk } from '@reduxjs/toolkit';
import ChatApi from '@entities/chat/api/chatApi';
import { chatCacheService } from '../../lib/chatCacheService';
import { enrichStopChatMessageFromStore } from '../../lib/enrichStopChatMessageFromStore';
import { isTemporaryMessageId } from '../messageState';
import { findBucketMessage, findServerIdForTemporary } from './sendSupport';

export const fetchMessages = createAsyncThunk(
    'chat/fetchMessages',
    async ({ roomId, limit = 100, cursorId = null, direction = 'backward' }, { rejectWithValue, getState }) => {
      const normalizedRoomId = roomId != null && roomId !== '' ? String(roomId) : null;
      if (!normalizedRoomId) {
        return rejectWithValue('roomId required');
      }

      const { auth } = getState();
      if (!auth?.user?.id || !auth?.tokens?.accessToken) {
        return rejectWithValue('Требуется авторизация');
      }

      try {
        const params = { limit };
        if (cursorId) params.cursorId = cursorId;
        if (direction) params.direction = direction;

        const res = await ChatApi.getMessages(roomId, params);
        let messages = res?.data?.messages || res?.data?.data || res?.data || [];
        const hasMore = (res?.data?.pagination?.hasMore ?? (messages.length >= limit));

        // Нормализуем waveform для голосовых сообщений
        messages = messages.map(message => {
          if (message.type === 'VOICE' && message.attachments?.length > 0) {
            const normalizedAttachments = message.attachments.map(attachment => {
              if (attachment.type === 'VOICE' && attachment.waveform !== undefined && attachment.waveform !== null) {
                // Нормализуем waveform: если это строка, пытаемся распарсить
                let normalizedWaveform = attachment.waveform;
                
                if (typeof normalizedWaveform === 'string') {
                  try {
                    const parsed = JSON.parse(normalizedWaveform);
                    if (Array.isArray(parsed)) {
                      normalizedWaveform = parsed;
                    }
                  } catch {
                    // Если не JSON, возможно это строка с числами через запятую
                    try {
                      const parsed = normalizedWaveform.split(',').map(v => parseFloat(v.trim())).filter(v => !isNaN(v));
                      if (parsed.length > 0) {
                        normalizedWaveform = parsed;
                      }
                    } catch {
                      // Игнорируем ошибки
                    }
                  }
                }
                // Если waveform - это массив, оставляем как есть
                
                return {
                  ...attachment,
                  waveform: normalizedWaveform
                };
              }
              return attachment;
            });
            
            return {
              ...message,
              attachments: normalizedAttachments
            };
          }
          return message;
        });

        messages = messages.map((m) =>
          enrichStopChatMessageFromStore(m, getState())
        );

        if (!cursorId) {
          try {
            // Фильтруем временные сообщения перед сохранением в кэш
            const messagesToCache = messages.filter(msg => {
              // Сохраняем только сообщения с реальным ID (не temporaryId)
              return msg.id && typeof msg.id === 'number' && !msg.temporaryId;
            });
            
            if (messagesToCache.length > 0) {
              await chatCacheService.saveMessages(roomId, messagesToCache);
            }
            
            // Фоновое кэширование медиа-файлов
            messages.forEach(msg => {
              if (msg.attachments?.length > 0) {
                msg.attachments.forEach(att => {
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
          } catch {}
        }

        return { roomId, messages, hasMore };
      } catch (e) {
        // Проверяем, является ли ошибка 404 (комната не найдена/удалена)
        const isNotFound = e?.response?.status === 404 || 
                          e?.status === 404 || 
                          e?.message?.includes('не найдена') || 
                          e?.message?.includes('not found') ||
                          e?.message?.includes('404');
        
        return rejectWithValue({ 
          message: e.message || 'Ошибка загрузки сообщений',
          roomId,
          isNotFound
        });
      }
    }
);

export const deleteMessage = createAsyncThunk(
    'chat/deleteMessage',
    async ({ messageId, forAll = false, currentUserId, roomId, temporaryId }, { rejectWithValue, getState }) => {
        const bucket = roomId != null ? getState()?.chat?.messages?.[roomId] : null;
        const stored = findBucketMessage(bucket, messageId);
        const resolvedTemporaryId =
            temporaryId ||
            stored?.temporaryId ||
            (isTemporaryMessageId(stored?.id) ? stored.id : null) ||
            (isTemporaryMessageId(messageId) ? messageId : null);

        let serverId = null;
        if (stored?.id != null && !isTemporaryMessageId(stored.id)) {
            serverId = stored.id;
        } else if (messageId != null && !isTemporaryMessageId(messageId)) {
            serverId = messageId;
        } else {
            serverId = findServerIdForTemporary(bucket, resolvedTemporaryId);
        }

        // Сообщение ещё не доехало до сервера. Локально убираем его и
        // запоминаем temporaryId, чтобы ответ отправки не вернул пузырь.
        if (serverId == null) {
            return {
                messageId,
                roomId,
                deletedForAll: !!forAll,
                currentUserId,
                temporaryId: resolvedTemporaryId,
                localOnly: true,
            };
        }

        try {
            await ChatApi.deleteMessage(serverId, { forAll });
            return {
                messageId: serverId,
                roomId,
                deletedForAll: !!forAll,
                currentUserId,
                temporaryId: resolvedTemporaryId,
            };
        } catch (e) {
            const status = e?.response?.status;
            const isNotFound = status === 404 || /Сообщение не найдено/i.test(e?.response?.data?.message || e?.message || '');
            if (isNotFound) {
                return {
                    messageId: serverId,
                    roomId,
                    deletedForAll: true,
                    currentUserId,
                    temporaryId: resolvedTemporaryId,
                    notFound: true
                };
            }
            return rejectWithValue(e.message || 'Ошибка удаления сообщения');
        }
    }
);

export const hideMessage = createAsyncThunk(
    'chat/hideMessage',
    async ({ messageId }, { rejectWithValue }) => {
      try {
        const res = await ChatApi.hideMessage(messageId);
        return res?.data?.data || { messageId };
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка скрытия сообщения');
      }
    }
);

export const markAsRead = createAsyncThunk(
    'chat/markAsRead',
    async ({ roomId }, { rejectWithValue, getState }) => {
      const normalizedRoomId = roomId != null && roomId !== '' ? String(roomId) : null;
      if (!normalizedRoomId) {
        return rejectWithValue('roomId required');
      }

      const { auth } = getState();
      if (!auth?.user?.id || !auth?.tokens?.accessToken) {
        return rejectWithValue('Требуется авторизация');
      }

      try {
        await ChatApi.markAsRead(normalizedRoomId);
        return { roomId: normalizedRoomId };
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка отметки прочтения');
      }
    }
);

export const addReaction = createAsyncThunk(
    'chat/addReaction',
    async ({ messageId, emoji }, { rejectWithValue }) => {
      try {
        const res = await ChatApi.addReaction(messageId, emoji);
        return {
          messageId,
          reactions: res?.data?.data?.reactions || res?.data?.reactions || []
        };
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка добавления реакции');
      }
    }
);

export const removeReaction = createAsyncThunk(
    'chat/removeReaction',
    async ({ messageId, emoji }, { rejectWithValue }) => {
      try {
        const res = await ChatApi.removeReaction(messageId, emoji);
        return {
          messageId,
          reactions: res?.data?.data?.reactions || res?.data?.reactions || []
        };
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка удаления реакции');
      }
    }
);
