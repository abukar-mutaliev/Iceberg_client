import ChatApi from '@entities/chat/api/chatApi';
import { isTemporaryMessageId } from '../messageState';

export const findBucketMessage = (bucket, messageId) => {
  if (!bucket || messageId == null) return null;
  if (bucket.byId[messageId]) return bucket.byId[messageId];
  const asString = String(messageId);
  if (bucket.byId[asString]) return bucket.byId[asString];
  const numeric = Number(messageId);
  if (!Number.isNaN(numeric) && bucket.byId[numeric]) return bucket.byId[numeric];
  for (const id of bucket.ids) {
    const msg = bucket.byId[id];
    if (!msg) continue;
    if (String(msg.id) === asString || String(msg.temporaryId || '') === asString || String(id) === asString) {
      return msg;
    }
  }
  return null;
};

export const findServerIdForTemporary = (bucket, temporaryId) => {
  if (!bucket || !temporaryId) return null;
  for (const id of bucket.ids) {
    const msg = bucket.byId[id];
    if (!msg) continue;
    const linked = msg.temporaryId === temporaryId || msg.id === temporaryId || id === temporaryId;
    if (!linked) continue;
    if (msg.id != null && !isTemporaryMessageId(msg.id)) return msg.id;
  }
  return null;
};

export const suppressIfDeletedDuringSend = async (getState, temporaryId, serverMessage) => {
  if (!serverMessage?.id) return false;
  const chat = getState()?.chat;
  if (!chat) return false;
  const pending = temporaryId ? chat.pendingDeletedTemporaryIds?.[temporaryId] : null;
  const alreadyDeleted = chat.recentlyDeletedMessageIds?.[String(serverMessage.id)];
  if (!pending && !alreadyDeleted) return false;

  const forAll = pending ? pending.forAll !== false : true;
  try {
    if (forAll) {
      await ChatApi.deleteMessage(serverMessage.id, { forAll: true });
    } else {
      await ChatApi.hideMessage(serverMessage.id);
    }
  } catch (error) {
    const status = error?.response?.status;
    if (status !== 404 && __DEV__) {
      console.warn('⚠️ Отправленное сообщение не удалось доудалить после локального удаления', {
        messageId: serverMessage.id,
        temporaryId,
        status,
        message: error?.message,
      });
    }
  }
  return true;
};

export const finishSendUnlessDeleted = async (getState, temporaryId, serverMessage) => {
  const suppressedBecauseDeleted = await suppressIfDeletedDuringSend(getState, temporaryId, serverMessage);
  return { message: serverMessage, temporaryId, suppressedBecauseDeleted };
};
