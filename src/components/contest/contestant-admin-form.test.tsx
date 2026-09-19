import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ImgHTMLAttributes } from 'react';
import { ContestantAdminForm } from './contestant-admin-form';

const saveTrigger = vi.fn();
const uploadFileMock = vi.fn();

vi.mock('next/image', () => ({
    default: (props: ImgHTMLAttributes<HTMLImageElement>) => {
        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
        return <img {...props} />;
    },
}));

vi.mock('@/lib/api-mutations', () => ({
    useApiMutation: () => ({ trigger: saveTrigger, isMutating: false, error: undefined, reset: vi.fn() }),
}));

vi.mock('@/lib/api-client', () => ({
    uploadFile: (...args: unknown[]) => uploadFileMock(...args),
}));

function fillFields(container: HTMLElement) {
    fireEvent.change(container.querySelector('input[name="name"]')!, { target: { value: 'Иван' } });
    fireEvent.change(container.querySelector('input[name="song"]')!, { target: { value: 'Песня' } });
    fireEvent.change(container.querySelector('input[name="originalArtist"]')!, { target: { value: 'Артист' } });
}

describe('ContestantAdminForm', () => {
    beforeEach(() => {
        saveTrigger.mockReset();
        uploadFileMock.mockReset();
        vi.stubGlobal('URL', {
            ...URL,
            createObjectURL: vi.fn(() => 'blob:preview'),
            revokeObjectURL: vi.fn(),
        });
    });

    it('creates a contestant via the save mutation', async () => {
        saveTrigger.mockResolvedValue({ id: 42 });
        const onSaved = vi.fn();

        const { container } = render(<ContestantAdminForm onSaved={onSaved} />);

        fillFields(container);
        fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

        await waitFor(() =>
            expect(saveTrigger).toHaveBeenCalledWith({
                name: 'Иван',
                song: 'Песня',
                originalArtist: 'Артист',
            }),
        );
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
        expect(uploadFileMock).not.toHaveBeenCalled();
    });

    it('uploads the photo after saving when a file is selected', async () => {
        saveTrigger.mockResolvedValue({ id: 7 });
        uploadFileMock.mockResolvedValue({ url: '/uploads/photo.png' });
        const onSaved = vi.fn();

        const { container } = render(<ContestantAdminForm onSaved={onSaved} />);

        fillFields(container);

        const file = new File(['x'], 'photo.png', { type: 'image/png' });
        const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(fileInput, { target: { files: [file] } });

        fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

        await waitFor(() => expect(uploadFileMock).toHaveBeenCalled());
        const [url, fd] = uploadFileMock.mock.calls[0];
        expect(url).toBe('/api/v1/contest/contestants/7/photo');
        expect(fd).toBeInstanceOf(FormData);
        await waitFor(() => expect(onSaved).toHaveBeenCalled());
    });
});
