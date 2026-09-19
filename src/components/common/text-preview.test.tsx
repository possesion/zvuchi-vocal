import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';
import TextPreview from './text-preview';

function wrapper({ children }: { children: ReactNode }) {
    return <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>;
}

describe('TextPreview', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('shows a loading indicator, then the fetched text', async () => {
        (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
            ok: true,
            status: 200,
            statusText: 'OK',
            text: async () => 'Договор оферты',
        } as unknown as Response);

        render(<TextPreview fileUrl="https://example.com/offer.txt" />, { wrapper });

        expect(screen.getByRole('status')).toBeInTheDocument();
        await waitFor(() => expect(screen.getByText('Договор оферты')).toBeInTheDocument());
    });

    it('renders an error state when the fetch fails', async () => {
        (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
            ok: false,
            status: 404,
            statusText: 'Not Found',
            text: async () => '',
        } as unknown as Response);

        render(<TextPreview fileUrl="https://example.com/missing.txt" />, { wrapper });

        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Ошибка загрузки файла'));
    });
});
