import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { Shorts } from './shorts';

// Swiper does not render meaningfully in jsdom — stub to plain wrappers.
vi.mock('swiper/react', () => ({
    Swiper: ({ children }: { children: ReactNode }) => <div data-testid="swiper">{children}</div>,
    SwiperSlide: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('swiper/modules', () => ({ Navigation: {} }));
vi.mock('swiper/css/navigation', () => ({}));
vi.mock('swiper/css', () => ({}));
vi.mock('./lazy-iframe', () => ({
    LazyIframe: ({ src, title }: { src: string; title: string }) => (
        <iframe src={src} title={title} />
    ),
}));

const addTrigger = vi.fn().mockResolvedValue({ success: true });
const deleteTrigger = vi.fn().mockResolvedValue({ success: true });
let mutationState = { adding: false, deleting: false };

vi.mock('@/lib/api-mutations', () => ({
    useApiMutation: (_key: string, options: { method?: string }) => {
        if (options.method === 'DELETE') {
            return { trigger: deleteTrigger, isMutating: mutationState.deleting, error: undefined, reset: vi.fn() };
        }
        return { trigger: addTrigger, isMutating: mutationState.adding, error: undefined, reset: vi.fn() };
    },
}));

function wrapper({ children }: { children: ReactNode }) {
    // Disable fetching so useSWR keeps fallbackData in jsdom.
    return (
        <SWRConfig value={{ provider: () => new Map(), fetcher: () => new Promise(() => {}) }}>
            {children}
        </SWRConfig>
    );
}

describe('Shorts', () => {
    beforeEach(() => {
        addTrigger.mockClear();
        deleteTrigger.mockClear();
        mutationState = { adding: false, deleting: false };
    });

    it('hides admin controls when not authorized', () => {
        render(<Shorts />, { wrapper });
        expect(screen.queryByText('+ Добавить видео')).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Удалить видео')).not.toBeInTheDocument();
    });

    it('adds a short via the mutation trigger', async () => {
        render(<Shorts isAuthorized />, { wrapper });
        fireEvent.click(screen.getByText('+ Добавить видео'));
        fireEvent.change(screen.getByPlaceholderText(/Ссылка на видео/), {
            target: { value: 'https://rutube.ru/play/embed/new' },
        });
        fireEvent.click(screen.getByText('Добавить'));
        await waitFor(() =>
            expect(addTrigger).toHaveBeenCalledWith({ url: 'https://rutube.ru/play/embed/new' }),
        );
    });

    it('disables the add button while a mutation is in flight', () => {
        mutationState.adding = true;
        render(<Shorts isAuthorized />, { wrapper });
        fireEvent.click(screen.getByText('+ Добавить видео'));
        expect(screen.getByText('...')).toBeDisabled();
    });
});
