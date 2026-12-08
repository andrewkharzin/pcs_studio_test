# Промпт: Обновление админ-панели сайта (React + TS + Vite)

## Контекст и цель
Обнови административную часть сайта на **React 18 + TypeScript + Vite**, используя **shadcn/ui** и современный **SaaS-дизайн** уровня Linear, Vercel, Stripe Dashboard. Интерфейс должен быть минималистичным, быстрым, масштабируемым и готовым к работе с крупными сервисами.

---

## Технологический стек

### Ядро
- **React 18** (с `StrictMode`)
- **TypeScript** (strict mode, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`)
- **Vite 5+** (`@vitejs/plugin-react-swc`)
- **React Router v6** (data router, `createBrowserRouter`, lazy-роуты)

### UI / стили
- **Tailwind CSS 3.4+** (с `tailwindcss-animate`)
- **shadcn/ui** — компоненты: Button, Card, Table, Dialog, Sheet, Tabs, DropdownMenu, Command, Popover, Toast (sonner), Form, Input, Select, Badge, Avatar, Separator, Skeleton, Tooltip, AlertDialog, Sidebar (новый shadcn sidebar), Breadcrumb, Chart (recharts wrapper), ScrollArea, Collapsible
- **Lucide React** — иконки
- **next-themes** → заменяем на **`@teispace/next-themes`** или собственный **ThemeProvider** (class на `<html>`, `localStorage`)

### Формы и данные
- **react-hook-form** + **zod** + `@hookform/resolvers`
- **@tanstack/react-table v8** — таблицы
- **@tanstack/react-query v5** — кеш, мутации, инвалидация
- **recharts** — графики
- **date-fns** + react-day-picker (через shadcn Calendar)
- **sonner** — тосты
- **nuqs** — синхронизация фильтров/пагинации с URL (работает с React Router через адаптер)
- **cmdk** — command palette (уже в shadcn Command)

---

## Структура проекта (рекомендуемая)

```
src/
├── app/
│   ├── router.tsx              # createBrowserRouter
│   ├── providers.tsx           # QueryClientProvider, ThemeProvider, Toaster
│   └── layouts/
│       ├── root-layout.tsx     # AppShell (Sidebar + Topbar + Outlet)
│       └── auth-layout.tsx
├── pages/
│   ├── dashboard/
│   ├── users/
│   ├── analytics/
│   └── settings/
├── components/
│   ├── ui/                     # shadcn (не трогаем)
│   ├── app-shell/
│   │   ├── sidebar.tsx
│   │   ├── topbar.tsx
│   │   ├── breadcrumbs.tsx
│   │   ├── command-palette.tsx
│   │   └── theme-toggle.tsx
│   ├── data-table/             # переиспользуемая таблица
│   │   ├── data-table.tsx
│   │   ├── data-table-toolbar.tsx
│   │   ├── data-table-pagination.tsx
│   │   └── data-table-column-header.tsx
│   ├── dashboard/              # metric-card, activity-chart, recent-events
│   ├── users/                  # user-form-dialog, users-table-columns
│   └── common/                 # page-header, empty-state, error-state
├── features/                   # (опционально) доменная логика
│   ├── users/
│   │   ├── api.ts              # fetch-обёртки / моки
│   │   ├── queries.ts          # useUsersQuery, useUpdateUserMutation
│   │   ├── schemas.ts          # zod
│   │   └── types.ts
├── lib/
│   ├── utils.ts                # cn()
│   ├── http.ts                 # fetch-клиент с interceptors
│   └── mocks/                  # MSW-хендлеры или статические данные
├── hooks/
│   ├── use-theme.ts
│   ├── use-media-query.ts
│   └── use-keyboard-shortcuts.ts
├── styles/
│   └── globals.css             # tailwind + css-переменные shadcn
└── main.tsx
```

---

## Архитектура и функционал

### 1. App Shell

**Sidebar** (shadcn `Sidebar` из нового реестра):
- Collapsible (`icon` / `expanded`), состояние в `localStorage`
- Workspace switcher в шапке
- Группированная навигация: Dashboard, Users, Content, Analytics, Billing, Settings
- Секции «Недавние» и «Избранное»
- Профиль внизу → DropdownMenu (Account, Theme, Sign out)
- Mobile (<md): превращается в Sheet, триггер — кнопка в Topbar

**Topbar**:
- SidebarTrigger (mobile)
- Breadcrumbs (из роутера)
- Глобальный поиск → `CommandDialog` по `⌘K`
- Notifications → Popover со списком
- ThemeToggle
- Quick-create (DropdownMenu)

### 2. Страницы

**Dashboard**
- 4 KPI-карточки (`MetricCard`: label, value, delta ±%, sparkline)
- Activity chart (AreaChart через shadcn `ChartContainer`)
- Таблица последних событий
- Список быстрых действий

**Users**
- `DataTable` на TanStack Table v8
- Колонки: checkbox, avatar+name, email, role (Badge), status (Badge с dot), createdAt, actions (DropdownMenu)
- Toolbar: search (debounced), filters (Sheet/Drawer: role, status, date range), view options
- Pagination, sorting, row selection, массовые действия
- Create/Edit dialog: `Form` + zod + RHF
- Delete через `AlertDialog`
- URL state через `nuqs`: `?page=&sort=&status=&q=`
- Skeleton при загрузке, `EmptyState` с CTA
- Оптимистичные мутации через `useMutation` + rollback при ошибке

**Analytics**
- Tabs (Overview / Revenue / Retention / Traffic)
- Комбинированные графики (Bar + Line через recharts)
- Date range picker (`Popover` + `Calendar`)
- Export в CSV (Blob + a-tag)

**Settings**
- Вертикальные Tabs: Profile, Team, Billing, Integrations, API Keys, Notifications
- Формы с inline-валидацией
- Разделы-карточки с `Separator`

---

## Дизайн-принципы (SaaS)

### Визуал
- **Плотность**: compact, но с воздухом (`space-y-6` между секциями)
- **Типографика**: Inter / Geist Sans; базовый `text-sm`, метаданные `text-xs`
- **Радиусы**: `rounded-lg` карточки, `rounded-md` контролы
- **Границы**: тонкие `border-border`, без агрессивных теней; тени только для floating (popover, dropdown, dialog)
- **Фоны**: `bg-background`, вторичные зоны `bg-muted/40`, карточки `bg-card`
- **Цвета**: нейтральная база (zinc/slate) + `--primary` акцент + семантические (`success/warning/destructive`) через CSS-переменные
- **Иконки**: `stroke-width 1.5–2`, 16–20px
- **Тёмная тема** — приоритет, светлая — равноценна

### UX
- Optimistic UI + `sonner` для фидбека
- Keyboard-first: `⌘K` палитра, `g d` → Dashboard, `g u` → Users, `?` → hotkeys
- Loading: `Skeleton` для контента, spinner в кнопках (`disabled` + `Loader2`)
- Empty states с иконкой и CTA
- Error states с Retry (через `errorElement` роутера и ErrorBoundary)
- Accessibility: ARIA, `focus-visible:ring`, семантические теги, keyboard-навигация
- Responsive: mobile-first

### Компонентные паттерны
- **PageHeader**: title + description + actions
- **SectionCard**: header / content / footer
- **DataTable**: toolbar → table → pagination
- **FormField**: label + control + description + error
- **StatusBadge**: варианты + dot-индикатор
- **MetricCard**: label, value, delta, sparkline

---

## Технические требования

### Vite и сборка
- `vite.config.ts`: alias `@` → `./src`, `envPrefix`, `manualChunks` для vendor (react, tanstack, recharts, ui)
- `.env` через `import.meta.env.VITE_*` (типизация в `vite-env.d.ts`)
- `tsconfig.json`: strict + `paths`
- `eslint` + `prettier` + `prettier-plugin-tailwindcss` + `@typescript-eslint`

### Роутинг (React Router v6)
- `createBrowserRouter` с lazy-loading страниц (`React.lazy` + Suspense с Skeleton)
- `errorElement` на каждом уровне
- Loaders для префетча (опционально — или всё через React Query)
- Nested routes под `RootLayout`

### Данные (React Query v5)
- `QueryClient` с разумными defaults (`staleTime: 60_000`, `retry: 1`)
- Отдельные хуки на фичу: `useUsersQuery`, `useCreateUserMutation`
- Инвалидация по `queryKey` фабрике: `userKeys.list(filters)`
- MSW для моков в dev (`src/lib/mocks/browser.ts`), чтобы фронт работал без бэкенда

### shadcn/ui
- Установка через `npx shadcn@latest init` (Vite preset)
- **Не переопределяй** стили классом без нужды — используй `asChild`, `Slot`, `variant`
- Темизация — только через CSS-переменные в `globals.css`

### Производительность
- Lazy-роуты + `Suspense` с Skeleton
- `React.memo` там, где реально нужно (не превентивно)
- Виртуализация таблиц при >100 строк (TanStack Virtual) — опционально
- `manualChunks` в Vite для разделения vendor

---

## Что НЕ делать
- ❌ MUI / Ant / Chakra / Mantine — только shadcn/ui + Tailwind
- ❌ Декоративные тени, градиенты, glow, blur
- ❌ `rounded-2xl/3xl`, крупные радиусы
- ❌ Deep nesting экранов — максимум 2 уровня действий
- ❌ `any`, `as`, `@ts-ignore` без обоснования
- ❌ `useEffect` для данных — только React Query
- ❌ Забывать `aria-label`, `focus-visible`, keyboard-навигацию

---

## Критерии готовности
1. Все страницы (`/`, `/users`, `/analytics`, `/settings`) рендерятся, lazy-загружаются, работают с MSW
2. Sidebar collapsible, mobile → Sheet, состояние персистится
3. `⌘K` открывает палитру с навигацией и действиями
4. Users: таблица с сортировкой / фильтрами / пагинацией / URL-state / CRUD-диалогами / оптимистичными мутациями
5. Dashboard: KPI + графики на recharts через shadcn ChartContainer
6. Переключение тем работает и персистится
7. `tsc --noEmit` и `eslint` проходят без ошибок
8. `vite build` собирается, чанки разделены, Lighthouse Performance ≥ 90 на Dashboard
9. Все интерактивные элементы доступны с клавиатуры
10. Единый визуальный язык на всех экранах — «как Linear»

---

## Порядок выполнения
1. Инициализация Vite + TS + Tailwind + shadcn
2. `globals.css` с CSS-переменными и темами
3. `ThemeProvider`, `QueryClientProvider`, `RouterProvider`, `Toaster`
4. AppShell: Sidebar + Topbar + Breadcrumbs + CommandPalette
5. Общие компоненты: PageHeader, SectionCard, EmptyState, DataTable
6. Dashboard → Users → Analytics → Settings
7. MSW-моки + фикстуры
8. Полировка: keyboard shortcuts, a11y, loading/empty/error states
9. Проверка критериев готовности и оптимизация сборки