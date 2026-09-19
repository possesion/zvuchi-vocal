import type { ApiResponse } from '@/types/api';

// ─── Standardized client network layer (SWR) ────────────────────────────────
//
// Единый клиентский сетевой слой на базе SWR. Паттерн (эталон — `shorts.tsx`):
//
//   1. Провайдер `SwrProvider` (src/components/providers/swr-provider.tsx)
//      оборачивает дерево в `SWRConfig` с общими дефолтами и единым `onError`.
//   2. Реестр эндпоинтов `src/lib/api-endpoints.ts` (query-key factory) —
//      один и тот же строковый ключ используется и для чтения (`useSWR`),
//      и для инвалидации (`mutate`).
//   3. Чтение:      const { data, isLoading, error } = useSWR(endpoints.X, fetcher)
//                   fetcher разворачивает ApiResponse<T> и возвращает data.
//   4. Мутация:     const { trigger, isMutating } = useApiMutation(endpoints.X,
//                       { method: 'POST', invalidateKeys: [endpoints.X] })
//                   (src/lib/api-mutations.ts) — JSON или FormData.
//   5. Загрузка файлов: реализации ImageUploadStrategy поверх этого слоя.
//   6. Внешние текстовые файлы (.docx/.txt) — через `textFetcher`.
//   7. Fire-and-forget (инкремент просмотров и т.п.) — вне SWR, через
//      `src/lib/fire-and-forget.ts`.
//
// Все ошибки чтений/мутаций проходят через единый `onError` в `SwrProvider`
// (Sentry + client-logger + useUI().notify), поэтому в компонентах не нужно
// дублировать обработку сетевых ошибок.

/**
 * Типизированная сетевая ошибка, бросаемая fetcher/мутациями.
 * Несёт человекочитаемое сообщение и HTTP-статус (0 — если ответа не было).
 */
export class ApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

/**
 * Общий типизированный fetcher для SWR.
 * Разворачивает конверт `ApiResponse<T>` и возвращает `data`.
 * @throws ApiError при HTTP-статусе не 2xx или `success: false`.
 */
export async function fetcher<T>(key: string): Promise<T> {
    const res = await fetch(key);

    let body: ApiResponse<T> | null = null;
    try {
        body = (await res.json()) as ApiResponse<T>;
    } catch {
        // Тело не JSON — обрабатываем ниже по статусу.
    }

    if (!res.ok) {
        const message = body?.error ?? res.statusText ?? 'Request failed';
        throw new ApiError(message, res.status);
    }

    if (!body || body.success === false) {
        throw new ApiError(body?.error ?? 'Unknown error', res.status);
    }

    return body.data as T;
}

/**
 * Fetcher для внешних текстовых файлов (`.docx`/`.txt`).
 * Возвращает сырой текст, а не `ApiResponse`.
 * @throws ApiError при HTTP-статусе не 2xx.
 */
export async function textFetcher(url: string): Promise<string> {
    const res = await fetch(url);
    if (!res.ok) {
        throw new ApiError(res.statusText || 'Request failed', res.status);
    }
    return res.text();
}

interface ApiRequestInit {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: BodyInit;
    headers?: Record<string, string>;
    /**
     * Не разворачивать `ApiResponse` — вернуть тело ответа как есть.
     * Для эндпоинтов вне конверта (платежи Tochka, send-mail, mobileid).
     */
    raw?: boolean;
}

/**
 * Низкоуровневый запрос вне React-хуков (для реализаций `ImageUploadStrategy`,
 * точечных вызовов с динамическим URL и эндпоинтов вне конверта `ApiResponse`).
 * По умолчанию разворачивает `ApiResponse<T>`; при `raw: true` возвращает тело как есть.
 * В компонентах предпочитайте `useApiMutation`/`useSWR`.
 * @throws ApiError при HTTP-статусе не 2xx или (в не-raw режиме) `success: false`.
 */
export async function apiRequest<T = unknown>(url: string, init: ApiRequestInit = {}): Promise<T> {
    const { raw, ...fetchInit } = init;
    const res = await fetch(url, fetchInit);

    let body: unknown = null;
    try {
        body = await res.json();
    } catch {
        // Тело не JSON — обрабатываем ниже по статусу.
    }

    const envelope = body as ApiResponse<T> | null;

    if (!res.ok) {
        throw new ApiError(envelope?.error ?? res.statusText ?? 'Request failed', res.status);
    }

    if (raw) {
        return body as T;
    }

    if (envelope && envelope.success === false) {
        throw new ApiError(envelope.error ?? 'Unknown error', res.status);
    }

    return envelope?.data as T;
}

/**
 * Загружает файл(ы) через POST multipart/form-data и разворачивает `ApiResponse<T>`.
 * Общий helper для реализаций `ImageUploadStrategy` и точечных загрузок с
 * динамическим URL (например фото участника по id, известному после создания).
 * @param url Эндпоинт загрузки.
 * @param formData Подготовленный FormData.
 * @throws ApiError при HTTP-статусе не 2xx или `success: false`.
 */
export async function uploadFile<T = unknown>(url: string, formData: FormData): Promise<T> {
    return apiRequest<T>(url, { method: 'POST', body: formData });
}
