import { File } from 'expo-file-system';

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
export const appendLocalFile = (formData, fieldName, { uri, name, type }) => {
    const file = new File(uri);
    formData.append(fieldName, {
        name,
        type,
        bytes: () => file.bytes(),
    });
};
