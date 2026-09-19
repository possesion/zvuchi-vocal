# Design Document — Standardized Client Network Layer on SWR

## Overview

Клиентский сетевой слой vocal-school (Next.js 16 App Router, TypeScript) сейчас реализован «вручную» в каждом компоненте: `useEffect`/`useLayoutEffect` + `useState` для загрузки и состояний, ручной `fetch`, ручной `.json()`, разнородная обработка ошибок и разные способы обновления после мутаций. Нет кеша, дедупликации и ревалидации.

Дизайн вводит единый слой на [SWR](https://swr.vercel.app/) (без Redux), состоящий из пяти строительных блоков:

1. **`SwrProvider`** — глобальный `SWRConfig` с общими дефолтами и единым `onError`.
2. **Типизированный fetcher** поверх конверта `ApiResponse<T>` + отдельный **text-fetcher** для внешних файлов.
3. **Реестр эндпоинтов** (`api-endpoints.ts`) — query-key factory: одни и те же строковые ключи для чтения и инвалидации.
4. **`useApiMutation`** — обёртка над `useSWRMutation` для JSON и FormData, с унифицированными `isMutating`/`error` и инвалидацией ключей.
5. **Единый слой загрузки файлов** — реализации `ImageUploadStrategy` поверх общего слоя.

Плюс точечный перенос чисто контентных клиентских чтений в Server Components с прямым вызовом `src/lib/db-prisma.ts`.

Ключевой замысел: получить декларативный DX, близкий к RTK Query `createApi` (объявляешь эндпоинт-ключ → используешь `useSWR`/`useApiMutation` → инвалидация по ключу как tag-based invalidation), но на стандартном инструменте и без стора.

## Glossary

- **`ApiResponse<T>`**: единый конверт ответа API — `{ success: boolean; data?: T; error?: string; timestamp: Date }` (`src/types/api`).
- **fetcher**: функция, которую SWR вызывает по ключу; здесь разворачивает `ApiResponse<T>` и возвращает `data`.
- **text-fetcher**: вариант fetcher для внешних `.docx`/`.txt`, возвращает текст, а не `ApiResponse`.
- **`ApiError`**: типизированная ошибка, бросаемая fetcher при `success:false`/не-2xx (несёт `message`, `status`).
- **query-key factory**: модуль `api-endpoints.ts`, отдающий строковые ключи/пути; ключ = единица кеша и инвалидации.
- **`useApiMutation`**: обёртка над `useSWRMutation`, унифицирующая мутации (JSON/FormData), `isMutating`, `error`, инвалидацию.
- **`mutate(key)`**: инвалидация/ревалидация кеша SWR по ключу (аналог tag invalidation в RTK Query).
- **`ImageUploadStrategy`**: интерфейс (`src/components/common/image-uploader.tsx`) — `{ upload(file)->Promise<string>; remove?(); accept?; maxSizeMb?; label? }`.
- **fire-and-forget**: запрос, результат которого не используется (инкремент просмотров, проверка токена); остаётся вне SWR.
- **Server Component read**: чтение данных прямым вызовом `db-prisma.ts` на сервере, без HTTP-хопа к своему `/api`.

## Architecture

```mermaid
flowchart TD
  subgraph Layout["src/app/layout.tsx"]
    UI[UIProvider notify] --> Auth[AuthSessionProvider] --> SWRP[SwrProvider / SWRConfig]
  end

  subgraph ClientLayer["Client network layer"]
    SWRP --> READ["useSWR(key, fetcher)"]
    SWRP --> MUT["useApiMutation(key, method)"]
    READ --> CACHE[(SWR cache)]
    MUT -->|mutate key| CACHE
    UPL["ImageUploadStrategy"] --> MUT
  end

  CACHE -->|fetcher unwraps ApiResponse| API[/api/v1/* , /api/*/]
  API --> PRISMA[(Prisma)]

  subgraph ServerLayer["Server Components"]
    SC[Server Component] -->|direct call| DB[db-prisma.ts] --> PRISMA
    SC -.fallbackData.-> READ
  end

  MUT --> ERR{onError}
  READ --> ERR
  ERR --> SENTRY[Sentry]
  ERR --> LOG[client-logger]
  ERR --> NOTIFY[useUI notify]
```

Поток данных:
- **Чтение:** компонент вызывает `useSWR(endpoints.X, fetcher)`; fetcher разворачивает `ApiResponse<T>` → `data`; ошибки идут в единый `onError`.
- **Мутация:** компонент вызывает `useApiMutation(endpoints.X, method)`; при успехе `mutate(relatedKey)` ревалидирует связанные чтения; `isMutating`/`error` — из хука.
- **Загрузка файла:** `ImageUploader` вызывает `strategy.upload(file)`, реализованную поверх общего слоя.
- **Server Component:** контентные чтения идут напрямую в `db-prisma.ts`; при гибриде серверные данные передаются как `fallbackData`.

## Components and Interfaces

### 1. `src/components/providers/swr-provider.tsx`

Клиентский `FC`, оборачивающий `children` в `SWRConfig`. Подключается в `src/app/layout.tsx` внутри `UIProvider`/`AuthSessionProvider` (нужен доступ к `useUI().notify` из `onError`).

Дефолты `SWRConfig`:
- `fetcher` — общий типизированный fetcher (по умолчанию для строковых ключей-URL).
- `revalidateOnFocus: true`, `dedupingInterval` — разумное значение (напр. 2000 мс).
- `onError(error, key)` — единая точка: `Sentry.captureException`, `client-logger` (`logRequestError`/`logRequestFailure`), `notify(message, 'error')`.

```tsx
'use client';

interface SwrProviderProps {
    children: ReactNode;
}

export const SwrProvider: FC<SwrProviderProps> = ({ children }) => { /* SWRConfig */ };
```

Замечание: `notify` доступен через `useUI()`, поэтому `SwrProvider` должен быть **потомком** `UIProvider`.

### 2. `src/lib/api-client.ts`

Типизированный fetcher и ошибки.

```ts
export class ApiError extends Error {
    readonly status: number;
    constructor(message: string, status: number) { super(message); this.status = status; }
}

// Разворачивает ApiResponse<T>. Бросает ApiError при !ok или success:false.
export async function fetcher<T>(key: string): Promise<T>;

// Для внешних текстовых файлов (.docx/.txt) — возвращает текст.
export async function textFetcher(url: string): Promise<string>;
```

Правила:
- Не-2xx → `ApiError(message, status)` (message из `error`, либо статус-текст).
- `success === false` → `ApiError(error ?? 'Unknown error', status)`.
- Иначе → `data as T`.

### 3. `src/lib/api-endpoints.ts` (query-key factory)

Единый источник путей/ключей. Параметрические пути — функции. Значение строки — это и URL для fetcher, и ключ кеша.

```ts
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
```

### 4. `src/lib/api-mutations.ts` — `useApiMutation`

Обёртка над `useSWRMutation`. Поддерживает JSON и FormData, унифицирует состояния, инвалидирует ключи при успехе.

```ts
type MutationMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface ApiMutationOptions {
    method?: MutationMethod;         // default POST
    invalidateKeys?: string[];       // ключи для mutate() при успехе
    headers?: Record<string, string>; // напр. { Authorization: 'authorized' }
}

interface ApiMutationResult<TArg, TData> {
    trigger: (arg?: TArg) => Promise<TData>;
    isMutating: boolean;
    error: ApiError | undefined;
    reset: () => void;
}

// key может быть строкой или функцией пути. arg — JSON-объект ИЛИ FormData.
export function useApiMutation<TArg, TData>(
    key: string,
    options?: ApiMutationOptions,
): ApiMutationResult<TArg, TData>;
```

Поведение:
- Если `arg instanceof FormData` → отправляем multipart без `Content-Type` (браузер сам ставит boundary).
- Иначе → `JSON.stringify(arg)` + `Content-Type: application/json`.
- При успехе → `Promise.all(invalidateKeys.map(k => mutate(k)))`.
- Ошибки разворачиваются как `ApiError` и прокидываются; глобальный `onError`/вызывающий код показывает `notify`.

### 5. Единый слой загрузки файлов

`ImageUploader` и интерфейс `ImageUploadStrategy` уже существуют. Реализации стратегий переводятся на общий слой:
- `gallery-uploader.tsx` → `upload` через POST `endpoints.concertPhotos` (FormData), возвращает URL.
- `wiki-cover-uploader.tsx` → `upload` POST `endpoints.wikiCover(id)`, `remove` DELETE `endpoints.wikiCover(id)`.
- «Сырые» FormData-загрузки переводятся на стратегию/общий upload-helper:
  - обложки новостей → `endpoints.newsCover(id)`,
  - фото участника → `endpoints.contestantPhoto(id)`,
  - фото педагога (`instructor-manager.tsx`) → `endpoints.instructorPhoto(id)` (ТОЛЬКО загрузка фото; server actions не трогаем).

Общий upload может быть реализован через `useApiMutation` (FormData-ветка) либо тонкую функцию `uploadFile(url, file): Promise<string>` поверх fetcher — стратегии инкапсулируют вызов.

### 6. Fire-and-forget helper

`src/lib/fire-and-forget.ts` (маленький): `fireAndForget(url, init?)` — выполняет `fetch`, глушит/логирует ошибку в Sentry, ничего не возвращает. Используется для:
- `news-article.tsx` → POST `endpoints.newsView(id)`,
- `payment-form.tsx` → POST `/api/access-token-status`.

## Data Models

Слой не вводит новых доменных моделей; опирается на существующие типы (`ContestResult`, `WikiTermRow`, `Instructor`, новостные типы и т. д.) и на конверт `ApiResponse<T>`. Новые типы — только инфраструктурные: `ApiError`, `ApiMutationOptions`, `ApiMutationResult`, `MutationMethod`.

## Inventory — что и куда переводится

### A. Клиентские чтения → `useSWR`

| Файл | Endpoint(ы) | Примечание |
|---|---|---|
| `src/components/common/shorts.tsx` | GET `/api/v1/shorts` | эталон; `fallbackData: SHORTS` |
| `src/app/contest/page.tsx` | GET `/api/v1/contest`, GET `/api/v1/contest/vote` | интерактив |
| `src/app/contest/result/page.tsx` | GET `/api/v1/contest` | → Server Component (Req 6.1) |
| `src/components/sections/gallery.tsx` | GET `/api/v1/concert-photos` | интерактив |
| `src/components/sections/instructor-edit-form.tsx` | GET `/api/v1/wiki` | → пропс от серверного родителя (Req 6.2) |
| `src/components/common/offera.tsx` | GET внешн. `.docx`/`.txt` | text-fetcher |
| `src/components/common/text-preview.tsx` | GET внешн. `.txt` | text-fetcher |
| `src/hooks/usePayments.ts` | GET `/api/payments/:id/status` | `useSWR`/условный |

### B. Клиентские мутации → `useApiMutation` + `mutate`

| Файл | Операции |
|---|---|
| `src/components/common/shorts.tsx` | POST/DELETE `/api/v1/shorts` (заголовок `Authorization: 'authorized'`) |
| `src/app/contest/page.tsx` | POST `/api/v1/contest/vote`, DELETE `/api/v1/contest/contestants/:id`, POST `/api/v1/contest/reset` |
| `src/components/contest/contestant-admin-form.tsx` | POST/PUT `/api/v1/contest/contestants[/:id]` + POST `.../:id/photo` (FormData) |
| `src/components/sections/users-table.tsx` | PATCH/DELETE `/api/v1/users/:id` |
| `src/components/forms/news-add-form.tsx` | POST `/api/v1/news` + POST `/api/v1/news/:id/cover` |
| `src/components/sections/news/news-edit-form.tsx` | PATCH `/api/v1/news` + POST `/api/v1/news/:id/cover` |
| `src/components/sections/news/news-feed.tsx` | DELETE `/api/v1/news` |
| `src/app/wiki/wiki-add-form.tsx` | POST `/api/v1/wiki` + cover |
| `src/app/wiki/[id]/term-editor.tsx` | PATCH/DELETE `/api/v1/wiki/:id` |
| `src/components/sections/gallery.tsx` | DELETE `/api/v1/concert-photos` |
| `src/hooks/usePayments.ts` | POST `/api/payments` |
| `src/lib/submit-mail-form.tsx` | POST `/api/send-mail` (исп. в `enrollment-form.tsx`, `enrollment-modal.tsx`) |
| `src/components/forms/payment-form.tsx` | POST `/api/payments` |
| `src/components/forms/verify-phone-number.tsx` | POST `/api/mobileid/siteverify` |
| `src/components/sections/instructor-manager.tsx` | ТОЛЬКО POST `/api/v1/instructors/:id/photo` (server actions не трогаем) |

### C. Загрузки файлов (стратегии `ImageUploadStrategy`)

- Уже стратегии: `gallery-uploader.tsx`, `wiki-cover-uploader.tsx`.
- Свести к общему подходу «сырые» загрузки: news covers, contestant photo, instructor photo.

### D. Fire-and-forget (вне SWR, через helper)

- `news-article.tsx` (POST `/api/v1/news/:id/view`), `payment-form.tsx` (POST `/api/access-token-status`).

### E. Server Components (перенос чтения)

- `app/contest/result/page.tsx` → серверный рендер через `db-prisma.ts`.
- Список терминов для `instructor-edit-form.tsx` → загрузка в серверном родителе, передача пропсом.
- Гибрид (SSR `fallbackData`): `contest/page.tsx`, `shorts.tsx`, `gallery.tsx` — по возможности.

### F. Исключено (НЕ трогаем)

- `src/lib/alfa-crm.ts`, `src/lib/google-people.ts`, `src/lib/mobileid.ts`, `src/app/actions/auth.ts`, `src/app/api/operation-list/route.ts`, `src/app/api/payments/route.ts`.
- Все server actions (`createInstructorAction`/`updateInstructorAction`/`deleteInstructorAction`, `submitQuizAction`).
- `useMobileID` (SDK).

## Error Handling & Diagnostics

Единая точка обработки — `onError` в `SWRConfig` (для чтений и мутаций через SWR) плюс проброс `error` из `useApiMutation` для локального UI (например дизейбл/сообщение в форме).

- **Sentry:** `captureException` с extra `{ endpoint, method, module }`, где известно.
- **client-logger:** сохраняем `logRequest*` там, где они уже были (contest, payments, mail-form), встраивая вызовы в fetcher/helper или колбэки, чтобы не потерять контекст (`module`, `status`, `durationMs`).
- **Тосты:** `useUI().notify(message, 'error')` для пользовательских ошибок; success-нотификации сохраняем там, где были.

## Testing Strategy

Тесты — Vitest + Testing Library, рядом с кодом (`*.test.ts[x]`). Существующая инфраструктура: `@testing-library/react`, `jsdom`, `@vitejs/plugin-react`, `fast-check`.

### Unit
- `api-client.ts`: `fetcher` — успешный `ApiResponse` → `data`; `success:false` → `ApiError` (message из `error`); не-2xx → `ApiError` со `status`. `textFetcher` — возвращает текст. (Req 1.2, 1.3, 1.5)
- `api-endpoints.ts`: корректные строки/пути, параметрические функции кодируют аргументы. (Req 2.1)
- `api-mutations.ts`: `useApiMutation` — JSON-ветка ставит `Content-Type`, FormData-ветка не ставит; при успехе вызывает `mutate` для `invalidateKeys`; `isMutating` переключается; ошибки приходят как `ApiError`. (Req 2.3–2.6, 4.2, 4.3)
- `fire-and-forget.ts`: выполняет запрос, глушит ошибку (Sentry-мок вызывается). (Req 4.7)

### Component
- `SwrProvider`: прокидывает конфиг (`useSWRConfig`), `onError` вызывает Sentry/notify (моки). (Req 1.1, 1.4)
- `shorts.tsx` (эталон): рендер со списком/загрузкой/ошибкой; add/delete ревалидируют ключ; кнопки дизейблятся по `isMutating`; сохранён заголовок `Authorization`. (Req 3.1–3.3, 4.1–4.3, 4.5)
- Ключевые узлы после раскатки: `contest`, `gallery`, `news-*`, `wiki-*`, `users-table` — состояния загрузки/ошибки из SWR, мутации инвалидируют/`router.refresh()`. (Req 3.5, 4.6)
- `offera.tsx`/`text-preview.tsx`: чтение через text-fetcher. (Req 3.6)
- Стратегии загрузки: `upload` шлёт FormData и возвращает URL, `remove` вызывает DELETE, ошибка обрабатывается. (Req 5.2, 5.3, 5.5)

### Server Components
- `app/contest/result/page.tsx`: покрытие соответствующей функции `db-prisma.ts`; страница рендерит серверные данные без клиентского `fetch`. (Req 6.1, 6.4)
- `instructor-edit-form.tsx`: список терминов приходит пропсом, клиентский GET удалён. (Req 6.2, 6.4)

### Preservation / регрессии
- Наблюдать текущее поведение ключевых действий до рефактора и подтвердить идентичный видимый результат после (голосование, shorts add/delete, CRUD news/wiki, смена ролей, загрузки, оплата, верификация, отправка форм). (Req 7.1)
- Проверить, что исключённый серверный слой и server actions не изменены. (Req 7.3)
- Финальные проверки: `npm run type-check`, `npm run lint`, `npm run test`, `npm run build`. (Req 7.4)
- Грепом убедиться, что в клиентском слое не осталось ручного `fetch`+`useState`, кроме `useMobileID` и fire-and-forget helper. (Req 7.5)

## Rollout Order

1. Инфраструктура (провайдер, fetcher, реестр, helper мутаций) — не меняет поведения.
2. Эталон на `shorts.tsx` (чтение + мутации) + фиксация конвенции.
3. Раскатка чтений, затем мутаций по разделам (contest → news → wiki/users), затем загрузки файлов, затем формы/платежи.
4. Перенос контентных чтений в Server Components.
5. Финальная проверка и чистка.

Порядок обеспечивает демонстрируемость каждого инкремента и изоляцию рисков: инфраструктура и эталон идут первыми, широкий рефактор — после подтверждённого паттерна.
