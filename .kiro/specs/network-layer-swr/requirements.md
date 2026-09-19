# Requirements Document

## Introduction

По всему `src/` в клиентских компонентах и хуках повторяется ручной паттерн работы с сетью: загрузка данных через `useEffect`/`useLayoutEffect` + `useState` под `loading`/`saving`/`deleting`/`error`, ручной `fetch`, ручной разбор `.json()`, разнородная обработка ошибок (где-то Sentry, где-то `client-logger`, где-то тосты через `useUI().notify`, где-то ничего) и разное обновление данных после мутаций (`router.refresh()` / локальный `setState` / повторный ручной `fetch`). Нет кеша, дедупликации и ревалидации.

Цель — свести весь **клиентский** сетевой слой к единому стандарту на базе [SWR](https://swr.vercel.app/): единый типизированный fetcher поверх существующего конверта ответа `ApiResponse<T>`, централизованный реестр эндпоинтов (query-key factory), чтения через `useSWR`, мутации через `useSWRMutation` с инвалидацией по ключу (аналог tag-based invalidation из RTK Query `createApi`), единый слой загрузки файлов и единая точка обработки ошибок/диагностики. Инструмент выбран сознательно: SWR, без Redux.

Часть чисто контентных клиентских чтений при этом переносится в Server Components с прямым вызовом функций из `src/lib/db-prisma.ts`.

### Scope

**В объёме (клиентский слой на `fetch`):**
- Клиентские чтения через `fetch` → `useSWR`.
- Клиентские мутации через `fetch` (POST/PUT/PATCH/DELETE, включая FormData-загрузки) → `useSWRMutation` + `mutate`.
- Единый fetcher, реестр эндпоинтов, helper мутаций, единая обработка ошибок.
- Единый слой загрузки файлов на базе существующего `ImageUploader` + `ImageUploadStrategy`.
- Перенос чисто контентных клиентских чтений в Server Components.

**Вне объёма (не трогаем):**
- Server Actions (`createInstructorAction`, `updateInstructorAction`, `deleteInstructorAction`, `submitQuizAction` и др.) — они не `fetch` и уже возвращают `ActionResult<T>`.
- Серверный `fetch` к внешним API и route handlers: `src/lib/alfa-crm.ts`, `src/lib/google-people.ts`, `src/lib/mobileid.ts`, `src/app/actions/auth.ts`, `src/app/api/operation-list/route.ts`, `src/app/api/payments/route.ts`.
- `useMobileID` — работает через SDK, не трогаем.

### Key Decisions (утверждено с пользователем)

- **Инструмент:** SWR, не Redux.
- **Без `createApi`-слоя:** готовые хуки SWR + соглашения (единый fetcher + централизованный реестр эндпоинтов).
- **Server actions из клиентских форм — оставляем как есть.** В `instructor-manager.tsx` под SWR попадает только загрузка фото (POST FormData), но НЕ вызовы server actions.
- **`offera.tsx` и `text-preview.tsx`** (GET внешних `.docx`/`.txt` по URL) — ВКЛЮЧАЕМ в SWR через отдельный text-fetcher.
- **Fire-and-forget** вызовы (`news/:id/view`, `access-token-status`) — оставляем не-SWR, выносим в маленький helper.

### Foundational Facts

- Единый конверт ответа: `ApiResponse<T> = { success: boolean; data?: T; error?: string; timestamp: Date }` (тип в `src/types/api`, пример в `src/app/api/v1/shorts/route.ts`).
- Провайдеры подключаются в `src/app/layout.tsx`: `UIProvider` (даёт `notify()` через `useUI()`), `AuthSessionProvider`.
- Конвенции проекта: файлы kebab-case; компоненты `FC<Props>`/PascalCase; server components — `async function`; `import type` для типов; без `any`; тесты Vitest рядом с кодом (`*.test.ts[x]`).

## Requirements

### Requirement 1 — Единая инфраструктура SWR

**User Story:** Как разработчик, я хочу единый провайдер SWR и типизированный fetcher, чтобы все клиентские запросы имели одинаковые состояния (pending/error/success), кеш и обработку ошибок из одной точки.

#### Acceptance Criteria

1. WHEN приложение рендерится THEN система SHALL оборачивать дерево в глобальный `SWRConfig` (провайдер `src/components/providers/swr-provider.tsx`), подключённый в `src/app/layout.tsx` внутри существующих провайдеров.
2. WHEN SWR выполняет запрос без явного fetcher THEN система SHALL использовать общий типизированный fetcher, который разворачивает `ApiResponse<T>` и возвращает `data`.
3. WHEN ответ имеет `success: false` ИЛИ HTTP-статус не 2xx THEN fetcher SHALL бросать типизированный `ApiError` с сообщением из поля `error`.
4. WHEN запрос или мутация завершается ошибкой THEN система SHALL обрабатывать её в единой точке (`onError` в `SWRConfig` и/или helper мутаций): репорт в Sentry, запись через `client-logger` и уведомление пользователя через `useUI().notify`.
5. WHEN нужен запрос к внешнему текстовому файлу (`.docx`/`.txt`) THEN система SHALL предоставлять отдельный text-fetcher, возвращающий текстовое содержимое, а не `ApiResponse`.
6. WHEN разработчик задаёт дефолты SWR THEN система SHALL настраивать дедупликацию запросов и ревалидацию по фокусу окна.

### Requirement 2 — Реестр эндпоинтов и helper мутаций

**User Story:** Как разработчик, я хочу единый реестр эндпоинтов и обёртку мутаций, чтобы ключи кеша и вызовы мутаций были согласованными и типобезопасными во всём проекте.

#### Acceptance Criteria

1. WHEN компоненту нужен путь к API THEN система SHALL предоставлять его из централизованного модуля `src/lib/api-endpoints.ts` (query-key factory), где параметрические пути описаны функциями.
2. WHEN эндпоинт используется как ключ SWR THEN тот же строковый ключ SHALL применяться и для чтения (`useSWR`), и для инвалидации (`mutate`).
3. WHEN компонент выполняет мутацию THEN система SHALL предоставлять helper (`useApiMutation` в `src/lib/api-mutations.ts`), обёртывающий `useSWRMutation`, с унифицированными `isMutating` и `error`.
4. WHEN мутация успешно завершается THEN helper SHALL инвалидировать переданные ключи через `mutate(key)`, обновляя связанные чтения.
5. WHEN мутация отправляет JSON THEN helper SHALL корректно сериализовать тело и выставлять заголовок `Content-Type: application/json`.
6. WHEN мутация отправляет файл THEN helper SHALL поддерживать `FormData` (multipart) без принудительного JSON-заголовка.

### Requirement 3 — Стандартизация клиентских чтений

**User Story:** Как пользователь, я хочу, чтобы данные на интерактивных страницах загружались с кешированием и корректными состояниями загрузки/ошибки, без лишних повторных запросов.

#### Acceptance Criteria

1. WHEN клиентский компонент читает данные с бэкенда THEN система SHALL использовать `useSWR` с ключом из реестра эндпоинтов вместо ручного `useEffect` + `fetch` + `useState`.
2. WHEN чтение выполняется THEN состояния загрузки и ошибки SHALL браться из значений, возвращаемых `useSWR` (`isLoading`/`error`), а не из локальных `useState`.
3. WHEN у компонента есть начальные данные (например `SHORTS`) THEN система SHALL передавать их в `useSWR` как `fallbackData`.
4. WHEN на конкретный ключ подписаны несколько компонентов THEN SWR SHALL дедуплицировать одновременные запросы к этому ключу.
5. WHERE чтение затрагивает интерактивные узлы (`shorts.tsx`, `contest/page.tsx`, `gallery.tsx`) THE система SHALL переводить их на `useSWR`, сохраняя текущее поведение UI.
6. WHERE чтение — это внешний текстовый файл (`offera.tsx`, `text-preview.tsx`) THE система SHALL использовать `useSWR` с text-fetcher.

### Requirement 4 — Стандартизация клиентских мутаций

**User Story:** Как пользователь, я хочу, чтобы после создания/изменения/удаления данные обновлялись автоматически и надёжно, а кнопки корректно блокировались на время операции.

#### Acceptance Criteria

1. WHEN клиентский компонент выполняет мутацию (POST/PUT/PATCH/DELETE) THEN система SHALL использовать `useApiMutation` вместо ручного `fetch` + `useState`.
2. WHEN мутация выполняется THEN индикаторы (`adding`/`saving`/`deleting`/`isSubmitting`) SHALL браться из `isMutating`.
3. WHEN мутация успешно завершается И данные читаются на клиенте THEN система SHALL инвалидировать соответствующий ключ через `mutate` вместо ручного `setState`.
4. WHEN мутация успешно завершается И данные читаются в Server Component THEN система SHALL использовать `router.refresh()` для обновления серверного дерева.
5. WHERE мутация требует специфического заголовка (например `Authorization: 'authorized'` в `shorts.tsx`) THE система SHALL сохранять этот заголовок.
6. WHEN мутация относится к разделам contest / news / wiki / users / gallery / payments / формы почты и верификации THEN система SHALL переводить их на единый слой согласно инвентаризации в design.
7. WHEN операция является fire-and-forget (`news/:id/view`, `access-token-status`) THEN система SHALL оставлять её вне SWR, вынеся в отдельный маленький helper.

### Requirement 5 — Единый слой загрузки файлов

**User Story:** Как разработчик, я хочу единообразную загрузку изображений во всех формах, чтобы не дублировать FormData-`fetch` в каждом компоненте.

#### Acceptance Criteria

1. WHEN компонент загружает изображение THEN система SHALL использовать существующий `ImageUploader` с реализацией `ImageUploadStrategy`, построенной поверх общего слоя (helper мутаций/fetcher).
2. WHEN стратегия загрузки выполняет upload THEN она SHALL отправлять `FormData` и возвращать URL загруженного файла.
3. WHEN стратегия загрузки выполняет remove THEN она SHALL вызывать соответствующий DELETE-эндпоинт.
4. WHERE существуют «сырые» FormData-загрузки (обложки новостей, фото участника конкурса, фото педагога) THE система SHALL переводить их на общий upload-подход/стратегию.
5. WHEN загрузка завершается ошибкой THEN обработка ошибки SHALL идти через единую точку (Requirement 1.4), сохраняя текущее UI-поведение `ImageUploader`.

### Requirement 6 — Перенос контентных чтений в Server Components

**User Story:** Как пользователь, я хочу, чтобы контентные страницы отдавали данные сразу в HTML (без клиентского спиннера и лишнего HTTP-хопа), сохраняя интерактив там, где он нужен.

#### Acceptance Criteria

1. WHEN страница результатов (`app/contest/result/page.tsx`) отображает данные без интерактива THEN система SHALL рендерить её как Server Component с прямым вызовом функций из `src/lib/db-prisma.ts`.
2. WHEN `instructor-edit-form.tsx` нуждается в списке вики-терминов THEN система SHALL загружать этот список в серверном родителе и передавать его пропсом, убирая клиентский GET `/api/v1/wiki`.
3. WHERE интерактивный компонент имеет контентную часть (`contest/page.tsx`, `shorts.tsx`, `gallery.tsx`) THE система SHALL иметь возможность отдавать SSR-данные как `fallbackData` для `useSWR`, устраняя начальный клиентский водопад.
4. WHEN чтение перенесено на сервер THEN клиентский `fetch` для этого чтения SHALL быть удалён.
5. WHEN контент читается на сервере THEN интерактивные мутации на той же странице SHALL продолжать работать через клиентский SWR-слой.

### Requirement 7 — Сохранение поведения и диагностики (Preservation)

**User Story:** Как владелец продукта, я хочу, чтобы рефакторинг не изменил видимое поведение и не сломал серверный код и диагностику.

#### Acceptance Criteria

1. WHEN пользователь выполняет любое ранее доступное действие (голосование, добавление/удаление shorts, CRUD новостей и вики, смена ролей, загрузки, оплата, верификация, отправка форм) THEN система SHALL сохранять прежний наблюдаемый результат.
2. WHEN происходит ошибка сети THEN система SHALL продолжать репортить её в Sentry и (где применялось) в `client-logger`, не теряя контекст (module/endpoint/method).
3. WHEN код относится к исключённому серверному слою (внешние API, route handlers, server actions, `useMobileID`) THEN система SHALL НЕ изменять его.
4. WHEN рефакторинг завершён THEN `npm run type-check`, `npm run lint`, `npm run test` и `npm run build` SHALL проходить успешно.
5. WHEN в клиентском слое остаётся ручной `fetch` THEN это SHALL быть только осознанно исключённые случаи (`useMobileID` SDK, fire-and-forget helpers).
6. WHEN добавляется новый код THEN он SHALL соответствовать конвенциям проекта (kebab-case файлы, `FC<Props>`, `import type`, отсутствие `any`).
