import { createAsyncThunk } from '@reduxjs/toolkit';
import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import ChatApi from '@entities/chat/api/chatApi';
import { waitForConnection } from '@shared/api/retryHelper';
import { finishSendUnlessDeleted } from './sendSupport';
import { CHAT_VIDEO_MAX_BYTES, CHAT_VIDEO_NOTE_MAX_BYTES } from '../../lib/chatVideoLimits';
import { enrichStopChatMessageFromStore } from '../../lib/enrichStopChatMessageFromStore';

const chatSliceActions = () => require('../slice');

const isNetworkError = (error) => {
  if (!error) return false;
  
  const errorMessage = (error.message || '').toLowerCase();
  const errorCode = error.code || error.response?.status;
  
  // Проверка по коду ошибки
  if (errorCode === 'ECONNABORTED' || 
      errorCode === 'ERR_NETWORK' ||
      errorCode === 'ERR_INTERNET_DISCONNECTED' ||
      errorCode === 'ETIMEDOUT' ||
      errorCode === 'ENOTFOUND' ||
      errorCode === 'ECONNREFUSED') {
    return true;
  }
  
  // Проверка по статусу HTTP
  if (errorCode === 0 || // Network error
      errorCode === 408 || // Request Timeout
      errorCode === 502 || // Bad Gateway
      errorCode === 503 || // Service Unavailable
      errorCode === 504) { // Gateway Timeout
    return true;
  }
  
  // Проверка по тексту сообщения
  if (errorMessage.includes('network') ||
      errorMessage.includes('network request failed') ||
      errorMessage.includes('сетевым подключением') ||
      errorMessage.includes('timeout') ||
      errorMessage.includes('connection') ||
      errorMessage.includes('failed to fetch') ||
      errorMessage.includes('no internet') ||
      errorMessage.includes('интернет')) {
    return true;
  }
  
  // Проверка отсутствия ответа от сервера
  if (!error.response && errorMessage) {
    return true;
  }
  
  return false;
};

// Безопасный ретрай: повторяем только когда уверены, что запрос ТОЧНО не дошёл
// до сервера. Тайм-аут после отправки тела (ECONNABORTED, 504, 408, 502, 503)
// означает, что сервер мог уже создать сообщение, и без идемпотентности ретрай
// плодит дубли. Идемпотентность есть, но мы всё равно не хотим зря дёргать
// сервер — поэтому ретраим только «истинно офлайн» сценарии.
const isOfflineRetryableError = (error) => {
  if (!error) return false;
  const errorCode = error.code || error.response?.status;
  if (
    errorCode === 'ERR_NETWORK' ||
    errorCode === 'ERR_INTERNET_DISCONNECTED' ||
    errorCode === 'ENOTFOUND' ||
    errorCode === 'ECONNREFUSED'
  ) {
    return true;
  }
  // Network-level ошибка без response И без HTTP-кода — выполнялась локально
  // (offline / DNS / TCP отказ). HTTP 4xx/5xx и axios timeout сюда не попадают.
  if (!error.response && !error.response?.status && errorCode === 0) {
    return true;
  }
  const msg = (error.message || '').toLowerCase();
  if (
    msg.includes('network request failed') ||
    msg.includes('no internet') ||
    msg.includes('сетевым подключением')
  ) {
    return true;
  }
  return false;
};

// Функция задержки для retry
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const waitForNetwork = async (timeoutMs = 20000) => {
  try {
    const connected = await waitForConnection(timeoutMs);
    if (__DEV__ && !connected) {
      console.log('⏳ waitForNetwork: timeout', { timeoutMs });
    }
    return connected;
  } catch (error) {
    return false;
  }
};

export const sendVoice = createAsyncThunk(
    'chat/sendVoice',
async ({ roomId, voice, temporaryId, replyToId, retryCount = 0 }, { rejectWithValue, dispatch, getState }) => {
      // С идемпотентностью сервера (temporaryId) ретрай безопасен, но мы всё
      // равно бережно: 3 попытки, и только когда запрос ТОЧНО не долетел
      // (offline). На тайм-ауты после отправки тела не ретраим — пользователь
      // увидит "Failed" и сможет нажать "Повторить".
      const MAX_RETRIES = 3;
      const RETRY_DELAYS = [1500, 3000, 6000];
      
      try {
        const form = new FormData();
        form.append('type', 'VOICE');
        form.append('duration', voice.duration.toString());
        if (replyToId) {
          form.append('replyToId', replyToId.toString());
        }
        if (temporaryId) {
          form.append('temporaryId', temporaryId);
        }
        
        // Добавляем waveform как JSON строку
        if (voice.waveform && Array.isArray(voice.waveform)) {
          form.append('waveform', JSON.stringify(voice.waveform));
        }

        // Добавляем аудио файл
        const audioFile = {
          uri: Platform.OS === 'android' 
            ? (voice.uri?.startsWith('file://') ? voice.uri : `file://${voice.uri}`)
            : voice.uri,
          type: voice.type || 'audio/aac',
          name: voice.name || `voice_${Date.now()}.aac`
        };

        form.append('voice', audioFile);

        if (__DEV__) {
          console.log('📤 sendVoice: Отправка голосового сообщения', {
            roomId,
            duration: voice.duration,
            durationString: voice.duration.toString(),
            uri: audioFile.uri,
            type: audioFile.type,
            hasTemporaryId: !!temporaryId,
            attempt: retryCount + 1,
            maxRetries: MAX_RETRIES,
            voiceData: voice // ✅ Полный объект voice для проверки
          });
        }

        // Обновляем счётчик попыток в UI
        if (temporaryId && retryCount > 0) {
          dispatch(chatSliceActions().updateMessageRetryCount({
            temporaryId,
            retryCount,
            maxRetries: MAX_RETRIES
          }));
        }

        const res = await ChatApi.sendMessage(roomId, form);
        const serverMessage = res?.data?.data?.message || res?.data?.message || res?.data?.data || res?.data;
        
        if (!serverMessage || !serverMessage.id) {
          throw new Error('Сервер не вернул сообщение');
        }
        
        // Убеждаемся, что у сообщения есть createdAt
        if (!serverMessage.createdAt) {
          serverMessage.createdAt = new Date().toISOString();
        }
        
        if (__DEV__) {
          console.log('✅ sendVoice.fulfilled:', { 
            serverMessage,
            messageId: serverMessage?.id,
            attemptNumber: retryCount + 1,
            hasAttachments: !!serverMessage?.attachments,
            attachmentsCount: serverMessage?.attachments?.length || 0
          });
        }

        // НЕ вызываем updateOptimisticMessage здесь - это будет сделано в fulfilled reducer
        // Это предотвращает проблемы с WebSocket перезаписью (как в sendText.fulfilled)

        return finishSendUnlessDeleted(getState, temporaryId, serverMessage);
      } catch (error) {
        if (__DEV__) {
          console.error('❌ sendVoice error:', {
            error: error.message,
            attempt: retryCount + 1,
            maxRetries: MAX_RETRIES
          });
        }
        
        // Ретраим только истинно офлайн-ошибки. На таймауты / 5xx —
        // помечаем как FAILED, чтобы не плодить лишние HTTP-запросы.
        if (isOfflineRetryableError(error) && retryCount < MAX_RETRIES - 1) {
          const nextRetryCount = retryCount + 1;
          const delayMs = RETRY_DELAYS[retryCount] || 6000;
          
          if (__DEV__) {
            console.log(`🔄 Повторная попытка ${nextRetryCount + 1}/${MAX_RETRIES} через ${delayMs}ms`);
          }
          
          await waitForNetwork(20000);
          
          // Ждём перед повторной попыткой
          await delay(delayMs);
          
          // Рекурсивно вызываем sendVoice с увеличенным счётчиком
          return dispatch(sendVoice({ 
            roomId, 
            voice, 
            temporaryId,
            replyToId,
            retryCount: nextRetryCount 
          })).unwrap();
        }
        
        // Если исчерпаны все попытки или это не offline-ошибка
        if (temporaryId) {
          dispatch(chatSliceActions().markOptimisticMessageFailed({ 
            temporaryId, 
            error: error.message || 'Ошибка отправки голосового сообщения',
            retryCount,
            isRetryable: isNetworkError(error)
          }));
        }
        
        return rejectWithValue({
          message: error.response?.data?.message || 
                   error.message || 
                   'Ошибка отправки голосового сообщения',
          retryCount,
          isRetryable: isNetworkError(error)
        });
      }
    }
);

export const sendText = createAsyncThunk(
    'chat/sendText',
    async ({ roomId, content, temporaryId, replyToId, retryCount = 0 }, { rejectWithValue, dispatch, getState }) => {
      // 3 попытки, ретраим только истинно офлайн-ошибки (см. isOfflineRetryableError).
      // На таймауты / 5xx сообщение помечаем как FAILED — пользователь повторит вручную.
      const MAX_RETRIES = 3;
      const RETRY_DELAYS = [1500, 3000, 6000];
      
      try {
        const form = new FormData();
        form.append('type', 'TEXT');
        form.append('content', content);
        if (replyToId) {
          form.append('replyToId', replyToId.toString());
        }
        // Идемпотентный ключ для дедупликации на сервере — даже если ретрай
        // создаст второй HTTP-запрос, сервер вернёт уже созданное сообщение.
        if (temporaryId) {
          form.append('temporaryId', temporaryId);
        }
        
        // Обновляем счётчик попыток в UI
        if (temporaryId && retryCount > 0) {
          dispatch(chatSliceActions().updateMessageRetryCount({
            temporaryId,
            retryCount,
            maxRetries: MAX_RETRIES
          }));
        }
        
        const res = await ChatApi.sendMessage(roomId, form);
        const serverMessage = res?.data?.data?.message || res?.data?.message || res?.data?.data || res?.data;
        
        if (!serverMessage || !serverMessage.id) {
          throw new Error('Сервер не вернул сообщение');
        }
        
        // Убеждаемся, что у сообщения есть createdAt
        if (!serverMessage.createdAt) {
          serverMessage.createdAt = new Date().toISOString();
        }
        
        return finishSendUnlessDeleted(getState, temporaryId, serverMessage);
      } catch (error) {
        if (__DEV__) {
          console.error('❌ sendText error:', {
            error: error.message,
            attempt: retryCount + 1,
            maxRetries: MAX_RETRIES,
            isNetworkError: isNetworkError(error),
            isOfflineRetryable: isOfflineRetryableError(error)
          });
        }
        
        // Ретраим только истинно офлайн-ошибки
        if (isOfflineRetryableError(error) && retryCount < MAX_RETRIES - 1) {
          const nextRetryCount = retryCount + 1;
          const delayMs = RETRY_DELAYS[retryCount] || 6000;
          
          if (__DEV__) {
            console.log(`🔄 Повторная попытка отправки текста ${nextRetryCount + 1}/${MAX_RETRIES} через ${delayMs}ms`);
          }
          
          await waitForNetwork(20000);
          
          // Ждём перед повторной попыткой
          await delay(delayMs);
          
          // Рекурсивно вызываем sendText с увеличенным счётчиком
          return dispatch(sendText({ 
            roomId, 
            content, 
            temporaryId, 
            replyToId,
            retryCount: nextRetryCount 
          })).unwrap();
        }
        
        // Если исчерпаны все попытки или это не offline-ошибка
        if (temporaryId) {
          dispatch(chatSliceActions().markOptimisticMessageFailed({ 
            temporaryId, 
            error: error.message || 'Ошибка отправки сообщения',
            retryCount,
            isRetryable: isNetworkError(error)
          }));
        }
        
        return rejectWithValue({
          message: error.response?.data?.message || 
                   error.message || 
                   'Ошибка отправки сообщения',
          retryCount,
          isRetryable: isNetworkError(error)
        });
      }
    }
);

export const sendPoll = createAsyncThunk(
    'chat/sendPoll',
    async ({ roomId, pollData, temporaryId, replyToId, retryCount = 0 }, { rejectWithValue, dispatch, getState }) => {
      const MAX_RETRIES = 3;
      const RETRY_DELAYS = [1500, 3000, 6000];
      
      try {
        const form = new FormData();
        form.append('type', 'POLL');
        form.append('content', pollData.question);
        form.append('pollData', JSON.stringify({
          question: pollData.question,
          options: pollData.options,
          allowMultiple: pollData.allowMultiple,
        }));
        if (replyToId) {
          form.append('replyToId', replyToId.toString());
        }
        // Идемпотентный ключ для дедупликации на сервере
        if (temporaryId) {
          form.append('temporaryId', temporaryId);
        }
        
        if (__DEV__) {
          console.log('📤 sendPoll: Отправка опроса', {
            roomId,
            question: pollData.question,
            optionsCount: pollData.options?.length || 0,
            hasTemporaryId: !!temporaryId,
            attempt: retryCount + 1,
            maxRetries: MAX_RETRIES
          });
        }
        
        // Обновляем счётчик попыток в UI
        if (temporaryId && retryCount > 0) {
          dispatch(chatSliceActions().updateMessageRetryCount({
            temporaryId,
            retryCount,
            maxRetries: MAX_RETRIES
          }));
        }
        
        const res = await ChatApi.sendMessage(roomId, form);
        const serverMessage = res?.data?.data?.message || res?.data?.message || res?.data?.data || res?.data;
        
        if (!serverMessage || !serverMessage.id) {
          throw new Error('Сервер не вернул сообщение');
        }
        
        // Убеждаемся, что у сообщения есть createdAt
        if (!serverMessage.createdAt) {
          serverMessage.createdAt = new Date().toISOString();
        }
        
        if (__DEV__) {
          console.log('✅ sendPoll.fulfilled:', {
            serverMessage,
            messageId: serverMessage?.id,
            attemptNumber: retryCount + 1
          });
        }
        
        return finishSendUnlessDeleted(getState, temporaryId, serverMessage);
      } catch (error) {
        if (__DEV__) {
          console.error('❌ sendPoll error:', {
            error: error.message,
            attempt: retryCount + 1,
            maxRetries: MAX_RETRIES,
            isNetworkError: isNetworkError(error),
            isOfflineRetryable: isOfflineRetryableError(error)
          });
        }
        
        // Ретраим только истинно офлайн-ошибки
        if (isOfflineRetryableError(error) && retryCount < MAX_RETRIES - 1) {
          const nextRetryCount = retryCount + 1;
          const delayMs = RETRY_DELAYS[retryCount] || 6000;
          
          if (__DEV__) {
            console.log(`🔄 Повторная попытка отправки опроса ${nextRetryCount + 1}/${MAX_RETRIES} через ${delayMs}ms`);
          }
          
          await waitForNetwork(20000);
          await delay(delayMs);
          
          return dispatch(sendPoll({ 
            roomId, 
            pollData, 
            temporaryId, 
            replyToId,
            retryCount: nextRetryCount 
          })).unwrap();
        }
        
        if (temporaryId) {
          dispatch(chatSliceActions().markOptimisticMessageFailed({ 
            temporaryId, 
            error: error.message || 'Ошибка отправки опроса',
            retryCount,
            isRetryable: isNetworkError(error)
          }));
        }
        
        return rejectWithValue({
          message: error.response?.data?.message || 
                   error.message || 
                   'Ошибка отправки опроса',
          retryCount,
          isRetryable: isNetworkError(error)
        });
      }
    }
);

export const sendImages = createAsyncThunk(
    'chat/sendImages',
    async ({ roomId, files = [], captions = [], temporaryId, replyToId, retryCount = 0 }, { rejectWithValue, dispatch, getState }) => {
      const MAX_RETRIES = 3;
      const RETRY_DELAYS = [1500, 3000, 6000];
      
      try {
        const form = new FormData();
        form.append('type', 'IMAGE');
        if (replyToId) {
          form.append('replyToId', replyToId.toString());
        }
        // Идемпотентный ключ для защиты от дубликатов: на нестабильной сети
        // часто ответ теряется уже после того, как сервер создал сообщение.
        // Сервер дедуплицирует по (senderId, temporaryId) и вернёт уже
        // существующее сообщение вместо создания второго.
        if (temporaryId) {
          form.append('temporaryId', temporaryId);
        }

        const preparedFiles = [];
        for (let i = 0; i < files.length; i += 1) {
          const f = files[i];
          // iOS оставляет исходное имя из галереи (IMG_xxxx.HEIC), даже если
          // пикер и манипулятор уже сохранили JPEG. Сервер смотрит на расширение.
          const jpegName = `chat_${Date.now()}_${i}.jpg`;
          try {
            const uriToProcess = Platform.OS === 'android' && f.uri && !/^(file|content|https?):\/\//.test(f.uri)
                ? `file://${f.uri}`
                : f.uri;
            const result = await ImageManipulator.manipulateAsync(
                uriToProcess,
                [{ resize: { width: 1200 } }],
                { compress: 0.7, format: ImageManipulator.SaveFormat.JPEG }
            );
            preparedFiles.push({ uri: result.uri, name: jpegName, type: 'image/jpeg' });
          } catch {
            const mime = String(f.mimeType || f.type || '').toLowerCase();
            const isPng = mime === 'image/png';
            const isWebp = mime === 'image/webp';
            preparedFiles.push({
              uri: f.uri,
              name: isPng ? `chat_${Date.now()}_${i}.png` : isWebp ? `chat_${Date.now()}_${i}.webp` : jpegName,
              type: isPng ? 'image/png' : isWebp ? 'image/webp' : 'image/jpeg',
            });
          }
        }

        preparedFiles.forEach((file, idx) => {
          form.append('images', file);
          const cap = captions[idx];
          if (cap) form.append('captions[]', cap);
        });

        if (__DEV__) {
          console.log('📤 sendImages: Отправка изображений', {
            roomId,
            filesCount: files.length,
            hasTemporaryId: !!temporaryId,
            attempt: retryCount + 1,
            maxRetries: MAX_RETRIES
          });
        }

        // Обновляем счётчик попыток в UI
        if (temporaryId && retryCount > 0) {
          dispatch(chatSliceActions().updateMessageRetryCount({
            temporaryId,
            retryCount,
            maxRetries: MAX_RETRIES
          }));
        }

        const res = await ChatApi.sendMessage(roomId, form);
        const serverMessage = res?.data?.data?.message || res?.data?.message || res?.data?.data || res?.data;
        
        if (!serverMessage || !serverMessage.id) {
          throw new Error('Сервер не вернул сообщение');
        }
        
        // Убеждаемся, что у сообщения есть createdAt
        if (!serverMessage.createdAt) {
          serverMessage.createdAt = new Date().toISOString();
        }
        
        if (__DEV__) {
          console.log('✅ sendImages.fulfilled:', { 
            serverMessage,
            messageId: serverMessage?.id,
            attemptNumber: retryCount + 1,
            hasAttachments: !!serverMessage?.attachments,
            attachmentsCount: serverMessage?.attachments?.length || 0
          });
        }

        return finishSendUnlessDeleted(getState, temporaryId, serverMessage);
      } catch (error) {
        if (__DEV__) {
          console.error('❌ sendImages error:', {
            error: error.message,
            attempt: retryCount + 1,
            maxRetries: MAX_RETRIES,
            isNetworkError: isNetworkError(error),
            isOfflineRetryable: isOfflineRetryableError(error)
          });
        }
        
        // Ретраим только истинно офлайн-ошибки. Тайм-ауты / 5xx могли долететь
        // до сервера — даже при идемпотентности не хотим зря дёргать аплоад
        // больших файлов несколько раз.
        if (isOfflineRetryableError(error) && retryCount < MAX_RETRIES - 1) {
          const nextRetryCount = retryCount + 1;
          const delayMs = RETRY_DELAYS[retryCount] || 6000;
          
          if (__DEV__) {
            console.log(`🔄 Повторная попытка отправки изображений ${nextRetryCount + 1}/${MAX_RETRIES} через ${delayMs}ms`);
          }
          
          await waitForNetwork(20000);
          await delay(delayMs);
          
          return dispatch(sendImages({ 
            roomId, 
            files, 
            captions,
            temporaryId,
            replyToId,
            retryCount: nextRetryCount 
          })).unwrap();
        }
        
        if (temporaryId) {
          dispatch(chatSliceActions().markOptimisticMessageFailed({ 
            temporaryId, 
            error: error.message || 'Ошибка отправки изображений',
            retryCount,
            isRetryable: isNetworkError(error)
          }));
        }
        
        return rejectWithValue({
          message: error.response?.data?.message || 
                   error.message || 
                   'Ошибка отправки изображений',
          retryCount,
          isRetryable: isNetworkError(error)
        });
      }
    }
);

export const sendProduct = createAsyncThunk(
    'chat/sendProduct',
    async ({ roomId, productId }, { rejectWithValue }) => {
      try {
        const form = new FormData();
        form.append('type', 'PRODUCT');
        form.append('productId', String(productId));
        const res = await ChatApi.sendMessage(roomId, form);
        return res?.data?.data || res?.data;
      } catch (e) {
        const apiMsg = e?.response?.data?.message;
        const firstErr = e?.response?.data?.errors?.[0];
        const msg =
          (typeof apiMsg === 'string' && apiMsg) ||
          (typeof firstErr === 'string' ? firstErr : firstErr?.msg) ||
          (typeof e?.message === 'string' ? e.message : '') ||
          'Ошибка отправки товара';
        return rejectWithValue(msg);
      }
    }
);

export const sendStop = createAsyncThunk(
    'chat/sendStop',
    async ({ roomId, stopId }, { rejectWithValue, getState }) => {
      try {
        const form = new FormData();
        form.append('type', 'STOP');
        form.append('stopId', String(stopId));
        const res = await ChatApi.sendMessage(roomId, form);
        const payload = res?.data?.data || res?.data;
        const rootState = getState();
        if (!payload || typeof payload !== 'object') return payload;
        if (payload.message && typeof payload.message === 'object') {
          return {
            ...payload,
            message: enrichStopChatMessageFromStore(payload.message, rootState),
          };
        }
        const msgLike = payload.id != null ? payload : null;
        if (msgLike && String(payload.type || '').toUpperCase() === 'STOP') {
          return enrichStopChatMessageFromStore(payload, rootState);
        }
        return payload;
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка отправки остановки');
      }
    }
);

export const sendWarehouse = createAsyncThunk(
    'chat/sendWarehouse',
    async ({ roomId, warehouseId }, { rejectWithValue }) => {
      try {
        const form = new FormData();
        form.append('type', 'WAREHOUSE');
        form.append('warehouseId', String(warehouseId));
        const res = await ChatApi.sendMessage(roomId, form);
        return res?.data?.data || res?.data;
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка отправки склада');
      }
    }
);

const isVideoRetryableError = (error) => {
  if (!error) return false;
  const status = error.response?.status;
  if (status === 400 || status === 403 || status === 404 || status === 413) {
    return false;
  }
  if (status === 401 || status === 408 || status === 409 || status === 429 || (status >= 500 && status < 600)) {
    return true;
  }
  return isNetworkError(error);
};

export const sendVideo = createAsyncThunk(
  'chat/sendVideo',
  async ({ roomId, video, type = 'VIDEO', temporaryId, replyToId, content = null, retryCount = 0 }, { rejectWithValue, dispatch, getState }) => {
    const MAX_RETRIES = 8;
    const RETRY_DELAYS = [1000, 2000, 4000, 8000, 16000, 16000, 16000];
    const {
      persistVideoForUpload,
      saveVideoOutboxJob,
      removeVideoOutboxJob,
      uploadChatVideo,
    } = require('../../lib/videoUploadClient');

    try {
      const persisted = video?.uri?.includes('chat_video_outbox')
        ? { uri: video.uri, size: video.size }
        : await persistVideoForUpload(video.uri, temporaryId);

      const job = {
        roomId,
        temporaryId,
        type,
        uri: persisted.uri,
        mimeType: video.mimeType || video.type || 'video/mp4',
        size: persisted.size || video.size,
        duration: video.duration,
        replyToId: replyToId || null,
        content: content || null,
      };
      const maxBytes = type === 'VIDEO_NOTE' ? CHAT_VIDEO_NOTE_MAX_BYTES : CHAT_VIDEO_MAX_BYTES;
      if (job.size && job.size > maxBytes) {
        const sizeError = new Error('Видео слишком большое');
        sizeError.response = { status: 413 };
        throw sizeError;
      }
      await saveVideoOutboxJob(job);

      if (temporaryId && retryCount > 0) {
        dispatch(chatSliceActions().updateMessageRetryCount({
          temporaryId,
          retryCount,
          maxRetries: MAX_RETRIES,
        }));
      }

      const uploaded = await uploadChatVideo({
        roomId,
        temporaryId,
        type,
        uri: persisted.uri,
        mimeType: job.mimeType,
        size: job.size,
      });

      const res = await ChatApi.sendVideoMessage(roomId, {
        type,
        uploadId: uploaded.uploadId,
        temporaryId,
        replyToId: replyToId || undefined,
        content: content || undefined,
      });
      const serverMessage = res?.data?.data?.message || res?.data?.message || res?.data?.data || res?.data;
      if (!serverMessage || !serverMessage.id) {
        throw new Error('Сервер не вернул сообщение');
      }
      if (!serverMessage.createdAt) {
        serverMessage.createdAt = new Date().toISOString();
      }

      await removeVideoOutboxJob(temporaryId);
      return finishSendUnlessDeleted(getState, temporaryId, serverMessage);
    } catch (error) {
      if (isVideoRetryableError(error) && retryCount < MAX_RETRIES - 1) {
        const nextRetryCount = retryCount + 1;
        const delayMs = RETRY_DELAYS[retryCount] || 16000;
        await waitForNetwork(20000);
        await delay(delayMs);
        return dispatch(sendVideo({
          roomId,
          video,
          type,
          temporaryId,
          replyToId,
          content,
          retryCount: nextRetryCount,
        })).unwrap();
      }

      if (temporaryId) {
        dispatch(chatSliceActions().markOptimisticMessageFailed({
          temporaryId,
          error: error.response?.data?.message || error.message || 'Ошибка отправки видео',
          retryCount,
          isRetryable: isVideoRetryableError(error) || isNetworkError(error),
        }));
      }

      return rejectWithValue({
        message: error.response?.data?.message || error.message || 'Ошибка отправки видео',
        retryCount,
        isRetryable: isVideoRetryableError(error) || isNetworkError(error),
      });
    }
  }
);

export const resumePendingVideoUploads = createAsyncThunk(
  'chat/resumePendingVideoUploads',
  async (_, { dispatch }) => {
    const { listVideoOutboxJobs } = require('../../lib/videoUploadClient');
    const jobs = await listVideoOutboxJobs();
    for (const job of jobs) {
      if (!job?.temporaryId || !job?.roomId || !job?.uri) continue;
      dispatch(sendVideo({
        roomId: job.roomId,
        type: job.type || 'VIDEO',
        temporaryId: job.temporaryId,
        replyToId: job.replyToId || null,
        content: job.content || null,
        video: {
          uri: job.uri,
          mimeType: job.mimeType,
          size: job.size,
          duration: job.duration,
        },
      }));
    }
    return jobs.length;
  }
);

export const sendContact = createAsyncThunk(
    'chat/sendContact',
    async ({ roomId, contactUserId, temporaryId, replyToId }, { rejectWithValue, getState }) => {
      try {
        const form = new FormData();
        form.append('type', 'CONTACT');
        form.append('contactUserId', String(contactUserId));
        if (replyToId) form.append('replyToId', String(replyToId));
        if (temporaryId) form.append('temporaryId', temporaryId);
        const res = await ChatApi.sendMessage(roomId, form);
        const serverMessage = res?.data?.data?.message || res?.data?.message || res?.data?.data || res?.data;
        return finishSendUnlessDeleted(getState, temporaryId, serverMessage);
      } catch (e) {
        return rejectWithValue(e.message || 'Ошибка отправки контакта');
      }
    }
);
