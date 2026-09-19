'use client';

import { useCallback } from 'react';
import { useSWRConfig } from 'swr';
import useSWRMutation from 'swr/mutation';
import { ApiError } from '@/lib/api-client';
import type { ApiResponse } from '@/types/api';

export type MutationMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface ApiMutationOptions {
    /** HTTP-метод мутации. По умолчанию POST. */
    method?: MutationMethod;
    /** Ключи SWR, которые нужно ревалидировать при успехе (tag-based invalidation). */
    invalidateKeys?: string[];
    /** Доп. заголовки (например `{ Authorization: 'authorized' }`). */
    headers?: Record<string, string>;
    /**
     * Не разворачивать `ApiResponse` — вернуть тело ответа как есть.
     * Для эндпоинтов вне конверта (платежи Tochka и т.п.).
     */
    raw?: boolean;
}

export interface ApiMutationResult<TArg, TData> {
    /** Запускает мутацию. `arg` — JSON-объект или FormData. Бросает `ApiError` при ошибке. */
    trigger: (arg?: TArg) => Promise<TData>;
    /** true, пока мутация выполняется. */
    isMutating: boolean;
    /** Последняя ошибка мутации (если была). */
    error: ApiError | undefined;
    /** Сбрасывает состояние (data/error/isMutating). */
    reset: () => void;
}

/**
 * Выполняет HTTP-запрос мутации и разворачивает конверт `ApiResponse<T>`.
 * FormData отправляется как multipart (без принудительного Content-Type),
 * прочие аргументы сериализуются в JSON.
 * @throws ApiError при HTTP-статусе не 2xx или `success: false`.
 */
async function sendRequest<TArg, TData>(
    url: string,
    method: MutationMethod,
    headers: Record<string, string> | undefined,
    arg: TArg | undefined,
    raw: boolean,
): Promise<TData> {
    const init: RequestInit = { method };
    const isFormData = typeof FormData !== 'undefined' && arg instanceof FormData;

    if (isFormData) {
        // Браузер сам выставит multipart boundary — Content-Type не задаём.
        init.headers = { ...headers };
        init.body = arg as unknown as BodyInit;
    } else if (arg !== undefined) {
        init.headers = { 'Content-Type': 'application/json', ...headers };
        init.body = JSON.stringify(arg);
    } else if (headers) {
        init.headers = { ...headers };
    }

    const res = await fetch(url, init);

    let body: unknown = null;
    try {
        body = await res.json();
    } catch {
        // Тело не JSON — обрабатываем ниже по статусу.
    }

    const envelope = body as ApiResponse<TData> | null;

    if (!res.ok) {
        throw new ApiError(envelope?.error ?? res.statusText ?? 'Request failed', res.status);
    }

    if (raw) {
        return body as TData;
    }

    if (envelope && envelope.success === false) {
        throw new ApiError(envelope.error ?? 'Unknown error', res.status);
    }

    return envelope?.data as TData;
}

/**
 * Обёртка над `useSWRMutation` для JSON и FormData мутаций.
 * Унифицирует `isMutating`/`error`, инвалидирует связанные ключи при успехе.
 * Ошибки проходят через глобальный `onError` (SwrProvider) и пробрасываются
 * вызывающему коду для локального UI.
 *
 * @param key Ключ/URL из реестра `endpoints`.
 * @param options `method`, `invalidateKeys`, `headers`.
 */
export function useApiMutation<TArg = unknown, TData = unknown>(
    key: string,
    options: ApiMutationOptions = {},
): ApiMutationResult<TArg, TData> {
    const { method = 'POST', invalidateKeys, headers, raw = false } = options;
    const { mutate } = useSWRConfig();

    const { trigger, isMutating, error, reset } = useSWRMutation<TData, ApiError, string, TArg>(
        key,
        (url: string, { arg }: { arg: TArg }) => sendRequest<TArg, TData>(url, method, headers, arg, raw),
        {
            onSuccess: () => {
                if (invalidateKeys?.length) {
                    void Promise.all(invalidateKeys.map((k) => mutate(k)));
                }
            },
        },
    );

    const invoke = trigger as (arg?: TArg) => Promise<TData>;
    const triggerFn = useCallback(
        (arg?: TArg) => invoke(arg),
        [invoke],
    );

    return { trigger: triggerFn, isMutating, error, reset };
}
