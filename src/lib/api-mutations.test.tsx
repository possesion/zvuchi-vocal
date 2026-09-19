import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { useApiMutation } from './api-mutations';
import { ApiError } from './api-client';

const mutateSpy = vi.fn();

vi.mock('swr', async (importOriginal) => {
    const actual = await importOriginal<typeof import('swr')>();
    return {
        ...actual,
        useSWRConfig: () => ({ mutate: mutateSpy }),
    };
});

function wrapper({ children }: { children: ReactNode }) {
    return <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>;
}

function okResponse(data: unknown): Response {
    return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({ success: true, data, timestamp: new Date() }),
    } as unknown as Response;
}

describe('useApiMutation', () => {
    beforeEach(() => {
        mutateSpy.mockClear();
        vi.stubGlobal('fetch', vi.fn());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('sends JSON with Content-Type header and returns unwrapped data', async () => {
        const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
        fetchMock.mockResolvedValue(okResponse({ id: 1 }));

        const { result } = renderHook(
            () => useApiMutation<{ url: string }, { id: number }>('/api/v1/shorts', { method: 'POST' }),
            { wrapper },
        );

        let data: { id: number } | undefined;
        await act(async () => {
            data = await result.current.trigger({ url: 'x' });
        });

        expect(data).toEqual({ id: 1 });
        const [, init] = fetchMock.mock.calls[0];
        expect(init.method).toBe('POST');
        expect(init.headers['Content-Type']).toBe('application/json');
        expect(init.body).toBe(JSON.stringify({ url: 'x' }));
    });

    it('sends FormData without forcing a Content-Type header', async () => {
        const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
        fetchMock.mockResolvedValue(okResponse({ url: '/uploads/a.png' }));

        const { result } = renderHook(
            () => useApiMutation<FormData, { url: string }>('/api/v1/concert-photos', { method: 'POST' }),
            { wrapper },
        );

        const fd = new FormData();
        await act(async () => {
            await result.current.trigger(fd);
        });

        const [, init] = fetchMock.mock.calls[0];
        expect(init.body).toBe(fd);
        expect(init.headers?.['Content-Type']).toBeUndefined();
    });

    it('merges custom headers', async () => {
        const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
        fetchMock.mockResolvedValue(okResponse({ ok: true }));

        const { result } = renderHook(
            () => useApiMutation('/api/v1/shorts', { method: 'DELETE', headers: { Authorization: 'authorized' } }),
            { wrapper },
        );

        await act(async () => {
            await result.current.trigger({ url: 'x' });
        });

        const [, init] = fetchMock.mock.calls[0];
        expect(init.headers.Authorization).toBe('authorized');
    });

    it('invalidates provided keys on success', async () => {
        const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
        fetchMock.mockResolvedValue(okResponse({ ok: true }));

        const { result } = renderHook(
            () => useApiMutation('/api/v1/shorts', { invalidateKeys: ['/api/v1/shorts'] }),
            { wrapper },
        );

        await act(async () => {
            await result.current.trigger({ url: 'x' });
        });

        await waitFor(() => expect(mutateSpy).toHaveBeenCalledWith('/api/v1/shorts'));
    });

    it('throws ApiError on failure', async () => {
        const fetchMock = fetch as unknown as ReturnType<typeof vi.fn>;
        fetchMock.mockResolvedValue({
            ok: false,
            status: 400,
            statusText: 'Bad Request',
            json: async () => ({ success: false, error: 'nope', timestamp: new Date() }),
        } as unknown as Response);

        const { result } = renderHook(() => useApiMutation('/api/v1/shorts'), { wrapper });

        let error: unknown;
        await act(async () => {
            error = await result.current.trigger({ url: 'x' }).catch((e) => e);
        });
        expect(error).toBeInstanceOf(ApiError);
        expect((error as ApiError).status).toBe(400);
    });
});
