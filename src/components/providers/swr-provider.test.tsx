import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { useEffect } from 'react';
import { useSWRConfig } from 'swr';
import type { BareFetcher, FullConfiguration } from 'swr/_internal';
import { SwrProvider } from './swr-provider';
import { ApiError } from '@/lib/api-client';

const captureException = vi.fn();
const logRequestError = vi.fn();
const logRequestFailure = vi.fn();
const notify = vi.fn();

vi.mock('@sentry/nextjs', () => ({
    captureException: (...args: unknown[]) => captureException(...args),
}));

vi.mock('@/lib/client-logger', () => ({
    logRequestError: (...args: unknown[]) => logRequestError(...args),
    logRequestFailure: (...args: unknown[]) => logRequestFailure(...args),
}));

vi.mock('@/components/providers/ui-context', () => ({
    useUI: () => ({ notify }),
}));

// Probe captures the SWR config via useEffect (not during render, satisfies lint rules).
// FullConfiguration is the actual return type of useSWRConfig().
const captured: { config: FullConfiguration<any, any, BareFetcher<unknown>> | null } = { config: null };

function ConfigProbe() {
    const config = useSWRConfig();
    useEffect(() => {
        captured.config = config;
    });
    return null;
}

describe('SwrProvider', () => {
    beforeEach(() => {
        captured.config = null;
        captureException.mockClear();
        logRequestError.mockClear();
        logRequestFailure.mockClear();
        notify.mockClear();
    });

    it('provides a fetcher and revalidateOnFocus default', async () => {
        await act(async () => {
            render(
                <SwrProvider>
                    <ConfigProbe />
                </SwrProvider>,
            );
        });
        expect(typeof captured.config?.fetcher).toBe('function');
        expect(captured.config?.revalidateOnFocus).toBe(true);
    });

    it('onError reports to Sentry, logger and notifies the user', async () => {
        await act(async () => {
            render(
                <SwrProvider>
                    <ConfigProbe />
                </SwrProvider>,
            );
        });

        const error = new ApiError('Not found', 404);
        captured.config?.onError?.(error, '/api/v1/shorts', captured.config);

        expect(captureException).toHaveBeenCalledWith(error, {
            extra: { endpoint: '/api/v1/shorts', status: 404 },
        });
        expect(logRequestFailure).toHaveBeenCalledWith('/api/v1/shorts', { status: 404 });
        expect(notify).toHaveBeenCalledWith('Not found', 'error');
    });

    it('onError uses network-error logging for non-HTTP errors', async () => {
        await act(async () => {
            render(
                <SwrProvider>
                    <ConfigProbe />
                </SwrProvider>,
            );
        });

        const error = new Error('offline');
        captured.config?.onError?.(error, '/api/v1/shorts', captured.config);

        expect(logRequestError).toHaveBeenCalledWith('/api/v1/shorts', error);
        expect(notify).toHaveBeenCalledWith('offline', 'error');
    });
});
