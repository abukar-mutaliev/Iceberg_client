import * as FileSystem from 'expo-file-system/legacy';
import { File, FileMode } from 'expo-file-system';
import ChatApi from '@entities/chat/api/chatApi';
import { waitForConnection } from '@shared/api/retryHelper';

const CHUNK_SIZE = 1024 * 1024;
const MAX_ATTEMPTS = 8;
const RETRY_DELAYS = [1000, 2000, 4000, 8000, 16000, 16000, 16000, 16000];
const OUTBOX_DIR = `${FileSystem.documentDirectory}chat_video_outbox/`;
const OUTBOX_INDEX = `${OUTBOX_DIR}index.json`;

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const isRetryableUploadError = (error) => {
  const status = error?.response?.status;
  if (status === 400 || status === 403 || status === 404 || status === 413) {
    return false;
  }
  if (status === 401 || status === 408 || status === 409 || status === 429 || (status >= 500 && status < 600)) {
    return true;
  }
  const code = error?.code;
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || code === 'ERR_NETWORK' || code === 'ERR_INTERNET_DISCONNECTED') {
    return true;
  }
  if (!error?.response) return true;
  return false;
};

const ensureOutboxDir = async () => {
  const info = await FileSystem.getInfoAsync(OUTBOX_DIR);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(OUTBOX_DIR, { intermediates: true });
  }
};

const readOutbox = async () => {
  try {
    await ensureOutboxDir();
    const info = await FileSystem.getInfoAsync(OUTBOX_INDEX);
    if (!info.exists) return [];
    const raw = await FileSystem.readAsStringAsync(OUTBOX_INDEX);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
};

const writeOutbox = async (jobs) => {
  await ensureOutboxDir();
  await FileSystem.writeAsStringAsync(OUTBOX_INDEX, JSON.stringify(jobs));
};

export const persistVideoForUpload = async (uri, temporaryId) => {
  await ensureOutboxDir();
  const dest = `${OUTBOX_DIR}${temporaryId}.mp4`;
  const existing = await FileSystem.getInfoAsync(dest);
  if (!existing.exists) {
    await FileSystem.copyAsync({ from: uri, to: dest });
  }
  const info = await FileSystem.getInfoAsync(dest, { size: true });
  return { uri: dest, size: info.size || 0 };
};

export const saveVideoOutboxJob = async (job) => {
  const jobs = await readOutbox();
  const next = jobs.filter((item) => item.temporaryId !== job.temporaryId);
  next.push(job);
  await writeOutbox(next);
};

export const removeVideoOutboxJob = async (temporaryId) => {
  const jobs = await readOutbox();
  await writeOutbox(jobs.filter((item) => item.temporaryId !== temporaryId));
  await FileSystem.deleteAsync(`${OUTBOX_DIR}${temporaryId}.mp4`, { idempotent: true }).catch(() => {});
};

export const listVideoOutboxJobs = readOutbox;

const waitUntilOnline = async () => {
  while (true) {
    const online = await waitForConnection(20000);
    if (online) return;
    await delay(2000);
  }
};

const withRetry = async (fn) => {
  let lastError = null;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      await waitUntilOnline();
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isRetryableUploadError(error) || attempt === MAX_ATTEMPTS - 1) {
        throw error;
      }
      const retryAfter = Number(error?.response?.headers?.['retry-after']);
      const waitMs = Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : RETRY_DELAYS[attempt] || 16000;
      await delay(waitMs);
    }
  }
  throw lastError;
};

const toExactArrayBuffer = (bytes) => {
  if (bytes instanceof ArrayBuffer) return bytes;
  if (ArrayBuffer.isView(bytes)) {
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  }
  return bytes;
};

const decodeBase64ToArrayBuffer = (base64) => {
  const binary = global.atob
    ? global.atob(base64)
    : Buffer.from(base64, 'base64').toString('binary');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
};

const readChunkWithHandle = async (uri, offset, length) => {
  const file = new File(uri);
  const handle = file.open(FileMode.ReadOnly);
  try {
    handle.offset = offset;
    const bytes = await handle.readBytes(length);
    if (!bytes?.byteLength) {
      throw new Error('Пустой кусок видео');
    }
    return toExactArrayBuffer(bytes);
  } finally {
    handle.close();
  }
};

const readChunk = async (uri, offset, length) => {
  try {
    const chunk = await readChunkWithHandle(uri, offset, length);
    if (chunk.byteLength !== length) {
      throw new Error('Не удалось прочитать кусок видео');
    }
    return chunk;
  } catch (_) {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
      position: offset,
      length,
    });
    const chunk = decodeBase64ToArrayBuffer(base64);
    if (chunk.byteLength !== length) {
      throw new Error('Не удалось прочитать кусок видео');
    }
    return chunk;
  }
};

export const uploadChatVideo = async ({
  roomId,
  temporaryId,
  type,
  uri,
  mimeType,
  size,
  onProgress,
}) => {
  const fileInfo = await FileSystem.getInfoAsync(uri, { size: true });
  const fileSize = fileInfo.size || size;
  if (!fileSize) {
    throw new Error('Не удалось определить размер видео');
  }

  const sessionRes = await withRetry(() => ChatApi.createVideoUpload({
    roomId,
    temporaryId,
    type,
    size: fileSize,
    mimeType: mimeType || 'video/mp4',
  }));
  const session = sessionRes?.data?.data || sessionRes?.data;
  const uploadId = session.uploadId;
  let offset = Number(session.receivedBytes || 0);

  if (session.status === 'COMPLETE' || session.status === 'CONSUMED') {
    onProgress?.(1);
    return { uploadId, size: fileSize };
  }

  onProgress?.(Math.min(1, offset / fileSize));

  while (offset < fileSize) {
    const length = Math.min(CHUNK_SIZE, fileSize - offset);
    const chunk = await readChunk(uri, offset, length);
    try {
      const putRes = await withRetry(() => ChatApi.appendVideoUploadChunk(uploadId, chunk, offset));
      const next = putRes?.data?.data || putRes?.data;
      offset = Number(next.receivedBytes || offset + length);
    } catch (error) {
      if (error?.response?.status === 409) {
        const statusRes = await ChatApi.getVideoUpload(uploadId);
        const status = statusRes?.data?.data || statusRes?.data;
        offset = Number(status.receivedBytes || 0);
        continue;
      }
      const statusRes = await ChatApi.getVideoUpload(uploadId).catch(() => null);
      const status = statusRes?.data?.data || statusRes?.data;
      if (status?.receivedBytes != null) {
        offset = Number(status.receivedBytes);
        continue;
      }
      throw error;
    }
    onProgress?.(Math.min(1, offset / fileSize));
  }

  return { uploadId, size: fileSize };
};
