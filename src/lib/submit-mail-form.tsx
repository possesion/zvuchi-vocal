import * as Sentry from '@sentry/nextjs';
import { apiRequest, ApiError } from '@/lib/api-client';
import { endpoints } from '@/lib/api-endpoints';
import {
    logRequestStart,
    logRequestSuccess,
    logRequestFailure,
    logRequestError,
} from '@/lib/client-logger';

type SubmitMailResult =
    | { ok: true; data: { message?: string } }
    | { ok: false; error?: string };

export const submitMailForm = async (data: unknown): Promise<SubmitMailResult> => {
    const endpoint = endpoints.sendMail;
    const startedAt = performance.now();
    logRequestStart(endpoint, { method: 'POST', module: 'mail-form' });
    try {
        // send-mail отвечает вне конверта ApiResponse ({ message } / { error }) — raw.
        const result = await apiRequest<{ message?: string }>(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
            raw: true,
        });
        const durationMs = Math.round(performance.now() - startedAt);
        logRequestSuccess(endpoint, { method: 'POST', module: 'mail-form', durationMs });
        return { ok: true, data: result };
    } catch (error) {
        const durationMs = Math.round(performance.now() - startedAt);
        if (error instanceof ApiError) {
            logRequestFailure(endpoint, {
                method: 'POST',
                module: 'mail-form',
                status: error.status,
                durationMs,
                error: error.message,
            });
            // Возвращаем понятное пользователю сообщение; статустекст не подходит.
            const userMessage = (error.message && error.message !== 'Request failed')
                ? error.message
                : 'Произошла ошибка';
            return { ok: false, error: userMessage };
        }
        logRequestError(endpoint, error, { method: 'POST', module: 'mail-form' });
        Sentry.captureException(error, { extra: { context: 'submit-mail-form' } });
        return { ok: false, error: 'Произошла ошибка при отправке' };
    }
};
