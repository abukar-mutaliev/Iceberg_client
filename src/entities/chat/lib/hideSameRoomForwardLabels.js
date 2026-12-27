/**
 * Копия сообщения внутри той же комнаты не должна выглядеть как пересланная.
 * Если оригинал есть в текущей ленте, originalMessageId указывает на эту же комнату.
 */
export function hideSameRoomForwardLabels(messages) {
  if (!Array.isArray(messages) || messages.length === 0) return messages;

  const idsInRoom = new Set();
  for (const message of messages) {
    if (message?.id != null) idsInRoom.add(Number(message.id));
  }

  let changed = false;
  const next = messages.map((message) => {
    const originalId = message?.originalMessageId;
    if (originalId == null) return message;
    if (!idsInRoom.has(Number(originalId))) return message;
    changed = true;
    return { ...message, originalMessageId: null };
  });

  return changed ? next : messages;
}
