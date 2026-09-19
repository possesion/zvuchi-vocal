import { useState } from 'react'
import * as Sentry from '@sentry/nextjs'
import { PaymentData, PaymentResponse, PaymentStatus } from '@/types/payment'
import { apiRequest, ApiError } from '@/lib/api-client'
import { endpoints } from '@/lib/api-endpoints'
import {
    logRequestStart,
    logRequestSuccess,
    logRequestFailure,
    logRequestError,
} from '@/lib/client-logger'

export const usePayments = () => {
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const createPayment = async (paymentData: PaymentData): Promise<PaymentResponse | null> => {
        const endpoint = endpoints.payments
        const startedAt = performance.now()
        logRequestStart(endpoint, { method: 'POST', module: 'payment' })
        try {
            setLoading(true)
            setError(null)

            // Платёжный шлюз Tochka отвечает вне конверта ApiResponse — raw.
            const result = await apiRequest<PaymentResponse>(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(paymentData),
                raw: true,
            })

            const durationMs = Math.round(performance.now() - startedAt)
            logRequestSuccess(endpoint, { method: 'POST', module: 'payment', durationMs })
            return result
        } catch (err) {
            const durationMs = Math.round(performance.now() - startedAt)
            const errorMessage = err instanceof Error ? err.message : 'Unknown error'
            setError(errorMessage)
            if (err instanceof ApiError) {
                logRequestFailure(endpoint, { method: 'POST', module: 'payment', status: err.status, durationMs })
            } else {
                logRequestError(endpoint, err, { method: 'POST', module: 'payment' })
            }
            Sentry.captureException(err, { extra: { context: 'payment-create' } })
            return null
        } finally {
            setLoading(false)
        }
    }

    const checkPaymentStatus = async (paymentId: string): Promise<PaymentStatus | null> => {
        const endpoint = endpoints.paymentStatus(paymentId)
        const startedAt = performance.now()
        logRequestStart(endpoint, { method: 'GET', module: 'payment' })
        try {
            setLoading(true)
            setError(null)

            const result = await apiRequest<PaymentStatus>(endpoint, { method: 'GET', raw: true })

            const durationMs = Math.round(performance.now() - startedAt)
            logRequestSuccess(endpoint, { method: 'GET', module: 'payment', durationMs })
            return result
        } catch (err) {
            const durationMs = Math.round(performance.now() - startedAt)
            const errorMessage = err instanceof Error ? err.message : 'Unknown error'
            setError(errorMessage)
            if (err instanceof ApiError) {
                logRequestFailure(endpoint, { method: 'GET', module: 'payment', status: err.status, durationMs })
            } else {
                logRequestError(endpoint, err, { method: 'GET', module: 'payment' })
            }
            Sentry.captureException(err, { extra: { context: 'payment-status-check' } })
            return null
        } finally {
            setLoading(false)
        }
    }

    return {
        loading,
        error,
        createPayment,
        checkPaymentStatus
    }
}
