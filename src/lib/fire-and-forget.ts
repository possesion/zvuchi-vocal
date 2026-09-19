'use client';

import * as Sentry from '@sentry/nextjs';

// ─── Fire-and-forget network helper ──────────────────────────────────────────
//
// Для запросов, результат которых не используется (инкремент просмотров,
// проверка токена и т.п.). Осознанно оставлены вне SWR. Ошибки глушатся и
// репортятся в Sentry, ничего не возвращается.

/**
 * Выполняет запрос без ожидания результата. Ошибки не пробрасываются, а
 * логируются в Sentry.
 * @param url Путь/URL запроса.
 * @param init Опции fetch (метод, заголовки, тело).
 */
export function fireAndForget(url: string, init?: RequestInit): void {
    void fetch(url, init).catch((error) => {
        Sentry.captureException(error, { extra: { endpoint: url, kind: 'fire-and-forget' } });
    });
}
