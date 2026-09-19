import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetcher, textFetcher, ApiError } from './api-client';

function jsonResponse(body: unknown, init?: { ok?: boolean; status?: number; statusText?: string }): Response {
    return {
        ok: init?.ok ?? true,
        status: init?.status ?? 200,
        statusText: init?.statusText ?? 'OK',
        json: async () => body,
        text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    } as unknown as Response;
}

describe('api-client fetcher', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('returns data on a successful ApiResponse', async () => {
        (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
            jsonResponse({ success: true, data: { urls: ['a', 'b'] }, timestamp: new Date() }),
        );

        const result = await fetcher<{ urls: string[] }>('/api/v1/shorts');
        expect(result).toEqual({ urls: ['a', 'b'] });
    });

    it('throws ApiError with the error message when success is false', async () => {
        (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
            jsonResponse({ success: false, error: 'Boom', timestamp: new Date() }),
        );

        await expect(fetcher('/api/x')).rejects.toMatchObject({
            name: 'ApiError',
            message: 'Boom',
        });
    });

    it('throws ApiError carrying the HTTP status on a non-2xx response', async () => {
        (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
            jsonResponse({ success: false, error: 'Not found', timestamp: new Date() }, { ok: false, status: 404 }),
        );

        const error = await fetcher('/api/x').catch((e) => e);
        expect(error).toBeInstanceOf(ApiError);
        expect((error as ApiError).status).toBe(404);
        expect((error as ApiError).message).toBe('Not found');
    });
});

describe('api-client textFetcher', () => {
    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn());
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('returns raw text', async () => {
        (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(jsonResponse('plain text body'));
        const result = await textFetcher('https://example.com/file.txt');
        expect(result).toBe('plain text body');
    });

    it('throws ApiError on a non-2xx response', async () => {
        (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
            jsonResponse('', { ok: false, status: 500, statusText: 'Server Error' }),
        );
        const error = await textFetcher('https://example.com/file.txt').catch((e) => e);
        expect(error).toBeInstanceOf(ApiError);
        expect((error as ApiError).status).toBe(500);
    });
});
