'use client';

import type { FC, ReactNode } from 'react';
import { SWRConfig } from 'swr';
import * as Sentry from '@sentry/nextjs';
import { fetcher, ApiError } from '@/lib/api-client';
import { logRequestError, logRequestFailure } from '@/lib/client-logger';
import { useUI } from '@/components/providers/ui-context';

interface SwrProviderProps {
    children: ReactNode;
}

/**
 * Глобальный провайдер SWR. Задаёт общие дефолты и единую точку обработки ошибок.
 *
 * Должен быть потомком `UIProvider`, чтобы `onError` имел доступ к `useUI().notify`.
 */
export const SwrProvider: FC<SwrProviderProps> = ({ children }) => {
    const { notify } = useUI();

    return (
        <SWRConfig
            value={{
                fetcher,
                revalidateOnFocus: true,
                dedupingInterval: 2000,
                onError: (error: unknown, key: string) => {
                    const status = error instanceof ApiError ? error.status : undefined;
                    const message =
                        error instanceof Error ? error.message : 'Ошибка сети';

                    Sentry.captureException(error, {
                        extra: { endpoint: key, status },
                    });

                    if (status && status >= 400) {
                        logRequestFailure(key, { status });
                    } else {
                        logRequestError(key, error);
                    }

                    notify(message, 'error');
                },
            }}
        >
            {children}
        </SWRConfig>
    );
};
