import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ImgHTMLAttributes } from 'react';
import { WikiCoverUploader } from './wiki-cover-uploader';

const uploadFileMock = vi.fn();
const apiRequestMock = vi.fn();

vi.mock('@/lib/api-client', () => ({
    uploadFile: (...args: unknown[]) => uploadFileMock(...args),
    apiRequest: (...args: unknown[]) => apiRequestMock(...args),
}));

vi.mock('next/image', () => ({
    default: (props: ImgHTMLAttributes<HTMLImageElement>) => {
        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
        return <img {...props} />;
    },
}));

describe('WikiCoverUploader strategy', () => {
    beforeEach(() => {
        uploadFileMock.mockReset();
        apiRequestMock.mockReset();
        vi.stubGlobal('URL', {
            ...URL,
            createObjectURL: vi.fn(() => 'blob:preview'),
            revokeObjectURL: vi.fn(),
        });
    });

    it('uploads a selected file via uploadFile and reports the returned url', async () => {
        uploadFileMock.mockResolvedValue({ url: 'https://s3/cover.png' });
        const onChanged = vi.fn();

        const { container } = render(
            <WikiCoverUploader termId="my term" currentUrl="" onChanged={onChanged} />,
        );

        const file = new File(['x'], 'cover.png', { type: 'image/png' });
        const input = container.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(input, { target: { files: [file] } });

        await waitFor(() => expect(uploadFileMock).toHaveBeenCalled());
        const [url, fd] = uploadFileMock.mock.calls[0];
        expect(url).toBe('/api/v1/wiki/my%20term/cover');
        expect(fd).toBeInstanceOf(FormData);
        await waitFor(() => expect(onChanged).toHaveBeenCalledWith('https://s3/cover.png'));
    });

    it('removes the cover via a DELETE request', async () => {
        apiRequestMock.mockResolvedValue(undefined);
        const onChanged = vi.fn();

        render(<WikiCoverUploader termId="term1" currentUrl="https://s3/old.png" onChanged={onChanged} />);

        fireEvent.click(screen.getByRole('button', { name: /Удалить/ }));

        await waitFor(() =>
            expect(apiRequestMock).toHaveBeenCalledWith('/api/v1/wiki/term1/cover', { method: 'DELETE' }),
        );
        await waitFor(() => expect(onChanged).toHaveBeenCalledWith(''));
    });
});
