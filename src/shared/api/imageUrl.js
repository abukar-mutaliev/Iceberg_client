import { getBaseUrl } from './client';

export const getImageUrl = (imagePath) => {
    if (!imagePath) return null;

    if (
        imagePath.startsWith('file://')
        || imagePath.startsWith('content://')
        || imagePath.startsWith('ph://')
        || imagePath.startsWith('assets-library://')
    ) {
        return imagePath;
    }

    if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
        const baseUrl = getBaseUrl();
        try {
            const url = new URL(imagePath);
            const base = new URL(baseUrl);

            if (url.host !== base.host) {
                return imagePath;
            }

            const origin = url.origin;
            const path = url.pathname;
            if (path.startsWith('/uploads/')) {
                return `${origin}${path}`;
            } else if (path.startsWith('/')) {
                return `${origin}/uploads${path}`;
            } else {
                return `${origin}/uploads/${path}`;
            }
        } catch (e) {
            return imagePath;
        }
    }

    const S3_UPLOADS_BASE = 'https://iceberg-uploads.hb.ru-msk.vkcloud-storage.ru';
    const storagePath = imagePath.replace(/^\/+/, '').replace(/^uploads\//, '');
    if (
        storagePath.startsWith('warehouses/')
        || storagePath.startsWith('products/')
        || storagePath.startsWith('avatars/')
    ) {
        return `${S3_UPLOADS_BASE}/${storagePath}`;
    }

    const baseUrl = getBaseUrl();

    if (imagePath.startsWith('/uploads/')) {
        return `${baseUrl}${imagePath}`;
    }

    if (imagePath.startsWith('uploads/')) {
        return `${baseUrl}/${imagePath}`;
    }

    if (imagePath.startsWith('/')) {
        if (imagePath.startsWith('/api/')) {
            return `${baseUrl}${imagePath}`;
        }
        return `${baseUrl}/uploads${imagePath}`;
    }

    const cleanPath = imagePath.replace(/^\/+/, '');
    return `${baseUrl}/uploads/${cleanPath}`;
};

export const getUploadsBaseUrl = () => {
    const baseUrl = getBaseUrl();
    return `${baseUrl}/uploads/`;
};

export const formatImageUrl = (imagePath) => {
    return getImageUrl(imagePath);
};
