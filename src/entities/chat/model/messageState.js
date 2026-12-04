export const isTemporaryMessageId = (id) => typeof id === 'string' && id.startsWith('temp_');
