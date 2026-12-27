import { Platform } from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';

const CHAT_IMAGE_MAX_WIDTH = 1200;
const CHAT_IMAGE_COMPRESS = 0.7;

const toProcessUri = (uri) => {
  if (Platform.OS === 'android' && uri && !/^(file|content|https?):\/\//.test(uri)) {
    return `file://${uri}`;
  }
  return uri;
};

export const prepareChatImage = async (file, index = 0) => {
  if (!file?.uri) return file;
  if (file.prepared && file.type === 'image/jpeg') return file;

  const jpegName = file.name && /\.jpe?g$/i.test(file.name)
    ? file.name
    : `chat_${Date.now()}_${index}.jpg`;

  try {
    const result = await ImageManipulator.manipulateAsync(
      toProcessUri(file.uri),
      [{ resize: { width: CHAT_IMAGE_MAX_WIDTH } }],
      { compress: CHAT_IMAGE_COMPRESS, format: ImageManipulator.SaveFormat.JPEG }
    );

    return {
      ...file,
      uri: result.uri,
      name: jpegName,
      type: 'image/jpeg',
      mimeType: 'image/jpeg',
      width: result.width,
      height: result.height,
      prepared: true,
    };
  } catch {
    return file;
  }
};

export const prepareChatImages = async (files = []) =>
  Promise.all(files.map((file, index) => prepareChatImage(file, index)));
