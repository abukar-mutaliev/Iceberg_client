import ChatApi from '@entities/chat/api/chatApi';

const MONTHS = 'января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря';
const DATE_PATTERN = new RegExp(`(\\d{1,2})\\s+(${MONTHS})`, 'i');
const TIME_PATTERN = /(\d{1,2})[:.](\d{2})\s*[-–—]\s*(\d{1,2})[:.](\d{2})/;

const asList = (value) => (Array.isArray(value) ? value : []);

const messageRouteText = (message) => {
  if (!message || message.isDeletedForAll) return '';
  const content = String(message.content || '').trim();
  const caption = asList(message.attachments)
    .map((attachment) => String(attachment?.caption || '').trim())
    .filter(Boolean)
    .join('\n')
    .trim();

  return [content, caption]
    .filter((text) => text && DATE_PATTERN.test(text) && TIME_PATTERN.test(text))
    .sort((left, right) => right.length - left.length)[0] || '';
};

export const collectSameDayRouteTexts = (messages) => {
  const dated = [];
  asList(messages).forEach((message) => {
    const text = messageRouteText(message);
    const dateMatch = text.match(DATE_PATTERN);
    if (!dateMatch) return;
    const createdAt = new Date(message.createdAt || 0).getTime();
    dated.push({
      text,
      createdAt: Number.isNaN(createdAt) ? 0 : createdAt,
      dateLabel: `${dateMatch[1]} ${dateMatch[2].toLowerCase()}`,
    });
  });

  dated.sort((left, right) => right.createdAt - left.createdAt);
  if (!dated.length) return [];

  const dateLabel = dated[0].dateLabel;
  const seen = new Set();
  const selected = [];
  dated.forEach((item) => {
    if (item.dateLabel !== dateLabel) return;
    const key = item.text.replace(/\s+/g, ' ').trim();
    if (seen.has(key)) return;
    seen.add(key);
    selected.push(item);
  });

  return selected.reverse().map((item) => item.text);
};

const roomsFromResponse = (response) => {
  const root = response?.data?.data ?? response?.data ?? {};
  const raw = Array.isArray(root) ? root : (root.rooms ?? root.items ?? root.data ?? []);
  return asList(raw).map((item) => item?.room || item).filter((room) => room?.id);
};

const messagesFromResponse = (response) => {
  const data = response?.data;
  if (Array.isArray(data?.messages)) return data.messages;
  if (Array.isArray(data?.data?.messages)) return data.data.messages;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data)) return data;
  return [];
};

export async function loadRoutesChannelTexts() {
  const roomsResponse = await ChatApi.getRooms({ page: 1, limit: 100 });
  const room = roomsFromResponse(roomsResponse).find((item) => (
    item.purpose === 'ROUTES' || item.title === 'Маршруты'
  ));
  if (!room?.id) return [];

  const messagesResponse = await ChatApi.getMessages(room.id, { limit: 200 });
  return collectSameDayRouteTexts(messagesFromResponse(messagesResponse));
}
