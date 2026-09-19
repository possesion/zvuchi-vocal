import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { Offera } from './offera';

// PlatformDialog: render children and immediately signal "opened" to trigger the read.
vi.mock('../modals/platform-dialog', () => ({
    PlatformDialog: ({ children, onOpen }: { children: ReactNode; onOpen?: (v: boolean) => void }) => {
        useEffect(() => {
            onOpen?.(true);
        }, [onOpen]);
        return <div data-testid="dialog">{children}</div>;
    },
}));

vi.mock('mammoth', () => ({
    default: { convertToHtml: vi.fn(async () => ({ value: '<p>docx html</p>' })) },
}));

function wrapper({ children }: { children: ReactNode }) {
    return <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>;
}

describe('Offera', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('loads and renders a .txt document as text once opened', async () => {
        (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
            ok: true,
            status: 200,
            statusText: 'OK',
            text: async () => 'Текст оферты',
        } as unknown as Response);

        render(
            <Offera document="https://example.com/offer.txt">
                <button>open</button>
            </Offera>,
            { wrapper },
        );

        await waitFor(() => expect(screen.getByText('Текст оферты')).toBeInTheDocument());
        expect(fetch).toHaveBeenCalledWith('https://example.com/offer.txt');
    });
});
