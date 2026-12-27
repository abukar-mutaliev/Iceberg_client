const VIDEO_SEND_ROLES = new Set(['ADMIN', 'EMPLOYEE', 'DRIVER']);

export const canSendChatVideo = (userOrRole) => {
  const role = typeof userOrRole === 'string' ? userOrRole : userOrRole?.role;
  return VIDEO_SEND_ROLES.has(String(role || '').toUpperCase());
};

export const isChatVideoType = (type) => {
  const normalized = String(type || '').toUpperCase();
  return normalized === 'VIDEO' || normalized === 'VIDEO_NOTE';
};
