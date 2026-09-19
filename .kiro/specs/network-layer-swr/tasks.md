# Implementation Plan

- [ ] 1. Установить SWR и подключить глобальный провайдер
  - Установить зависимость `swr`
  - Создать `src/components/providers/swr-provider.tsx` (`'use client'`, `FC<SwrProviderProps>`) с `SWRConfig`; дефолты: общий fetcher, `revalidateOnFocus: true`, `dedupingInterval`
  - Подключить `SwrProvider` в `src/app/layout.tsx` внутри существующих провайдеров (потомок `UIProvider`, чтобы `onError` имел доступ к `useUI().notify`)
  - Тест `src/components/providers/swr-provider.test.tsx`: провайдер прокидывает конфиг (`useSWRConfig` в дочернем компоненте)
  - Demo: приложение собирается и работает с активным `SWRConfig`, поведение не изменилось
  - _Requirements: 1.1, 1.6_

- [ ] 2. Типизированный fetcher + единая обработка ошибок
  - Создать `src/lib/api-client.ts`: класс `ApiError` (`message`, `status`); `fetcher<T>(key)` разворачивает `ApiResponse<T>` и возвращает `data`, бросает `ApiError` при `success:false`/не-2xx; `textFetcher(url)` для внешних `.docx`/`.txt`
  - Реализовать глобальный `onError` в `SwrProvider`: `Sentry.captureException`, `client-logger`, `useUI().notify(message, 'error')`
  - Тест `src/lib/api-client.test.ts` (мок `fetch`): успешный ответ → `data`; `success:false` → `ApiError` с сообщением из `error`; не-2xx → `ApiError` со `status`; `textFetcher` → текст
  - Тест на `onError`: вызывает Sentry/notify (моки)
  - Demo: fetcher — дефолт SWR, юнит-тесты зелёные
  - _Requirements: 1.2, 1.3, 1.4, 1.5_

- [ ] 3. Реестр эндпоинтов (query-key factory) и helper мутаций
  - Создать `src/lib/api-endpoints.ts` со всеми путями `/api/v1/...` и `/api/...` (параметрические — функции, кодирующие аргументы)
  - Создать `src/lib/api-mutations.ts` — `useApiMutation<TArg, TData>(key, options)` поверх `useSWRMutation`: поддержка JSON и `FormData`, унификация `isMutating`/`error`, инвалидация `invalidateKeys` через `mutate`, кастомные `headers`
  - Тест `src/lib/api-endpoints.test.ts`: строки/пути корректны, параметрические функции кодируют аргументы
  - Тест `src/lib/api-mutations.test.tsx`: JSON-ветка ставит `Content-Type`, FormData-ветка — нет; успех вызывает `mutate` для `invalidateKeys`; `isMutating` переключается; ошибка — `ApiError`
  - Demo: импортируемый реестр ключей и хук мутаций
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

- [ ] 4. Эталон — `common/shorts.tsx` (чтение + мутации)
  - Чтение: заменить `useEffect + fetch + useState(urls)` на `useSWR(endpoints.shorts, fetcher)` с `fallbackData: SHORTS`; `isLoading`/`error` из SWR
  - Мутации add/delete: `useApiMutation` + `invalidateKeys: [endpoints.shorts]` вместо ручного `setUrls`; `adding`/`deleting` из `isMutating`; сохранить заголовок `Authorization: 'authorized'`
  - Тест `src/components/common/shorts.test.tsx`: рендер со списком/загрузкой/ошибкой; add/delete ревалидируют ключ; кнопки дизейблятся по `isMutating`
  - Demo: shorts полностью на SWR — эталон паттерна
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.5_

- [ ] 5. Зафиксировать конвенцию
  - Кратко описать паттерн (провайдер, fetcher, реестр эндпоинтов, `useSWR`, `useApiMutation`, загрузки) в комментариях `src/lib/api-client.ts` и/или отразить в этом spec (`design.md`)
  - Не создавать лишних `.md` вне спека без запроса пользователя
  - Demo: по `shorts.tsx` можно повторить паттерн для любого ресурса
  - _Requirements: 2.1, 2.3_

- [ ] 6. Раскатка чтений на остальные интерактивные узлы
  - Перевести на `useSWR`: `src/app/contest/page.tsx` (GET `/api/v1/contest`, GET `/api/v1/contest/vote`), `src/components/sections/gallery.tsx` (GET `/api/v1/concert-photos`)
  - Перевести на `useSWR` с `textFetcher`: `src/components/common/offera.tsx`, `src/components/common/text-preview.tsx`
  - `client-logger`/Sentry — через единый `onError`; сохранить контекст (module/endpoint)
  - Тест: рендеры с мок-SWR (загрузка/данные/ошибка) для затронутых компонентов
  - Demo: чтения идут через кеш SWR
  - _Requirements: 3.1, 3.2, 3.5, 3.6, 7.2_

- [ ] 7. Раскатка мутаций — contest
  - `src/app/contest/page.tsx`: `handleVote` (POST `/api/v1/contest/vote`), `handleDelete` (DELETE contestant), `handleReset` (POST reset) → `useApiMutation` + `invalidateKeys: [endpoints.contest]`; состояния из `isMutating`
  - `src/components/contest/contestant-admin-form.tsx`: create/update (POST/PUT contestants) + фото (POST `.../:id/photo`, FormData) через общий слой
  - Сохранить существующее логирование/Sentry
  - Тест: голосование/удаление/сброс инвалидацируют результаты; форма участника создаёт/обновляет и грузит фото
  - Demo: конкурс полностью на SWR-мутациях
  - _Requirements: 4.1, 4.2, 4.3, 4.6, 7.1, 7.2_

- [ ] 8. Раскатка мутаций — news
  - `src/components/forms/news-add-form.tsx` (POST `/api/v1/news` + cover), `src/components/sections/news/news-edit-form.tsx` (PATCH + cover), `src/components/sections/news/news-feed.tsx` (DELETE) → `useApiMutation`; инвалидация ключей новостей вместо `router.refresh()` там, где чтение на клиенте; `router.refresh()` — где чтение на сервере
  - `src/components/sections/news/news-article.tsx`: view-инкремент (POST `/api/v1/news/:id/view`) → `fireAndForget` helper (`src/lib/fire-and-forget.ts`)
  - Тест: create/edit/delete отрабатывают и ревалидируют; view-инкремент вызывается один раз
  - Demo: раздел новостей на едином слое
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6, 4.7_

- [ ] 9. Раскатка мутаций — wiki и users
  - `src/app/wiki/wiki-add-form.tsx` (POST `/api/v1/wiki` + cover), `src/app/wiki/[id]/term-editor.tsx` (PATCH/DELETE `/api/v1/wiki/:id`) → `useApiMutation` + инвалидация/`router.refresh()` по месту
  - `src/components/sections/users-table.tsx`: смена роли (PATCH `/api/v1/users/:id`), удаление (DELETE) → `useApiMutation`
  - Тест: соответствующие мутации и обновление состояния
  - Demo: вики-редактирование и таблица пользователей на SWR
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6_

- [ ] 10. Единый слой загрузки файлов
  - Свести загрузки к `ImageUploadStrategy` поверх общего слоя (`useApiMutation` FormData-ветка / upload-helper): обновить `src/components/sections/gallery-uploader.tsx` (POST `endpoints.concertPhotos`), `src/components/wiki/wiki-cover-uploader.tsx` (POST/DELETE `endpoints.wikiCover(id)`)
  - Перевести «сырые» FormData-загрузки на общий подход: обложки новостей (`endpoints.newsCover(id)`), фото участника (`endpoints.contestantPhoto(id)`), фото педагога в `src/components/sections/instructor-manager.tsx` (`endpoints.instructorPhoto(id)`) — ТОЛЬКО загрузка фото; server actions не трогаем
  - Тест: стратегия загружает `FormData` и возвращает URL; `remove` вызывает DELETE; ошибка обрабатывается
  - Demo: единообразные загрузки картинок во всех формах
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

- [ ] 11. Формы и платежи
  - `src/lib/submit-mail-form.tsx` (+ вызовы в `src/components/forms/enrollment-form.tsx`, `src/components/modals/enrollment-modal.tsx`) → мутация через общий слой с сохранением `notify()`
  - `src/hooks/usePayments.ts` → `useApiMutation` (createPayment, POST `/api/payments`) + `useSWR`/условный (checkPaymentStatus, GET `/api/payments/:id/status`), сохранив логирование
  - `src/components/forms/payment-form.tsx` (POST `/api/payments`), `src/components/forms/verify-phone-number.tsx` (POST `/api/mobileid/siteverify`) → общий слой
  - `access-token-status` в `payment-form.tsx` → `fireAndForget` helper; `useMobileID` не трогать
  - Тест: отправка формы/оплата/верификация — состояния и ошибки через единый слой
  - Demo: формы и платежи стандартизированы
  - _Requirements: 3.1, 4.1, 4.2, 4.3, 4.7, 7.1, 7.2, 7.3_

- [ ] 12. Перенос чистых чтений в Server Components
  - `src/app/contest/result/page.tsx` → Server Component (`async function`) с прямым вызовом функций из `src/lib/db-prisma.ts`; удалить клиентский GET `/api/v1/contest`
  - Список вики-терминов для `src/components/sections/instructor-edit-form.tsx` → грузить в серверном родителе и передавать пропсом; удалить клиентский GET `/api/v1/wiki`
  - Где уместно — отдавать SSR-данные как `fallbackData` для `useSWR` (`contest/page.tsx`, `shorts.tsx`, `gallery.tsx`), убирая начальный клиентский водопад
  - Тест: соответствующие функции `db-prisma.ts` покрыты; страницы рендерят серверные данные без клиентского `fetch`
  - Demo: контентные чтения на сервере, интерактив — на SWR
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

- [ ] 13. Финальная проверка и чистка
  - Запустить `npm run type-check`, `npm run lint`, `npm run test`, `npm run build`
  - Грепом убедиться, что в клиентском слое не осталось ручного `fetch`+`useState` (кроме осознанно оставленных: `useMobileID` SDK, `fireAndForget` helpers)
  - Проверить, что исключённый серверный слой (`alfa-crm`, `google-people`, `mobileid`, `actions/auth`, `api/operation-list`, `api/payments`) и все server actions НЕ затронуты
  - Удалить дубли/временные файлы
  - Demo: зелёные type-check/lint/тесты/сборка, единый сетевой стандарт по всему клиенту
  - _Requirements: 7.1, 7.3, 7.4, 7.5, 7.6_
