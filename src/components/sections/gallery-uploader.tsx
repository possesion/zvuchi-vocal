'use client';

import { ImageUploader, type ImageUploadStrategy } from '@/components/common/image-uploader';
import { endpoints } from '@/lib/api-endpoints';
import { uploadFile } from '@/lib/api-client';

interface GalleryUploaderProps {
    onUploaded: (url: string) => void;
}

const galleryStrategy: ImageUploadStrategy = {
    label: 'Добавить фото',
    maxSizeMb: 1,
    accept: 'image/jpeg,image/png,image/webp,image/gif',
    upload: async (file) => {
        const formData = new FormData();
        formData.append('file', file);
        const { url } = await uploadFile<{ url: string }>(endpoints.concertPhotos, formData);
        return url;
    },
};

export function GalleryUploader({ onUploaded }: GalleryUploaderProps) {
    return (
        <ImageUploader
            strategy={galleryStrategy}
            variant="panel"
            onUploaded={onUploaded}
        />
    );
}
