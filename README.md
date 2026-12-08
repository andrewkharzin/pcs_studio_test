# pcs_studio · NOCTURNE Panel CAD Studio

Web-based CAD system for designing electrical panel schematics.

Монорепо на **pnpm workspaces + Turborepo**: расчётное ядро, схемы данных и дизайн-система вынесены
в отдельные пакеты, клиент — Vite SPA, бэкенд — Supabase (миграции подключаются отдельным этапом).

## Структура

```
apps/
└─ web/                     # Vite + React 19 SPA
   ├─ src/app/              # роутер, shell (AppShell, ProjectLayout, табы, меню)
   ├─ src/features/         # object, circuits, panel, simulator, scheme, sddv, cables, catalog, collab, journal, report, admin (shell, каталог, модерация, дашборд, настройки)
   ├─ src/entities/         # типизированные запросы к таблицам Supabase
   ├─ src/shared/           # lib (supabase, форматтеры), hooks
   └─ src/workers/          # scheme.worker.ts, pdf.worker.ts
packages/
├─ core/                    # @nocturne/core — чистый TS: model, calc, checks, catalog, sim, wiring, render
├─ schema/                  # @nocturne/schema — zod-схемы + типы БД для supabase-js
├─ ui/                      # @nocturne/ui — дизайн-токены и компоненты (палитра из ui_template.html)
└─ tsconfig/                # @nocturne/tsconfig — общие tsconfig-пресеты
supabase/
├─ config.jsonc             # конфиг Supabase CLI 3.x
└─ functions/               # Edge Functions (заготовки: entitlement-check, render-pdf, stripe-webhook, ...)
.github/workflows/ci.yml
turbo.json
pnpm-workspace.yaml
ui_template.html            # исходный HTML-прототип дизайна
implement_plan.txt          # архитектурный план
```

> Миграции SQL — `supabase/migrations/0001…0019`: домен в схеме `core`, каталог в `catalog`,
> биллинг в `billing`, а `public` — API-слой (updatable views + RPC). Сид — `supabase/seed.sql`.
> После `supabase migration up` перегенерируйте типы: `pnpm db:types`.

## Быстрый старт

```bash
pnpm install
cp apps/web/.env.example apps/web/.env   # вписать VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
pnpm dev                                 # http://localhost:5173
```

Без `.env` приложение работает в локальном режиме: маршруты, демо-модель и расчёты ядра доступны,
Supabase-запросы возвращают пустые наборы.

## Пакеты

| Пакет | Назначение |
| --- | --- |
| `@nocturne/core` | Подбор автоматов и кабеля, ΔU, баланс фаз, длины трасс, симулятор защит, SVG-однолинейка. Изоморфный: браузер, воркер, Deno |
| `@nocturne/schema` | Zod-схемы ввода (проект, помещение, потребитель, группа, аппарат), лимиты тарифов, типы таблиц БД |
| `@nocturne/ui` | Дизайн-токены (`styles.css`) и компоненты: Button, Panel, Kpi, Tag, Pill, Logo, EmptyState, Hint |
| `@nocturne/tsconfig` | `base.json`, `library.json`, `react-lib.json`, `react-app.json` |

## Дизайн-система

Палитра, типографика и компонентные классы перенесены из `ui_template.html` (NOCTURNE v3):
тёмный фон `#121417`, акцент `#FF6B2C`, Space Grotesk + Manrope.

- токены — `packages/ui/src/styles/tokens.css`
- компоненты и формы — `packages/ui/src/styles/components.css`, `forms.css`, `data.css`
- стили шапки, табов и меню — `apps/web/src/app/shell/shell.css`

## Скрипты

| Команда | Действие |
| --- | --- |
| `pnpm dev` | Vite dev-server с HMR |
| `pnpm build` | `tsc -b` + сборка `apps/web` |
| `pnpm lint` | oxlint по всем пакетам |
| `pnpm typecheck` | tsc по всем пакетам |
| `pnpm test` | vitest для `@nocturne/core` |
| `pnpm supabase:start` / `stop` / `status` | локальный стек Supabase |
| `pnpm db:types` | генерация типов БД после применения миграций |

## Supabase

Схемы (миграции `0001…0016`):

| Схема | Содержимое |
| --- | --- |
| `core` | `organizations`, `memberships`, `projects`, `floors`, `rooms`, `consumers`, `circuits`, `project_devices`, `project_revisions`, `test_protocols`, `exports`, `share_links`, `audit_log`, `project_collaborators`, `project_proposals`, `project_comments`, `project_events` |
| `catalog` | `brands`, `skus`, `sku_equivalents` (глобальные + тенантные артикулы), `categories`, `canonical_components`, `manufacturer_mappings`, `import_batches`, `import_staging`, `user_components` |
| `billing` | `subscriptions`, `usage_counters`, `plan_limits` |
| `public` | API-слой PostgREST: `security_invoker`-представления с теми же именами + RPC |

- Клиент: `apps/web/src/shared/lib/supabase.ts` (типизирован через `Database`).
- Realtime: `apps/web/src/features/collab/useCollab.ts` (presence).
- Сохранение: `apps/web/src/features/project/sync.ts` — дебаунс 600 мс и RPC
  `save_project_snapshot` (оптимистичная ревизия, SQLSTATE `40001` при конфликте).
- Проверка контракта БД после миграций: `supabase/scripts/verify_db_contract.sql` — таблица PASS/FAIL
  по колонкам, RPC, грантам, RLS-политикам и функциональный прогон снапшота v2 (`ROLLBACK` в конце).
- Изоляция тенантов: RLS-политики на каждой таблице через `core.is_member` / `core.has_role`;
  составные внешние ключи `(project_id, org_id)` не дают утечь дочерним сущностям.
- Онбординг: триггер `core.bootstrap_organization` создаёт владельца, триал и счётчик периода.
- Аудит: триггер `core.audit_project_change` пишет `core.audit_log` на insert/update/delete проекта.
- Edge Functions в `supabase/functions`: `entitlement-check` — каркас квот (лимиты в `billing.plan_limits`),
  остальные (`render-pdf`, `stripe-webhook`, `catalog-import`, `project-share`) — заглушки 501.

## Ведение объектов

Создание объекта — диалог «Новый объект» на `/app`: имя, тип и шаблон структуры.

| Тип | Что создаётся |
| --- | --- |
| Дом · коттедж (`house`) | этажи 1…N, на каждом — помещения; трасса до щита растёт с этажом |
| Квартира (`flat`) | «Квартира» + комнаты 1…N, 1 фаза |
| Техпомещение (`tech`) | одна комната без этажа (щитовая, ИТП, насосная): влажная зона, кабель в земле |
| Коммерция (`comm`) | этажи 1…N с залами |

- Шаблоны живут в ядре — `@nocturne/core/objectTemplates`: `createObjectTemplate`, `createObjectModel`,
  `applyObjectTemplate` и точечные мутации `addFloor` / `addRoom` / `removeFloor` / `removeRoom` /
  `addConsumer` / `removeConsumer`. Мутации работают на immer-draft, поэтому сразу попадают в undo и автосохранение.
- Редактор структуры — `/app/p/:id/object`, панели «Структура объекта» и «Потребители»: этажи, помещения
  (площадь, периметр, высота, трасса, проводка, влажность, Ku) и потребители (кВт, количество, фазы, категория, пуск).
  Пункты меню «Объект» дублируют быстрые действия.
- Хранение: `projects.layout` версии 2 — `{ version: 2, panel, devices, structure: { floors, rooms, consumers, circuits } }`.
  Разбор терпимый (`packages/schema/src/layout.ts`), проект версии 1 открывается без структуры и не ломается.
- Группы и аппараты: «Объект → Сгенерировать группы из объекта», затем «Щит → Авто-компоновка DIN».
- Онбординг: если у пользователя ещё нет организации, первый «Новый объект» создаёт её сам
  (`organizations_insert` + триггер `core.bootstrap_organization` выдаёт `owner` и подписку) —
  отдельный шаг «заведите организацию» не нужен.
- Локальный режим: объект живёт в сторе до перезагрузки страницы; с настроенным Supabase сохраняется
  в БД с проверкой ревизии (`save_project_snapshot`).

## Админка SaaS

Раздел `/app/admin` — управление сервисом, доступно только платформенному администратору.

| Маршрут | Что делает |
| --- | --- |
| `/app/admin` | **Shell админки**: collapsible-сайдбар с группами, хлебные крошки, палитра ⌘K, быстрые действия, тема, профиль |
| `/app/admin/dashboard` | KPI (пользователи, организации, эталон, модерация), график активности и последние события |
| `/app/admin/users` | DataTable: сортировка, фильтр статуса, пагинация, выбор строк и массовая блокировка; состояние в URL |
| `/app/admin/catalog` | Эталонный каталог: публикация/снятие, очередь брака, маппинги, мастер импорта, журнал батчей |
| `/app/admin/moderation` | Модерация компонентов организаций, публикация в общую библиотеку |
| `/app/admin/landing` | Статические блоки главной страницы: текст, акцент, публикация, сброс к значению из кода |
| `/app/admin/settings` | Профиль, тема интерфейса, горячие клавиши, диагностика подключения |

### Админ-панель: SaaS-shell

Панель собрана по принципам Linear/Stripe Dashboard, но на **существующей дизайн-системе**
(`@nocturne/ui` + CSS-переменные): Tailwind, shadcn/ui, TanStack Query/Table и recharts не добавлялись —
правило «никаких новых зависимостей без согласования». Что реализовано из стратегии `features/adminui.md`:

- **Sidebar**: группы «Обзор / Доступ / Каталог / Контент / Система», workspace-карточка, сворачивание
  в иконки с сохранением в `localStorage`, мобильный режим — выезжающая панель.
- **Topbar**: хлебные крошки, кнопка поиска (`⌘K`), быстрые действия, переключатель темы, «?» — шорткаты.
- **Command palette** (`⌘K`): поиск по разделам и действиям, `↑↓`/`Enter`/`Esc`, `role="listbox"`/`aria-selected`.
- **Keyboard-first**: `g d` / `g u` / `g c` / `g m` / `g l` / `g s` — переходы, `?` — шорткаты; в полях ввода не перехватываются.
- **Тема**: `data-admin-theme` на `<html>`, светлая палитра переопределяет переменные только под `.adm-shell`
  (студия и лендинг остаются тёмными), выбор персистится.
- **DataTable**: toolbar → таблица → пагинация, сортировка по клику на заголовок, выбор строк и массовые действия,
  skeleton-заготовки и пустое состояние с CTA; URL-state страницы — `useSearchParams` (аналог `nuqs`).
- **Dashboard**: KPI-карточки с дельтой и спарклайном, график активности на чистом SVG (аналог recharts),
  последние события (пользователи + импорты) и быстрые действия.
- **Settings**: вертикальные вкладки — профиль (сессия), внешний вид (тема, компактный сайдбар),
  горячие клавиши, диагностика (хост Supabase, claim, ответ `is_platform_admin`).

Если нужен именно стек из `adminui.md` (Tailwind + shadcn + React Query + TanStack Table + recharts + nuqs + sonner),
это отдельная задача с согласованием зависимостей и миграцией стилей — текущая реализация повторяет UX,
а не библиотеки.

Признак администратора — claim `app_metadata.nocturne_role = "admin"`. `app_metadata` меняется только
через `service_role`, поэтому клиент подделать его не может (`core.is_platform_admin()`):

```sql
update auth.users
   set raw_app_meta_data = raw_app_meta_data || '{"nocturne_role": "admin"}'::jsonb
 where email = 'admin@example.com';
-- затем пользователь перелогинивается: claim попадает в новый JWT
```

Готовый скрипт с проверками и отзывом роли — `supabase/scripts/grant_platform_admin.sql` (выполнять только
через SQL Editor, `psql` или Studio, никогда из браузера).

Если раздел отвечает «Доступ ограничен», на экране теперь есть диагностика: **проект Supabase** (хост из
`VITE_SUPABASE_URL`), **claim в текущем JWT** и **ответ RPC**. Частые причины:

| Диагностика | Причина | Что делать |
| --- | --- | --- |
| хост не тот, где применялись миграции | фронт смотрит в другой проект | поправить `apps/web/.env` и перезапустить `pnpm dev` |
| claim в JWT «нет» | токен выдан до выдачи прав | «Выйти и войти заново» |
| RPC: «нет функций админки» | в проекте нет миграции 0015 | `supabase db push` / применить 0015 |

Доступ к данным идёт через RPC миграции `0015`: `admin_list_users`, `admin_list_orgs`,
`admin_set_membership`, `admin_remove_membership`, `admin_set_user_blocked`. Это `SECURITY DEFINER`
функции с проверкой прав (`42501`), поэтому `service_role` в браузер не попадает. Блокировка
выставляется в `auth.users.banned_until` — GoTrue не пускает такого пользователя при логине.

Статические тексты главной живут в `core.site_blocks` (публичное представление `public.site_blocks`):
- читать опубликованные блоки может даже `anon` (лендинг открыт без входа), запись — только админ;
- HTML не хранится: акцент (подсвеченное слово, тег карточки) — отдельное поле, поэтому XSS через
  контент невозможен;
- лендинг рендерит дефолты из `apps/web/src/entities/site/defaults.ts`, затем подменяет их данными БД —
  без Supabase страница остаётся рабочей.

## Редактор щита (перенос VoltGrid в NOCTURNE)

Возможности прототипа VoltGrid (2D/Half-3D щит, стикеры, осциллограф, пошаговый монтаж) перенесены
в монорепо как часть доменной модели, а не отдельное приложение:

- **`@nocturne/core/panel`** — расчёт щита: `buildPanel` (модули, провода, energization, BOM,
  кабельный журнал, проверки), `composePanelDevices` (авто-компоновка из групп),
  мутации `placeModule` / `shiftDevice` / `removeDevice` / `addSticker` / `connectWire` / `removeWire`.
- **`@nocturne/core/panelCatalog`** — палитра DIN, цвета жил, шаблоны стикеров, цены кабеля.
- **`@nocturne/core/sim`** — `scopeFrame` для осциллографа (чистая функция без DOM).
- **UI** — `apps/web/src/features/panel`: `PanelViewport` (2D / Half-3D изометрия с анимацией
  сборки, демонтажа и тока), `PaletteSidebar`, `InspectorSidebar`, `Oscilloscope`,
  `ConsumersDrawer`; стили — `features/panel/panel.css` на токенах `@nocturne/ui`.

Персистентность: паспорт объекта → `projects.params`, компоновка/стикеры/провода/аппараты →
`projects.layout` (jsonb). Автосохранение — дебаунс 600 мс (`features/project/sync.ts`),
схема и RLS — `supabase/migrations/0001…0011`, оптимистические ревизии — RPC
`save_project_snapshot` (история в `core.project_revisions`).

## Канонический каталог и свои компоненты (feat02)

Каталог разделён на два слоя, как требует инженерный SaaS:

| Слой | Таблицы | Кто пишет |
| --- | --- | --- |
| Reference (без `org_id`) | `catalog.categories`, `catalog.canonical_components`, `catalog.manufacturer_mappings`, `catalog.import_batches` | только платформенный админ (`core.is_platform_admin`) |
| Tenant (`org_id`) | `catalog.user_components`, `core.projects`, … | организация, по RLS (`core.has_role` / `core.is_member`) |

**Почему не schema-per-tenant.** PostgREST в Supabase экспонирует фиксированный список схем, миграции и
бэкапы пришлось бы гонять по каждой схеме, а типобезопасный клиент — генерировать на тенанта.
Гибрид «reference + `org_id`+RLS» даёт ту же изоляцию (проверено: чужой пользователь видит 0 строк,
`update` эталона из тенанта затрагивает 0 строк) при обычных миграциях. Схема-на-тенанта уместна,
если клиентов десятки и требуются отдельные бэкапы/квоты на уровне БД.

### Нормализация и ETL
- `catalog.canonical_components` — каноническая модель: строгие числа `rated_current_a`,
  `rated_voltage_v`, `breaking_capacity_ka`, `width_modules`, `poles`, `diff_ma`, `price` + `category`
  (справочник `catalog.categories`) и **`raw_data` (jsonb)** — исходная строка для аудита.
- `catalog.convert_unit(value, field, unit)` — приведение к канону: кА↔А, мА↔А, кВ→В,
  **мм → модули DIN (18 мм)**, дюймы → модули; `catalog.safe_number` понимает запятую и мусор → `NULL`.
- `catalog.manufacturer_mappings` — правила на производителя: `fields` (канон → колонка файла),
  `units` (единицы источника), `options` (`default_category`, `category_map`, напр. «УЗО» → `rcd`).
- `catalog.import_canonical_rows(batch, rows)` — один ETL-движок: применяет маппинг, конвертирует,
  валидирует, пишет черновики (`is_active = false`) и отчёт по браку; `catalog.publish_components`
  публикует батч в общий каталог, `catalog.canonical_issues` — очередь брака.
- Валидатор один на клиент и сервер: `catalog.component_problems` ↔ `@nocturne/core/components`
  (`componentProblems`) — «невозможные» детали (нулевая ширина, УЗО без уставки, кА = 0) не попадают в расчёт.

### Свои компоненты и модерация
- `catalog.user_components` повторяет канон + `base_component_id` (ссылка на эталон), `source`,
  `status` (`draft → pending → approved/rejected/archived`), `problems` (результат валидации),
  `share_requested` (согласие на общую библиотеку), `custom_data` (jsonb).
- Запись — только через RPC (`catalog_submit_user_component`, `catalog_delete_user_component`):
  прямые `insert/update` из клиента заблокированы RLS, поэтому статус модерации подделать нельзя.
- Слияние для расчётов: `catalog.effective_components(org)` = опубликованный эталон **+ оверрайды
  организации** (COALESCE: физика эталона, значения пользователя приоритетнее) + собственные позиции.
  То же правило в ядре — `mergeComponent(base, override)`; `specFromRow` даёт `kind` для панели.
- Модерация (контур Б): `catalog_moderate_user_component(id, 'approve'|'reject'|'archive', note, publish)`;
  при `publish` и согласии организации компонент попадает в общую библиотеку (с записью `contributed_by`).

### Интерфейсы
| Маршрут | Что делает |
| --- | --- |
| `/app/admin/catalog` | **Контур А**: эталон с фильтрами и публикацией/снятием, очередь брака, визуальный редактор маппингов, **мастер импорта** (drag&drop колонок → staging → очередь валидации) и журнал батчей |
| `/app/admin/moderation` | **Контур Б**: очередь компонентов организаций, «одобрить / одобрить + в общую / отклонить / в архив» |
| `/app/p/:id/catalog` | Студия: эффективный каталог (эталон + свои), базовая цена и цена клиента со скидкой, форма своего компонента с live-валидацией |

### Двухэтапный импорт прайсов (SUBPART02)

Тяжёлую работу выполняет БД — в стеке нет Node-бэкенда, а добавлять `exceljs`/`BullMQ` не понадобилось:

| Этап | Что происходит |
| --- | --- |
| 1. Staging | `catalog_stage_rows(batch, rows)` — сырые строки (JSONB) чанками по 200 попадают в `catalog.import_staging` без нормализации; ничего не теряется, интерфейс не блокируется |
| 2. Transform | `catalog_transform_staging(batch)` — регекс-парсер названий, нормализация по маппингу, валидатор и поиск аналога; невалидные строки → `needs_review` |
| 3. Очередь | `catalog_staging_list` / `catalog_update_staging` / `catalog_reject_staging` / `catalog_attach_staging` — ручные правки, подсказки «на что похоже», привязка к эталону |
| 4. Приём | `catalog_accept_staging(batch)` — принятые строки становятся черновиками эталона, дальше обычная публикация |

- **Регекс-парсер** `catalog.parse_component_name` (+ TS-зеркало `parseComponentName` в ядре):
  `AV-6 1P 10A (B) 6kA` → артикул `AV-6`, ток 10 А, полюса 1, кривая B, 6 кА;
  `УЗО 40А 30мА 2P тип A` → 40 А, уставка 30 мА, 2P, тип A; ширина из мм → модули (18 мм).
- **Сопоставление** вместо `npm-fuzzy` — `pg_trgm` (расширение уже стоит) + совпадение характеристик:
  `catalog.suggest_base(name, sku, limit, category, current, poles, ka)`; score ≥ 0.9 — авто-привязка к эталону.
- **Валидация** — zod-схемы строки staging в `@nocturne/schema` (`importRowSchema`, `parsedComponentSchema`,
  `stagingRowSchema`, `stagingEditSchema`) плюс единый валидатор физики (БД ↔ `@nocturne/core`).
- **React только для правил и разбора ошибок**: экран «Маппинг колонок» с перетаскиванием колонок
  (HTML5 DnD, без библиотек), превью файла и «Очередь валидации».
- **Цены**: в каталоге хранится базовая цена без НДС (`price_base`, `vat_rate`, триггер держит `price`
  с НДС в согласии), а цена клиента считается на лету — `clientPrice(base, { vatRate, discountPct, brandMult })`.
  Смена скидочной политики не требует переимпорта прайса.
- **Excel (.xlsx) сознательно не поддержан**: парсинг ZIP/XML требует новой зависимости. При необходимости
  это отдельный шаг — `exceljs` в Edge Function (потоковое чтение) + тот же staging; формат входа сейчас —
  CSV с заголовком или JSON-массив.

Проверки: `tsc`, `oxlint`, `vite build`, тесты ядра (`components.test.ts` — 16 тестов на конверсии,
слияние и валидацию) плюс SQL-прогон ETL/модерации и RLS-изоляции на живом проекте.

## Совместная работа, журнал и SDVV

Миграция `0017` добавляет приглашённых участников с проектными ролями, очередь предложенных
правок с утверждением/откатом, диалог с монтажниками (включая фото) и «умный» журнал работ.
Все записи идут через SECURITY DEFINER RPC — клиент не может подделать автора, статус правки
или организацию; чтение — представления `public` под RLS (`core.can_view_project`).

| Роль | Что можно |
| --- | --- |
| `owner` / `admin` организации | Полный доступ: утверждение и откат правок, приглашения, роли |
| `engineer` организации | Прямые правки схем и щита (как раньше), комментарии, предложения |
| `editor` (приглашённый) | Готовит правки локально, отправляет на утверждение, комментирует |
| `installer` (приглашённый) | Просмотр + комментарии, фото работ, диалог с инженером |
| `viewer` (приглашённый) | Только просмотр: схемы, щит, отчёты, журнал |

- Таблицы: `core.project_collaborators` (почта, роль, статус), `core.project_proposals`
  (снапшот `params`/`layout`, `base_revision`, `snapshot_before` для откатa),
  `core.project_comments` (аппарат, фото, resolved), `core.project_events` (журнал).
- Приглашение связывается с пользователем по email при входе — RPC `claim_project_invites`
  (клиент вызывает её перед чтением прав). Доступ к проекту даёт политика
  `projects_select_collaborator`.
- Правки: `submit_project_proposal` → `approve_project_proposal` (применяет снапшот, поднимает
  ревизию и пишет `snapshot_before`) → при необходимости `rollback_project_proposal`
  (возвращает состояние до утверждения, тоже новой ревизией — история не теряется).
- Плашка «Предложена правка» — `apps/web/src/features/collab/ProposalBanner.tsx`: превью
  подменяет модель в сторе и блокирует запись (`writeMode: 'readonly'`), утверждение
  перечитывает проект из БД.
- Режимы записи стора: `direct` (сохраняется сразу), `proposal` (правки не пишутся в проект,
  уходят на утверждение), `readonly` (мутации блокируются, UI объясняет причину).
- Журнал: триггеры пишут `project_events` на приглашения, смену ролей, предложения, решения,
  комментарии и ревизии снапшотов. Раздел `/app/p/:id/journal` — фильтры, печать и CSV.
- Realtime: `core.projects`, `project_collaborators`, `project_proposals`, `project_comments`,
  `project_events` в публикации `supabase_realtime`; клиент — `features/collab/useProjectRealtime.ts`
  (дебаунс 250 мс, `supabase.removeChannel` при размонтировании). Открытый проект подхватывает
  изменения коллег, если у него нет несохранённых правок и превью (`useRemoteProjectSync`).
- Фото работ: бакет `project-photos` (закрытый, путь `<project_id>/<uuid>-<имя>`), политики
  Storage проверяют доступ через `core.can_view_project` / `core.can_comment_project`.

### SDVV — Simple Dynamic Vector View

Фронтальный вид щита для вывода на монитор/ТВ (`/app/p/:id/sddv` и отдельное окно
`/sddv/:projectId` без хрома приложения). Лист повторяет принцип макета `features/SDVV.html`:

- белый лист с DIN-рейками; аппарат — высокий модульный корпус, «перешагивающий» рейку,
  с винтами-клеммами сверху и снизу, красной полосой, обозначением (`QF1`) и номиналом;
- рукоятка и внутренние элементы зависят от аппарата: табло напряжения у реле, счётчик,
  варисторы УЗИП, кнопка «Тест» у УЗО/АВДТ, индикатор фазы, контактор;
- под каждым корпусом — повёрнутая табличка-сноска с названием линии, появляется каскадом
  (CSS-анимация с задержкой);
- проводники как на чертеже: фазные и шинные — красные, нейтральные — бирюзовые (сходятся
  к шине **N**), защитные — зелёные (шина **PE**); при наведении/фокусе подсвечиваются связи
  аппарата (`is-active` / `is-dim`), аварийные помечены крестом;
- карточка устройства справа: обозначение, название, номинал, положение, установка (DIN, модули),
  число связей; клик по аппарату закрепляет выбор (Tab/Enter — доступность);
- **масштаб**: по умолчанию лист «вписан» (в студии — не крупнее 100%, в отдельном окне — по обеим
  осям, чтобы нижние ряды не обрезались), кнопки `−` / `+` / «Вписать» / «100%» и скролл внутри
  `SddvViewport`; печать всегда в натуральном масштабе;
- **рукоятки анимированы**: положение `вкл/выкл` переезжает с пружинным easing, клик по рукоятке
  переключает её для примерки (в проект не пишется), аварийное отключение — крест с появлением;
- отдельное окно подписано на Realtime строки проекта и перерисовывает лист при каждом
  сохранении снапшота (и после утверждения правки), печать — через `window.print()`.

Перед открытием окна SDVV снапшот сохраняется принудительно (`flushProjectSnapshot` в
`features/project/sync.ts`, с повтором при конфликте ревизии) — иначе окно читало бы из БД
устаревшую конфигурацию и показывало «не все аппараты». При чтении снапшота аппараты
разбираются по одному (`readDevices` в `features/project/persist.ts`): одна битая запись
не обнуляет весь щит.

Геометрия — `features/sddv/sddvPanel.ts` (`sddvSheet`: размеры листа, позиции аппаратов,
таблички; одна точка правды для листа и масштаба), лист — `features/sddv/SddvCanvas.tsx`,
масштабирование — `features/sddv/SddvViewport.tsx`, стили — `features/sddv/sddv.css`.



1. pgTAP-тесты изоляции тенантов в CI и генерация типов (`pnpm db:types`).
2. PDF через Edge Function `render-pdf` + очередь `core.exports`.
3. Биллинг Stripe: webhook → `billing.subscriptions`, квоты из `billing.plan_limits`.
4. Публичные ссылки `core.share_links` и наблюдаемость.

