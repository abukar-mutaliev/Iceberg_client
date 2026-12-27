import { File } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';

const LOCAL_FILE_SCHEMES = ['file://', 'content://', 'ph://', 'assets-library://'];

const isLocalFileUri = (uri) =>
    typeof uri === 'string' && LOCAL_FILE_SCHEMES.some((scheme) => uri.startsWith(scheme));

const mimeFromFileName = (name, fallback = 'image/jpeg') => {
    const lower = String(name || '').toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
    return fallback || 'image/jpeg';
};

/**
 * Локальный файл с устройства. Относительные пути вроде products/... — это уже
 * сохранённые на сервере картинки, их нельзя слать как файл.
 */
export const describeLocalImage = (imageObj, index) => {
    let uri;
    let name;
    let type;

    if (typeof imageObj === 'string') {
        if (!isLocalFileUri(imageObj)) return null;
        uri = imageObj;
        const origName = uri.split('/').pop()?.split('?')[0] || `image-${index}.jpg`;
        const extension = origName.includes('.') ? origName.split('.').pop() : 'jpg';
        const nameBase = origName.split('.')[0] || 'image';
        name = `${nameBase}-${Date.now()}-${index}.${extension}`;
        type = mimeFromFileName(name);
    } else if (imageObj && typeof imageObj === 'object' && typeof imageObj.uri === 'string') {
        if (!isLocalFileUri(imageObj.uri)) return null;
        uri = imageObj.uri;
        name = imageObj.name || `image-${Date.now()}-${index}.jpg`;
        type = imageObj.type || imageObj.mimeType || mimeFromFileName(name);
    } else {
        return null;
    }

    return { uri, name, type: mimeFromFileName(name, type) };
};

/**
 * Expo SDK 58 fetch принимает в FormData строку, Blob или объект с bytes().
 * Объект { uri, name, type } даёт ошибку "Unsupported FormDataPart implementation".
 */
export const isHeicImage = ({ uri, name, type } = {}) => {
    const mime = String(type || '').toLowerCase();
    if (mime === 'image/heic' || mime === 'image/heif' || mime === 'image/heic-sequence') {
        return true;
    }
    const pathHint = `${name || ''} ${String(uri || '').split('/').pop() || ''}`.toLowerCase();
    return pathHint.includes('.heic') || pathHint.includes('.heif');
};

/**
 * iOS отдаёт фото из галереи как HEIC. Сервер такой файл не принимает,
 * поэтому перед multipart конвертируем его в JPEG.
 */
export const ensureJpegUploadFile = async (file) => {
    if (!file?.uri || !isHeicImage(file)) return file;

    const result = await ImageManipulator.manipulateAsync(
        file.uri,
        [],
        { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG }
    );
    const baseName = String(file.name || 'image')
        .replace(/\.(heic|heif)$/i, '')
        .replace(/\.(jpe?g|png|webp)$/i, '');

    return {
        ...file,
        uri: result.uri,
        name: `${baseName || 'image'}.jpg`,
        type: 'image/jpeg',
    };
};

/**
 * Аватар с iOS часто остаётся HEIC даже с именем .jpg.
 * Перед загрузкой всегда перекодируем файл в настоящий JPEG.
 */
export const forceJpegUploadFile = async (file) => {
    if (!file?.uri) return file;

    const result = await ImageManipulator.manipulateAsync(
        file.uri,
        [],
        { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG }
    );
    const baseName = String(file.name || 'image')
        .replace(/\.(heic|heif|jpe?g|png|webp)$/i, '');

    return {
        ...file,
        uri: result.uri,
        name: `${baseName || 'image'}.jpg`,
        type: 'image/jpeg',
    };
};

export const appendLocalFile = (formData, fieldName, { uri, name, type }) => {
    const file = new File(uri);
    formData.append(fieldName, {
        name,
        type,
        bytes: () => file.bytes(),
    });
};
