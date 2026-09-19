// ─── Endpoint registry (query-key factory) ──────────────────────────────────
//
// Единый источник путей/ключей для клиентского сетевого слоя. Значение строки —
// это одновременно URL для fetcher и ключ кеша SWR: один и тот же ключ
// используется для чтения (`useSWR`) и для инвалидации (`mutate`).
// Параметрические пути описаны функциями, кодирующими аргументы.

export const endpoints = {
    shorts: '/api/v1/shorts',
    contest: '/api/v1/contest',
    contestVote: '/api/v1/contest/vote',
    contestReset: '/api/v1/contest/reset',
    contestant: (id: number) => `/api/v1/contest/contestants/${id}`,
    contestants: '/api/v1/contest/contestants',
    contestantPhoto: (id: number) => `/api/v1/contest/contestants/${id}/photo`,
    concertPhotos: '/api/v1/concert-photos',
    wiki: '/api/v1/wiki',
    wikiTerm: (id: string) => `/api/v1/wiki/${encodeURIComponent(id)}`,
    wikiCover: (id: string) => `/api/v1/wiki/${encodeURIComponent(id)}/cover`,
    news: '/api/v1/news',
    newsCover: (id: number) => `/api/v1/news/${id}/cover`,
    newsView: (id: number) => `/api/v1/news/${id}/view`,
    users: '/api/v1/users',
    user: (id: number) => `/api/v1/users/${id}`,
    instructorPhoto: (id: number) => `/api/v1/instructors/${id}/photo`,
    payments: '/api/payments',
    paymentStatus: (id: string) => `/api/payments/${id}/status`,
    sendMail: '/api/send-mail',
    mobileidSiteverify: '/api/mobileid/siteverify',
} as const;
