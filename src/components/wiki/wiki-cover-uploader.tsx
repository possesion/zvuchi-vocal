'use client';

import { ImageUploader, type ImageUploadStrategy } from '@/components/common/image-uploader';
import { endpoints } from '@/lib/api-endpoints';
import { uploadFile, apiRequest } from '@/lib/api-client';

interface WikiCoverUploaderProps {
    termId: string;
    currentUrl: string;
    onChanged: (url: string) => void;
}

function createWikiCoverStrategy(termId: string, onChanged: (url: string) => void): ImageUploadStrategy {
    const endpoint = endpoints.wikiCover(termId);
    return {
        label: 'Обложка',
        maxSizeMb: 5,
        upload: async (file) => {
            const form = new FormData();
            form.append('file', file);
            const { url } = await uploadFile<{ url: string }>(endpoint, form);
            onChanged(url);
            return url;
        },
        remove: async () => {
            await apiRequest(endpoint, { method: 'DELETE' });
            onChanged('');
        },
    };
}

export function WikiCoverUploader({ termId, currentUrl, onChanged }: WikiCoverUploaderProps) {
    return (
        <ImageUploader
            strategy={createWikiCoverStrategy(termId, onChanged)}
            currentUrl={currentUrl}
            variant="inline"
            onUploaded={onChanged}
            onRemoved={() => onChanged('')}
        />
    );
}
