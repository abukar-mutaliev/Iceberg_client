import { createApiModule } from '@shared/services/ApiClient';
import { CHAT_VIDEO_SEND_TIMEOUT_MS } from '@entities/chat/lib/chatVideoLimits';

const chatApiModule = createApiModule('/api/chat');

const ChatApi = {
  getRooms: (params = {}) => chatApiModule.get('/rooms', params),

  getRoom: (roomId) => chatApiModule.get(`/rooms/${roomId}`),

  getMessages: (roomId, params = {}) => chatApiModule.get(`/rooms/${roomId}/messages`, params),

  createRoom: (form) => chatApiModule.post('/rooms', form, { headers: { 'Content-Type': 'multipart/form-data' } }),

  getOrCreateProductRoom: (productId) => chatApiModule.post(`/rooms/product/${productId}`),

  openSupportRoom: (payload = {}) => chatApiModule.post('/support', payload),

  handoffAssistantToSupport: (payload = {}) => chatApiModule.post('/support/handoff', payload),

  reportOffAppPayment: (payload) => chatApiModule.post('/support/report', payload),

  updateRoom: (roomId, form) => chatApiModule.patch(`/rooms/${roomId}`, form, { headers: { 'Content-Type': 'multipart/form-data' } }),

  addMembers: (roomId, payload) => chatApiModule.post(`/rooms/${roomId}/members`, payload),
                           removeMembers: (roomId, payload) => chatApiModule.delete(`/rooms/${roomId}/members`, payload),
  removeMember: (roomId, userId) => chatApiModule.delete(`/rooms/${roomId}/members/${userId}`),

  assignAdmin: (roomId, userId) => chatApiModule.post(`/rooms/${roomId}/admins/${userId}`),

  revokeAdmin: (roomId, userId) => chatApiModule.delete(`/rooms/${roomId}/admins/${userId}`),

  sendMessage: (roomId, payload) => {
    const isFormData = payload && (
      (typeof FormData !== 'undefined' && payload instanceof FormData) ||
      Array.isArray(payload._parts)
    );
    if (isFormData) {
      return chatApiModule.post(`/rooms/${roomId}/messages`, payload, { headers: { 'Content-Type': 'multipart/form-data' } });
    }
    return chatApiModule.post(`/rooms/${roomId}/messages`, payload, { headers: { 'Content-Type': 'application/json' } });
  },

  sendVideoMessage: (roomId, payload) =>
    chatApiModule.post(`/rooms/${roomId}/messages`, payload, {
      headers: { 'Content-Type': 'application/json' },
      timeout: CHAT_VIDEO_SEND_TIMEOUT_MS,
    }),

  createVideoUpload: (payload) =>
    chatApiModule.post('/uploads', payload, { headers: { 'Content-Type': 'application/json' } }),

  getVideoUpload: (uploadId) => chatApiModule.get(`/uploads/${uploadId}`),

  appendVideoUploadChunk: (uploadId, chunk, offset) =>
    chatApiModule.put(`/uploads/${uploadId}`, chunk, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Upload-Offset': String(offset),
      },
      timeout: 120000,
      transformRequest: [(data) => data],
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    }),

  cancelVideoUpload: (uploadId) => chatApiModule.delete(`/uploads/${uploadId}`),

  // ИИ-помощник: вопрос обрабатывается на сервере (БД → FAQ → GigaChat → оператор).
  // productId (опционально) — вопрос о конкретном товаре (карточка репостится в чат).
  // orderIds (опционально) — карточки заказов уходят вместе с вопросом.
  askAssistant: (content, temporaryId, productId = null, orderIds = null) =>
    chatApiModule.post(
      '/ai/ask',
      {
        content,
        temporaryId,
        ...(productId ? { productId } : {}),
        ...(Array.isArray(orderIds) && orderIds.length > 0 ? { orderIds } : {}),
      },
      { headers: { 'Content-Type': 'application/json' } }
    ),

  getAssistantFeedback: (messageIds) =>
    chatApiModule.get('/ai/feedback', {
      messageIds: (Array.isArray(messageIds) ? messageIds : []).join(','),
    }),

  rateAssistant: (messageId, feedback) =>
    chatApiModule.post(
      '/ai/feedback',
      { messageId, feedback },
      { headers: { 'Content-Type': 'application/json' } }
    ),

  deleteMessage: (messageId, payload = {}) => chatApiModule.delete(`/messages/${messageId}`, payload),

  hideMessage: (messageId) => chatApiModule.post(`/messages/${messageId}/hide`),

  forwardMessage: (messageId, roomIds) => chatApiModule.post(`/messages/${messageId}/forward`, { roomIds }),

  markAsRead: (roomId) => chatApiModule.post(`/rooms/${roomId}/read`),

  searchUsers: (query, limit = 2000) => chatApiModule.get('/users/search', { query, limit }),

  searchRooms: (query) => chatApiModule.get('/rooms/search', { query }),

  deleteRoom: (roomId) => chatApiModule.delete(`/rooms/${roomId}`),

  leaveRoom: (roomId, payload = {}) => chatApiModule.post(`/rooms/${roomId}/leave`, payload),

  // Предзагрузка аватара группы
  // Используем путь через chatApiModule для консистентности с остальными маршрутами
  preloadAvatar: (formData) => chatApiModule.post('/upload/avatar', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),

  // Открыть/закрыть группу
  toggleRoomLock: (roomId, isLocked) => chatApiModule.post(`/rooms/${roomId}/lock`, { isLocked }),
  toggleGlobalPin: (roomId, isPinned) => chatApiModule.post(`/rooms/${roomId}/pin-for-all`, { isPinned }),

  // Опросы
  votePoll: (pollId, optionIds) => {
    const payload = { optionIds: Array.isArray(optionIds) ? optionIds : [optionIds] };
    console.log('votePoll API call:', { pollId, payload, optionIds });
    return chatApiModule.post(`/polls/${pollId}/vote`, payload, { 
      headers: { 'Content-Type': 'application/json' } 
    });
  },
  getPollResults: (pollId) => chatApiModule.get(`/polls/${pollId}/results`),

  // Реакции
  addReaction: (messageId, emoji) => chatApiModule.post(`/messages/${messageId}/reactions`, { emoji }),
  removeReaction: (messageId, emoji) => chatApiModule.delete(`/messages/${messageId}/reactions`, { emoji }),
  toggleReaction: (messageId, emoji) => chatApiModule.post(`/messages/${messageId}/reactions/toggle`, { emoji }),
  getMessageReactions: (messageId) => chatApiModule.get(`/messages/${messageId}/reactions`),
};

export default ChatApi;

