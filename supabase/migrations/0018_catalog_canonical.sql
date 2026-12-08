-- 0018: канонический каталог и пользовательские компоненты (feat02).
--
-- Разделение данных:
--   reference (без org_id): catalog.categories, canonical_components,
--     manufacturer_mappings, import_batches — читают все, пишет только платформенный админ;
--   tenant (org_id): catalog.user_components — видит и меняет только своя организация.
--
-- Схема-на-тенанта (tenant_<id>) здесь сознательно НЕ используется: PostgREST Supabase
-- экспонирует фиксированный список схем, а миграции/бэкапы пришлось бы гонять по каждой —
-- для инженерного SaaS с тысячами мелких клиентов таблица с org_id дешевле и безопаснее
-- (RLS уже проверяется через core.is_member / core.has_role).

-- 1. Справочник категорий: гибкая таксономия без миграций на новую категорию --------
create table if not exists catalog.categories (
  code      text primary key check (code ~ '^[a-z0-9_]{3,32}$'),
  title     text not null check (length(title) between 1 and 80),
  kind      text not null, -- совместимость с catalog.skus.kind и DeviceKind ядра
  sort      int  not null default 100,
  is_active boolean not null default true
);

comment on table catalog.categories is
  'Категории компонентов: code — для связей, kind — совместимость с панелью (mcb, rcd, …)';

insert into catalog.categories (code, title, kind, sort) values
  ('breaker',  'Автоматический выключатель', 'mcb',       10),
  ('rcbo',     'АВДТ (дифавтомат)',          'rcbo',      20),
  ('rcd',      'УЗО',                        'rcd',       30),
  ('contactor','Контактор',                  'contactor', 40),
  ('relay',    'Реле напряжения',            'relay',     50),
  ('spd',      'УЗИП',                       'spd',       60),
  ('meter',    'Счётчик',                    'meter',     70),
  ('terminal', 'Клемма / шина',              'terminal',  80),
  ('other',    'Прочее',                     'other',     90)
on conflict (code) do nothing;

-- 2. Каноническая модель: строгие числовые колонки + сырые данные для аудита --------
create table if not exists catalog.canonical_components (
  id                   uuid primary key default gen_random_uuid(),
  sku                  text not null unique check (length(sku) between 1 and 64),
  manufacturer         text,
  brand_code           text references catalog.brands (code) on update cascade on delete set null,
  category             text not null references catalog.categories (code) on update cascade,
  name                 text not null check (length(name) between 1 and 160),
  rated_current_a      numeric(8,2) check (rated_current_a > 0),
  rated_voltage_v      numeric(8,2) check (rated_voltage_v > 0),
  breaking_capacity_ka numeric(6,2) check (breaking_capacity_ka > 0),
  width_modules        int check (width_modules between 1 and 12),
  poles                smallint check (poles between 1 and 4),
  diff_ma              numeric(7,2) check (diff_ma >= 0),
  curve                char(1) check (curve in ('B', 'C', 'D')),
  price                numeric(12,2) not null default 0 check (price >= 0),
  currency             char(3) not null default 'RUB',
  is_active            boolean not null default false,
  source_batch         uuid,
  raw_data             jsonb not null default '{}'::jsonb,
  attrs                jsonb not null default '{}'::jsonb,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index if not exists canonical_category_current_idx
  on catalog.canonical_components (category, rated_current_a)
  where is_active;

create index if not exists canonical_search_idx
  on catalog.canonical_components using gin (to_tsvector('russian', name || ' ' || sku));

comment on table catalog.canonical_components is
  'Эталонный каталог: нормализованные числа (А, В, кА, модули) для расчётов и сырые данные в raw_data';
comment on column catalog.canonical_components.is_active is
  'Публикация: пока false — компонент виден только админу (очередь публикации)';
comment on column catalog.canonical_components.raw_data is
  'Строка источника как есть — аудит импорта и повторный разбор без потери данных';

-- 3. Слой маппинга: правила «колонка источника → поле канона» + единицы ------------
create table if not exists catalog.manufacturer_mappings (
  id          uuid primary key default gen_random_uuid(),
  brand_code  text not null references catalog.brands (code) on update cascade on delete cascade,
  name        text not null check (length(name) between 1 and 80),
  fields      jsonb not null default '{}'::jsonb, -- канон → колонка источника
  units       jsonb not null default '{}'::jsonb, -- канон → единица источника (kA, mA, мм…)
  options     jsonb not null default '{}'::jsonb, -- defaults, category_map, price_mult
  is_active   boolean not null default true,
  version     int not null default 1,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (brand_code, name)
);

comment on table catalog.manufacturer_mappings is
  'Правила ETL для производителя: fields (канон → колонка файла), units (единицы источника), options (defaults/category_map)';
comment on column catalog.manufacturer_mappings.options is
  'Например {"default_category":"breaker","category_map":{"Автомат":"breaker","УЗО":"rcd"}}';

-- 4. Журнал импортов ---------------------------------------------------------------
create table if not exists catalog.import_batches (
  id            uuid primary key default gen_random_uuid(),
  brand_code    text references catalog.brands (code) on update cascade on delete set null,
  mapping_id    uuid references catalog.manufacturer_mappings (id) on delete set null,
  file_name     text,
  status        text not null default 'queued'
                check (status in ('queued', 'running', 'imported', 'published', 'failed')),
  rows_total    int not null default 0 check (rows_total >= 0),
  rows_imported int not null default 0 check (rows_imported >= 0),
  rows_skipped  int not null default 0 check (rows_skipped >= 0),
  rows_invalid  int not null default 0 check (rows_invalid >= 0),
  report        jsonb not null default '[]'::jsonb,
  requested_by  uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);

create index if not exists import_batches_created_idx
  on catalog.import_batches (created_at desc);

comment on table catalog.import_batches is
  'История импортов прайсов: счётчики строк, отчёт по браку, статус публикации';

alter table catalog.canonical_components
  drop constraint if exists canonical_components_source_batch_fk;
alter table catalog.canonical_components
  add constraint canonical_components_source_batch_fk
  foreign key (source_batch) references catalog.import_batches (id) on delete set null;

-- 5. Пользовательские компоненты (тенант) -----------------------------------------
create type catalog.component_status as enum ('draft', 'pending', 'approved', 'rejected', 'archived');

create table if not exists catalog.user_components (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references core.organizations (id) on delete cascade,
  base_component_id    uuid references catalog.canonical_components (id) on delete set null,
  sku                  text not null check (length(sku) between 1 and 64),
  name                 text not null check (length(name) between 1 and 160),
  category             text not null references catalog.categories (code) on update cascade,
  manufacturer         text,
  rated_current_a      numeric(8,2) check (rated_current_a > 0),
  rated_voltage_v      numeric(8,2) check (rated_voltage_v > 0),
  breaking_capacity_ka numeric(6,2) check (breaking_capacity_ka > 0),
  width_modules        int check (width_modules between 1 and 12),
  poles                smallint check (poles between 1 and 4),
  diff_ma              numeric(7,2) check (diff_ma >= 0),
  price                numeric(12,2) not null default 0 check (price >= 0),
  currency             char(3) not null default 'RUB',
  custom_data          jsonb not null default '{}'::jsonb,
  status               catalog.component_status not null default 'draft',
  problems             jsonb not null default '[]'::jsonb,
  share_requested      boolean not null default false,
  moderated_by         uuid references auth.users (id) on delete set null,
  moderated_at         timestamptz,
  moderation_note      text,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (org_id, sku)
);

create index if not exists user_components_org_idx
  on catalog.user_components (org_id, status, category);

create index if not exists user_components_base_idx
  on catalog.user_components (base_component_id)
  where base_component_id is not null;

comment on table catalog.user_components is
  'Компоненты организации: свои позиции и оверрайды эталонных (base_component_id), проходят валидацию и модерацию';
comment on column catalog.user_components.problems is
  'Результат валидации: пустой массив — компонент можно использовать в расчётах';
comment on column catalog.user_components.share_requested is
  'Согласие организации на передачу компонента в общую библиотеку после модерации';

-- 6. Нормализация единиц и валидация -----------------------------------------------
create or replace function catalog.safe_number(p_value text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
begin
  return replace(trim(p_value), ',', '.')::numeric;
exception when others then
  return null;
end;
$$;

comment on function catalog.safe_number(text) is
  'Текст источника → число (запятая как разделитель, мусор → null)';

create or replace function catalog.convert_unit(p_value numeric, p_field text, p_unit text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v numeric := p_value;
  u text := lower(trim(coalesce(p_unit, '')));
begin
  if v is null then
    return null;
  end if;

  -- Ток приводим к амперам
  if p_field = 'rated_current_a' then
    if u in ('ka', 'ка', 'килоампер') then v := v * 1000;
    elsif u in ('ma', 'ма', 'миллиампер') then v := v / 1000;
    end if;

  -- Напряжение — к вольтам
  elsif p_field = 'rated_voltage_v' then
    if u in ('kv', 'кв') then v := v * 1000;
    end if;

  -- Отключающая способность — к кА
  elsif p_field = 'breaking_capacity_ka' then
    if u in ('a', 'а', 'ампер') then v := v / 1000;
    end if;

  -- Уставка УЗО — к мА
  elsif p_field = 'diff_ma' then
    if u in ('a', 'а') then v := v * 1000;
    end if;

  -- Ширина — к модулям DIN (1 модуль = 18 мм)
  elsif p_field = 'width_modules' then
    if u in ('mm', 'мм') then v := v / 18;
    elsif u in ('inch', 'in', 'дюйм', '"') then v := v * 25.4 / 18;
    end if;
  end if;

  return round(v, 3);
end;
$$;

comment on function catalog.convert_unit(numeric, text, text) is
  'Приводит значение источника к канонической единице поля (А, В, кА, мА, модули DIN)';

create or replace function catalog.component_problems(
  p_category text,
  p_current  numeric,
  p_voltage  numeric,
  p_ka       numeric,
  p_width    int,
  p_poles    int,
  p_diff     numeric
)
returns jsonb
language plpgsql
stable
set search_path = catalog, public
as $$
declare
  v_problems jsonb := '[]'::jsonb;
begin
  if p_category is null or not exists (
    select 1 from catalog.categories c where c.code = p_category and c.is_active
  ) then
    v_problems := v_problems || to_jsonb('Неизвестная категория'::text);
    return v_problems;
  end if;

  if p_current is null or p_current <= 0 then
    v_problems := v_problems || to_jsonb('Не указан номинальный ток, А'::text);
  elsif p_current > 2500 then
    v_problems := v_problems || to_jsonb('Ток вне диапазона 0…2500 А'::text);
  end if;

  if p_width is null or p_width < 1 or p_width > 12 then
    v_problems := v_problems || to_jsonb('Ширина в модулях DIN должна быть 1…12'::text);
  end if;

  if p_poles is not null and (p_poles < 1 or p_poles > 4) then
    v_problems := v_problems || to_jsonb('Число полюсов 1…4'::text);
  end if;

  if p_category in ('breaker', 'rcbo', 'rcd') and (p_ka is null or p_ka <= 0) then
    v_problems := v_problems || to_jsonb('Укажите отключающую способность, кА'::text);
  end if;

  if p_category in ('rcd', 'rcbo') and (p_diff is null or p_diff <= 0) then
    v_problems := v_problems || to_jsonb('Для УЗО/АВДТ нужна уставка по току утечки, мА'::text);
  end if;

  if p_voltage is not null and (p_voltage < 24 or p_voltage > 1000) then
    v_problems := v_problems || to_jsonb('Напряжение вне диапазона 24…1000 В'::text);
  end if;

  return v_problems;
end;
$$;

comment on function catalog.component_problems(text, numeric, numeric, numeric, int, int, numeric) is
  'Проверки «физической возможности» компонента: категория, ток, модули, полюса, кА, уставка';

-- 7. ETL: импорт строк по маппингу ------------------------------------------------
create or replace function catalog.import_canonical_rows(p_batch uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  v_batch    catalog.import_batches;
  v_map      catalog.manufacturer_mappings;
  v_row      jsonb;
  v_fields   jsonb;
  v_units    jsonb;
  v_options  jsonb;
  v_sku      text;
  v_name     text;
  v_category text;
  v_raw_cat  text;
  v_current  numeric;
  v_voltage  numeric;
  v_ka       numeric;
  v_width    int;
  v_poles    int;
  v_diff     numeric;
  v_price    numeric;
  v_problems jsonb;
  v_imported int := 0;
  v_invalid  int := 0;
  v_report   jsonb := '[]'::jsonb;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  select * into v_batch from catalog.import_batches where id = p_batch for update;
  if not found then
    raise exception 'import batch % not found', p_batch using errcode = 'P0002';
  end if;

  select * into v_map from catalog.manufacturer_mappings where id = v_batch.mapping_id;
  if not found then
    raise exception 'mapping not found for batch %', p_batch using errcode = '22023';
  end if;

  v_fields := coalesce(v_map.fields, '{}'::jsonb);
  v_units := coalesce(v_map.units, '{}'::jsonb);
  v_options := coalesce(v_map.options, '{}'::jsonb);

  update catalog.import_batches set status = 'running' where id = p_batch;

  for v_row in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    -- Значения берём по маппингу «канон → колонка файла», иначе по имени канона
    v_sku := nullif(trim(v_row ->> coalesce(v_fields ->> 'sku', 'sku')), '');
    v_name := nullif(trim(v_row ->> coalesce(v_fields ->> 'name', 'name')), '');
    v_raw_cat := nullif(trim(v_row ->> coalesce(v_fields ->> 'category', 'category')), '');
    v_category := coalesce(
      v_options -> 'category_map' ->> v_raw_cat,
      v_raw_cat,
      v_options ->> 'default_category'
    );

    v_current := catalog.convert_unit(
      catalog.safe_number(v_row ->> coalesce(v_fields ->> 'rated_current_a', 'rated_current_a')),
      'rated_current_a', v_units ->> 'rated_current_a'
    );
    v_voltage := catalog.convert_unit(
      catalog.safe_number(v_row ->> coalesce(v_fields ->> 'rated_voltage_v', 'rated_voltage_v')),
      'rated_voltage_v', v_units ->> 'rated_voltage_v'
    );
    v_ka := catalog.convert_unit(
      catalog.safe_number(v_row ->> coalesce(v_fields ->> 'breaking_capacity_ka', 'breaking_capacity_ka')),
      'breaking_capacity_ka', v_units ->> 'breaking_capacity_ka'
    );
    v_diff := catalog.convert_unit(
      catalog.safe_number(v_row ->> coalesce(v_fields ->> 'diff_ma', 'diff_ma')),
      'diff_ma', v_units ->> 'diff_ma'
    );
    v_width := catalog.convert_unit(
      catalog.safe_number(v_row ->> coalesce(v_fields ->> 'width_modules', 'width_modules')),
      'width_modules', v_units ->> 'width_modules'
    )::int;
    v_poles := catalog.safe_number(v_row ->> coalesce(v_fields ->> 'poles', 'poles'))::int;
    v_price := catalog.safe_number(v_row ->> coalesce(v_fields ->> 'price', 'price'));

    if v_sku is null or v_name is null or v_category is null then
      v_invalid := v_invalid + 1;
      v_report := v_report || jsonb_build_object(
        'sku', v_sku, 'raw', v_row,
        'problems', jsonb_build_array('Нет артикула, наименования или категории')
      );
      continue;
    end if;

    v_problems := catalog.component_problems(v_category, v_current, v_voltage, v_ka, v_width, v_poles, v_diff);
    if jsonb_array_length(v_problems) > 0 then
      v_invalid := v_invalid + 1;
      v_report := v_report || jsonb_build_object('sku', v_sku, 'raw', v_row, 'problems', v_problems);
      continue;
    end if;

    insert into catalog.canonical_components (
      sku, manufacturer, brand_code, category, name, rated_current_a, rated_voltage_v,
      breaking_capacity_ka, width_modules, poles, diff_ma, price, currency,
      is_active, source_batch, raw_data, created_by
    )
    values (
      v_sku,
      coalesce(nullif(trim(v_row ->> coalesce(v_fields ->> 'manufacturer', 'manufacturer')), ''), v_map.brand_code),
      v_map.brand_code, v_category, v_name, v_current, v_voltage,
      v_ka, v_width, v_poles, v_diff,
      coalesce(v_price, 0),
      coalesce(nullif(trim(v_row ->> coalesce(v_fields ->> 'currency', 'currency')), ''), 'RUB'),
      false, p_batch, v_row, auth.uid()
    )
    on conflict (sku) do update set
      manufacturer         = excluded.manufacturer,
      brand_code           = excluded.brand_code,
      category             = excluded.category,
      name                 = excluded.name,
      rated_current_a      = excluded.rated_current_a,
      rated_voltage_v      = excluded.rated_voltage_v,
      breaking_capacity_ka = excluded.breaking_capacity_ka,
      width_modules        = excluded.width_modules,
      poles                = excluded.poles,
      diff_ma              = excluded.diff_ma,
      price                = excluded.price,
      currency             = excluded.currency,
      source_batch         = excluded.source_batch,
      raw_data             = excluded.raw_data,
      updated_at           = now();

    v_imported := v_imported + 1;
  end loop;

  update catalog.import_batches
     set status        = case when v_imported = 0 and v_invalid > 0 then 'failed' else 'imported' end,
         rows_total    = jsonb_array_length(coalesce(p_rows, '[]'::jsonb)),
         rows_imported = v_imported,
         rows_invalid  = v_invalid,
         report        = v_report,
         finished_at   = now()
   where id = p_batch;

  return jsonb_build_object('imported', v_imported, 'invalid', v_invalid, 'report', v_report);
end;
$$;

comment on function catalog.import_canonical_rows(uuid, jsonb) is
  'ETL-движок: строки файла + маппинг производителя → нормализованный эталон (сырьё в raw_data)';

-- 8. Публикация в каталог и разбор брака -------------------------------------------
create or replace function catalog.publish_components(p_batch uuid default null, p_ids uuid[] default null)
returns int
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  v_count int := 0;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  update catalog.canonical_components cc
     set is_active = true, updated_at = now()
   where cc.is_active = false
     and (
       (p_ids is not null and cc.id = any (p_ids))
       or (p_ids is null and p_batch is not null and cc.source_batch = p_batch)
     );

  get diagnostics v_count = row_count;

  if p_batch is not null and v_count > 0 then
    update catalog.import_batches set status = 'published' where id = p_batch;
  end if;

  return v_count;
end;
$$;

comment on function catalog.publish_components(uuid, uuid[]) is
  'Публикует импортированные компоненты в общий каталог (по батчу или списку id)';

create or replace function catalog.set_component_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = catalog, core, public
as $$
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  update catalog.canonical_components
     set is_active = coalesce(p_active, true), updated_at = now()
   where id = p_id;

  if not found then
    raise exception 'component % not found', p_id using errcode = 'P0002';
  end if;
end;
$$;

comment on function catalog.set_component_active(uuid, boolean) is
  'Снять/вернуть компонент из общего каталога (жалобы, ошибочные данные)';

create or replace function catalog.canonical_issues(p_limit int default 200)
returns table (id uuid, sku text, name text, category text, problems jsonb)
language plpgsql
stable
security definer
set search_path = catalog, core, public
as $$
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  return query
  select cc.id, cc.sku, cc.name, cc.category,
         catalog.component_problems(cc.category, cc.rated_current_a, cc.rated_voltage_v,
                                    cc.breaking_capacity_ka, cc.width_modules, cc.poles, cc.diff_ma) as problems
  from catalog.canonical_components cc
  where jsonb_array_length(
          catalog.component_problems(cc.category, cc.rated_current_a, cc.rated_voltage_v,
                                     cc.breaking_capacity_ka, cc.width_modules, cc.poles, cc.diff_ma)
        ) > 0
  order by cc.updated_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500);
end;
$$;

comment on function catalog.canonical_issues(int) is
  'Очередь брака контура А: эталонные компоненты, не прошедшие валидацию';

-- 9. Слияние «эталон + оверрайды тенанта» для расчётов ------------------------------
create or replace function catalog.effective_components(
  p_org      uuid,
  p_category text default null,
  p_search   text default null,
  p_limit    int  default 200,
  p_offset   int  default 0
)
returns table (
  id                   uuid,
  source               text,
  base_id              uuid,
  sku                  text,
  name                 text,
  manufacturer         text,
  category             text,
  rated_current_a      numeric,
  rated_voltage_v      numeric,
  breaking_capacity_ka numeric,
  width_modules        int,
  poles                smallint,
  diff_ma              numeric,
  price                numeric,
  currency             text,
  status               text,
  is_verified          boolean,
  problems             jsonb,
  updated_at           timestamptz
)
language plpgsql
stable
security definer
set search_path = catalog, core, public
as $$
begin
  if not core.is_member(p_org) then
    raise exception 'no access to organization %', p_org using errcode = '42501';
  end if;

  return query
  with overrides as (
    select uc.*
    from catalog.user_components uc
    where uc.org_id = p_org
      and uc.base_component_id is not null
      and uc.status <> 'archived'
  ),
  merged as (
    -- эталонные без оверрайдов
    select cc.id as id, 'canonical'::text as source, null::uuid as base_id,
           cc.sku, cc.name, cc.manufacturer, cc.category,
           cc.rated_current_a, cc.rated_voltage_v, cc.breaking_capacity_ka,
           cc.width_modules, cc.poles, cc.diff_ma, cc.price, cc.currency::text as currency,
           'approved'::text as status, true as is_verified, '[]'::jsonb as problems, cc.updated_at
    from catalog.canonical_components cc
    where cc.is_active
      and not exists (select 1 from overrides o where o.base_component_id = cc.id)

    union all

    -- эталон + правки организации: физика эталона, значения пользователя приоритетнее
    select o.id, 'user'::text, cc.id,
           coalesce(o.sku, cc.sku),
           coalesce(o.name, cc.name),
           coalesce(o.manufacturer, cc.manufacturer),
           cc.category,
           coalesce(o.rated_current_a, cc.rated_current_a),
           coalesce(o.rated_voltage_v, cc.rated_voltage_v),
           coalesce(o.breaking_capacity_ka, cc.breaking_capacity_ka),
           coalesce(o.width_modules, cc.width_modules),
           coalesce(o.poles, cc.poles),
           coalesce(o.diff_ma, cc.diff_ma),
           coalesce(o.price, cc.price),
           coalesce(o.currency::text, cc.currency::text),
           o.status::text,
           jsonb_array_length(o.problems) = 0,
           o.problems,
           greatest(o.updated_at, cc.updated_at)
    from overrides o
    join catalog.canonical_components cc on cc.id = o.base_component_id

    union all

    -- собственные компоненты организации без привязки к эталону
    select uc.id, 'user'::text, null::uuid,
           uc.sku, uc.name, uc.manufacturer, uc.category,
           uc.rated_current_a, uc.rated_voltage_v, uc.breaking_capacity_ka,
           uc.width_modules, uc.poles, uc.diff_ma, uc.price, uc.currency::text,
           uc.status::text,
           jsonb_array_length(uc.problems) = 0,
           uc.problems,
           uc.updated_at
    from catalog.user_components uc
    where uc.org_id = p_org
      and uc.base_component_id is null
      and uc.status <> 'archived'
  )
  select m.id, m.source, m.base_id, m.sku, m.name, m.manufacturer, m.category,
         m.rated_current_a, m.rated_voltage_v, m.breaking_capacity_ka,
         m.width_modules, m.poles, m.diff_ma, m.price, m.currency,
         m.status, m.is_verified, m.problems, m.updated_at
  from merged m
  where (p_category is null or m.category = p_category)
    and (
      coalesce(p_search, '') = ''
      or m.name ilike '%' || p_search || '%'
      or m.sku ilike '%' || p_search || '%'
    )
  order by m.category, m.rated_current_a nulls last, m.name
  limit least(greatest(coalesce(p_limit, 200), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

comment on function catalog.effective_components(uuid, text, text, int, int) is
  'Эффективный каталог организации: эталон + оверрайды пользователя (слияние для расчётов)';

-- 10. Пользовательские компоненты: подача, удаление, модерация ----------------------
create or replace function catalog.submit_user_component(
  p_org       uuid,
  p_component uuid    default null,
  p_sku       text    default null,
  p_name      text    default null,
  p_category  text    default null,
  p_manufacturer text default null,
  p_base      uuid    default null,
  p_current   numeric default null,
  p_voltage   numeric default null,
  p_ka        numeric default null,
  p_width     int     default null,
  p_poles     int     default null,
  p_diff      numeric default null,
  p_price     numeric default 0,
  p_currency  text    default 'RUB',
  p_custom    jsonb   default '{}'::jsonb,
  p_share     boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  v_base     catalog.canonical_components;
  v_id       uuid;
  v_category text;
  v_sku      text;
  v_name     text;
  v_current  numeric;
  v_voltage  numeric;
  v_ka       numeric;
  v_width    int;
  v_poles    int;
  v_diff     numeric;
  v_problems jsonb;
  v_status   catalog.component_status;
begin
  if not core.has_role(p_org, array['owner', 'admin', 'engineer']::core.org_role[]) then
    raise exception 'no rights to manage components of organization %', p_org using errcode = '42501';
  end if;

  if p_base is not null then
    select * into v_base
    from catalog.canonical_components cc
    where cc.id = p_base and cc.is_active;
    if not found then
      raise exception 'base component % not found or not published', p_base using errcode = 'P0002';
    end if;
  end if;

  v_category := coalesce(nullif(trim(p_category), ''), v_base.category);
  v_name := coalesce(nullif(trim(p_name), ''), v_base.name, 'Свой компонент');
  v_sku := coalesce(
    nullif(trim(p_sku), ''),
    v_base.sku,
    'USR-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)
  );
  v_current := coalesce(p_current, v_base.rated_current_a);
  v_voltage := coalesce(p_voltage, v_base.rated_voltage_v);
  v_ka := coalesce(p_ka, v_base.breaking_capacity_ka);
  v_width := coalesce(p_width, v_base.width_modules);
  v_poles := coalesce(p_poles, v_base.poles);
  v_diff := coalesce(p_diff, v_base.diff_ma);

  v_problems := catalog.component_problems(v_category, v_current, v_voltage, v_ka, v_width, v_poles, v_diff);
  v_status := case when jsonb_array_length(v_problems) = 0 then 'pending' else 'draft' end;

  if p_component is null then
    insert into catalog.user_components (
      org_id, base_component_id, sku, name, category, manufacturer,
      rated_current_a, rated_voltage_v, breaking_capacity_ka, width_modules, poles, diff_ma,
      price, currency, custom_data, status, problems, share_requested, created_by
    )
    values (
      p_org, p_base, left(v_sku, 64), left(v_name, 160), v_category,
      coalesce(p_manufacturer, v_base.manufacturer),
      v_current, v_voltage, v_ka, v_width, v_poles, v_diff,
      coalesce(p_price, 0), upper(left(coalesce(p_currency, 'RUB'), 3)),
      coalesce(p_custom, '{}'::jsonb), v_status, v_problems,
      coalesce(p_share, false), auth.uid()
    )
    returning id into v_id;
  else
    update catalog.user_components uc
       set base_component_id    = coalesce(p_base, uc.base_component_id),
           sku                  = left(v_sku, 64),
           name                 = left(v_name, 160),
           category             = v_category,
           manufacturer         = coalesce(p_manufacturer, uc.manufacturer, v_base.manufacturer),
           rated_current_a      = v_current,
           rated_voltage_v      = v_voltage,
           breaking_capacity_ka = v_ka,
           width_modules        = v_width,
           poles                = v_poles,
           diff_ma              = v_diff,
           price                = coalesce(p_price, uc.price),
           currency             = upper(left(coalesce(p_currency, uc.currency::text), 3)),
           custom_data          = coalesce(p_custom, uc.custom_data),
           status               = case when uc.status in ('approved', 'rejected') then 'pending' else v_status end,
           problems             = v_problems,
           share_requested      = coalesce(p_share, uc.share_requested),
           updated_at           = now()
     where uc.id = p_component and uc.org_id = p_org
     returning uc.id into v_id;

    if v_id is null then
      raise exception 'component % not found in organization %', p_component, p_org using errcode = 'P0002';
    end if;
  end if;

  return v_id;
end;
$$;

comment on function catalog.submit_user_component(uuid, uuid, text, text, text, text, uuid, numeric, numeric, numeric, int, int, numeric, numeric, text, jsonb, boolean) is
  'Создаёт/обновляет компонент организации: подставляет физику эталона, валидирует, отправляет на модерацию';

create or replace function catalog.delete_user_component(p_component uuid)
returns void
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  v_org uuid;
begin
  select uc.org_id into v_org from catalog.user_components uc where uc.id = p_component;
  if not found then
    raise exception 'component % not found', p_component using errcode = 'P0002';
  end if;

  if not core.has_role(v_org, array['owner', 'admin', 'engineer']::core.org_role[]) then
    raise exception 'no rights to delete components of organization %', v_org using errcode = '42501';
  end if;

  delete from catalog.user_components uc where uc.id = p_component;
end;
$$;

comment on function catalog.delete_user_component(uuid) is
  'Удаляет компонент организации (владелец/админ/инженер)';

create or replace function catalog.moderate_user_component(
  p_component      uuid,
  p_decision       text,
  p_note           text    default null,
  p_publish_global boolean default false
)
returns text
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  v_uc     catalog.user_components;
  v_status catalog.component_status;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  select * into v_uc from catalog.user_components uc where uc.id = p_component for update;
  if not found then
    raise exception 'component % not found', p_component using errcode = 'P0002';
  end if;

  v_status := case lower(coalesce(p_decision, ''))
    when 'approve' then 'approved'::catalog.component_status
    when 'reject'  then 'rejected'::catalog.component_status
    when 'archive' then 'archived'::catalog.component_status
    else null
  end;

  if v_status is null then
    raise exception 'unknown decision %', p_decision using errcode = '22023';
  end if;

  update catalog.user_components
     set status          = v_status,
         moderated_by    = auth.uid(),
         moderated_at    = now(),
         moderation_note = left(coalesce(p_note, ''), 2000),
         updated_at      = now()
   where id = p_component;

  -- Одобрение + согласие организации → публикуем в общую библиотеку
  if v_status = 'approved' and coalesce(p_publish_global, false) then
    insert into catalog.canonical_components (
      sku, manufacturer, category, name, rated_current_a, rated_voltage_v, breaking_capacity_ka,
      width_modules, poles, diff_ma, price, currency, is_active, raw_data, attrs, created_by
    )
    values (
      v_uc.sku, v_uc.manufacturer, v_uc.category, v_uc.name, v_uc.rated_current_a, v_uc.rated_voltage_v,
      v_uc.breaking_capacity_ka, v_uc.width_modules, v_uc.poles, v_uc.diff_ma, v_uc.price, v_uc.currency,
      true, v_uc.custom_data,
      jsonb_build_object('contributed_by', v_uc.org_id, 'user_component', v_uc.id),
      auth.uid()
    )
    on conflict (sku) do update set
      manufacturer         = excluded.manufacturer,
      category             = excluded.category,
      name                 = excluded.name,
      rated_current_a      = excluded.rated_current_a,
      rated_voltage_v      = excluded.rated_voltage_v,
      breaking_capacity_ka = excluded.breaking_capacity_ka,
      width_modules        = excluded.width_modules,
      poles                = excluded.poles,
      diff_ma              = excluded.diff_ma,
      price                = excluded.price,
      is_active            = true,
      updated_at           = now();
  end if;

  return v_status::text;
end;
$$;

comment on function catalog.moderate_user_component(uuid, text, text, boolean) is
  'Модерация компонента (контур Б): approve/reject/archive, при согласии — публикация в общую библиотеку';

-- 11. Маппинги и батчи импорта (контур А) ------------------------------------------
create or replace function catalog.save_mapping(
  p_brand   text,
  p_name    text,
  p_fields  jsonb,
  p_units   jsonb default '{}'::jsonb,
  p_options jsonb default '{}'::jsonb,
  p_id      uuid  default null
)
returns uuid
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  v_id uuid;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  if p_id is null then
    insert into catalog.manufacturer_mappings (brand_code, name, fields, units, options, created_by)
    values (p_brand, p_name, coalesce(p_fields, '{}'::jsonb), coalesce(p_units, '{}'::jsonb),
            coalesce(p_options, '{}'::jsonb), auth.uid())
    on conflict (brand_code, name) do update set
      fields     = excluded.fields,
      units      = excluded.units,
      options    = excluded.options,
      version    = catalog.manufacturer_mappings.version + 1,
      updated_at = now()
    returning id into v_id;
  else
    update catalog.manufacturer_mappings
       set brand_code = p_brand,
           name       = p_name,
           fields     = coalesce(p_fields, fields),
           units      = coalesce(p_units, units),
           options    = coalesce(p_options, options),
           version    = version + 1,
           updated_at = now()
     where id = p_id
     returning id into v_id;

    if v_id is null then
      raise exception 'mapping % not found', p_id using errcode = 'P0002';
    end if;
  end if;

  return v_id;
end;
$$;

create or replace function catalog.delete_mapping(p_id uuid)
returns void
language plpgsql
security definer
set search_path = catalog, core, public
as $$
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  delete from catalog.manufacturer_mappings where id = p_id;
end;
$$;

create or replace function catalog.create_import_batch(
  p_brand   text,
  p_mapping uuid,
  p_file    text default null
)
returns uuid
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  v_id uuid;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  insert into catalog.import_batches (brand_code, mapping_id, file_name, requested_by)
  values (p_brand, p_mapping, left(coalesce(p_file, 'manual.json'), 160), auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

comment on function catalog.create_import_batch(text, uuid, text) is
  'Создаёт черновик импорта: дальше import_canonical_rows(uuid, jsonb) заливает строки';

-- 12. RLS и гранты -----------------------------------------------------------------
alter table catalog.categories            enable row level security;
alter table catalog.canonical_components  enable row level security;
alter table catalog.manufacturer_mappings enable row level security;
alter table catalog.import_batches        enable row level security;
alter table catalog.user_components       enable row level security;

-- Категории: справочник читают все авторизованные, меняет платформенный админ
drop policy if exists categories_select on catalog.categories;
create policy categories_select on catalog.categories
  for select to authenticated using (true);

drop policy if exists categories_write_admin on catalog.categories;
create policy categories_write_admin on catalog.categories
  for all to authenticated
  using (core.is_platform_admin())
  with check (core.is_platform_admin());

-- Эталон: опубликованное видят все, черновики и запись — только админ
drop policy if exists canonical_select on catalog.canonical_components;
create policy canonical_select on catalog.canonical_components
  for select to authenticated
  using (is_active or core.is_platform_admin());

drop policy if exists canonical_write_admin on catalog.canonical_components;
create policy canonical_write_admin on catalog.canonical_components
  for all to authenticated
  using (core.is_platform_admin())
  with check (core.is_platform_admin());

-- Маппинги и батчи импорта — внутренний контур А
drop policy if exists mappings_admin on catalog.manufacturer_mappings;
create policy mappings_admin on catalog.manufacturer_mappings
  for all to authenticated
  using (core.is_platform_admin())
  with check (core.is_platform_admin());

drop policy if exists batches_admin on catalog.import_batches;
create policy batches_admin on catalog.import_batches
  for all to authenticated
  using (core.is_platform_admin())
  with check (core.is_platform_admin());

-- Компоненты организации: читают участники, удаляют owner/admin/engineer;
-- запись — только через SECURITY DEFINER RPC, чтобы нельзя было выставить status самому
drop policy if exists user_components_select on catalog.user_components;
create policy user_components_select on catalog.user_components
  for select to authenticated
  using (core.is_member(org_id) or core.is_platform_admin());

drop policy if exists user_components_delete on catalog.user_components;
create policy user_components_delete on catalog.user_components
  for delete to authenticated
  using (core.has_role(org_id, array['owner', 'admin', 'engineer']::core.org_role[]));

grant select, insert, update, delete on
  catalog.categories,
  catalog.canonical_components,
  catalog.manufacturer_mappings,
  catalog.import_batches,
  catalog.user_components
to authenticated;

grant all on all tables in schema catalog to service_role;

-- 13. Публичный API-слой ------------------------------------------------------------
create or replace view public.catalog_categories
  with (security_invoker = true) as select * from catalog.categories;

create or replace view public.canonical_components
  with (security_invoker = true) as select * from catalog.canonical_components;

create or replace view public.catalog_user_components
  with (security_invoker = true) as select * from catalog.user_components;

create or replace view public.catalog_mappings
  with (security_invoker = true) as select * from catalog.manufacturer_mappings;

create or replace view public.catalog_import_batches
  with (security_invoker = true) as select * from catalog.import_batches;

grant select on
  public.catalog_categories,
  public.canonical_components,
  public.catalog_user_components,
  public.catalog_mappings,
  public.catalog_import_batches
to authenticated;

comment on view public.canonical_components is
  'API-представление эталонного каталога: нормализованные числа + raw_data для аудита';
comment on view public.catalog_user_components is
  'API-представление компонентов организации (свои позиции и оверрайды эталона)';

-- 14. RPC-обёртки в public ---------------------------------------------------------
create or replace function public.catalog_effective_components(
  p_org      uuid,
  p_category text default null,
  p_search   text default null,
  p_limit    int  default 200,
  p_offset   int  default 0
)
returns table (
  id                   uuid,
  source               text,
  base_id              uuid,
  sku                  text,
  name                 text,
  manufacturer         text,
  category             text,
  rated_current_a      numeric,
  rated_voltage_v      numeric,
  breaking_capacity_ka numeric,
  width_modules        int,
  poles                smallint,
  diff_ma              numeric,
  price                numeric,
  currency             text,
  status               text,
  is_verified          boolean,
  problems             jsonb,
  updated_at           timestamptz
)
language sql
stable
security invoker
set search_path = public, catalog
as $$
  select * from catalog.effective_components(p_org, p_category, p_search, p_limit, p_offset);
$$;

create or replace function public.catalog_submit_user_component(
  p_org       uuid,
  p_component uuid    default null,
  p_sku       text    default null,
  p_name      text    default null,
  p_category  text    default null,
  p_manufacturer text default null,
  p_base      uuid    default null,
  p_current   numeric default null,
  p_voltage   numeric default null,
  p_ka        numeric default null,
  p_width     int     default null,
  p_poles     int     default null,
  p_diff      numeric default null,
  p_price     numeric default 0,
  p_currency  text    default 'RUB',
  p_custom    jsonb   default '{}'::jsonb,
  p_share     boolean default false
)
returns uuid
language sql
security invoker
set search_path = public, catalog
as $$
  select catalog.submit_user_component(
    p_org, p_component, p_sku, p_name, p_category, p_manufacturer, p_base,
    p_current, p_voltage, p_ka, p_width, p_poles, p_diff,
    p_price, p_currency, p_custom, p_share
  );
$$;

create or replace function public.catalog_delete_user_component(p_component uuid)
returns void
language sql security invoker set search_path = public, catalog
as $$ select catalog.delete_user_component(p_component); $$;

create or replace function public.catalog_moderate_user_component(
  p_component uuid,
  p_decision  text,
  p_note      text    default null,
  p_publish   boolean default false
)
returns text
language sql security invoker set search_path = public, catalog
as $$ select catalog.moderate_user_component(p_component, p_decision, p_note, p_publish); $$;

create or replace function public.catalog_save_mapping(
  p_brand   text,
  p_name    text,
  p_fields  jsonb,
  p_units   jsonb default '{}'::jsonb,
  p_options jsonb default '{}'::jsonb,
  p_id      uuid  default null
)
returns uuid
language sql security invoker set search_path = public, catalog
as $$ select catalog.save_mapping(p_brand, p_name, p_fields, p_units, p_options, p_id); $$;

create or replace function public.catalog_delete_mapping(p_id uuid)
returns void
language sql security invoker set search_path = public, catalog
as $$ select catalog.delete_mapping(p_id); $$;

create or replace function public.catalog_create_import_batch(p_brand text, p_mapping uuid, p_file text default null)
returns uuid
language sql security invoker set search_path = public, catalog
as $$ select catalog.create_import_batch(p_brand, p_mapping, p_file); $$;

create or replace function public.catalog_import_rows(p_batch uuid, p_rows jsonb)
returns jsonb
language sql security invoker set search_path = public, catalog
as $$ select catalog.import_canonical_rows(p_batch, p_rows); $$;

create or replace function public.catalog_publish_components(p_batch uuid default null, p_ids uuid[] default null)
returns int
language sql security invoker set search_path = public, catalog
as $$ select catalog.publish_components(p_batch, p_ids); $$;

create or replace function public.catalog_set_component_active(p_id uuid, p_active boolean)
returns void
language sql security invoker set search_path = public, catalog
as $$ select catalog.set_component_active(p_id, p_active); $$;

create or replace function public.catalog_issues(p_limit int default 200)
returns table (id uuid, sku text, name text, category text, problems jsonb)
language sql stable security invoker set search_path = public, catalog
as $$ select * from catalog.canonical_issues(p_limit); $$;

comment on function public.catalog_effective_components(uuid, text, text, int, int) is
  'Эффективный каталог организации: эталон + оверрайды (слияние для расчётов)';
comment on function public.catalog_import_rows(uuid, jsonb) is
  'Импорт строк прайса по маппингу производителя (только платформенный админ)';

-- 15. Права на выполнение и закрытие поверхности для anon --------------------------
grant execute on function
  catalog.safe_number(text),
  catalog.convert_unit(numeric, text, text),
  catalog.component_problems(text, numeric, numeric, numeric, int, int, numeric),
  catalog.effective_components(uuid, text, text, int, int),
  catalog.submit_user_component(uuid, uuid, text, text, text, text, uuid, numeric, numeric, numeric, int, int, numeric, numeric, text, jsonb, boolean),
  catalog.delete_user_component(uuid),
  catalog.moderate_user_component(uuid, text, text, boolean),
  catalog.save_mapping(text, text, jsonb, jsonb, jsonb, uuid),
  catalog.delete_mapping(uuid),
  catalog.create_import_batch(text, uuid, text),
  catalog.import_canonical_rows(uuid, jsonb),
  catalog.publish_components(uuid, uuid[]),
  catalog.set_component_active(uuid, boolean),
  catalog.canonical_issues(int)
to authenticated;

grant execute on function
  public.catalog_effective_components(uuid, text, text, int, int),
  public.catalog_submit_user_component(uuid, uuid, text, text, text, text, uuid, numeric, numeric, numeric, int, int, numeric, numeric, text, jsonb, boolean),
  public.catalog_delete_user_component(uuid),
  public.catalog_moderate_user_component(uuid, text, text, boolean),
  public.catalog_save_mapping(text, text, jsonb, jsonb, jsonb, uuid),
  public.catalog_delete_mapping(uuid),
  public.catalog_create_import_batch(text, uuid, text),
  public.catalog_import_rows(uuid, jsonb),
  public.catalog_publish_components(uuid, uuid[]),
  public.catalog_set_component_active(uuid, boolean),
  public.catalog_issues(int)
to authenticated;

revoke execute on function
  public.catalog_effective_components(uuid, text, text, int, int),
  public.catalog_submit_user_component(uuid, uuid, text, text, text, text, uuid, numeric, numeric, numeric, int, int, numeric, numeric, text, jsonb, boolean),
  public.catalog_delete_user_component(uuid),
  public.catalog_moderate_user_component(uuid, text, text, boolean),
  public.catalog_save_mapping(text, text, jsonb, jsonb, jsonb, uuid),
  public.catalog_delete_mapping(uuid),
  public.catalog_create_import_batch(text, uuid, text),
  public.catalog_import_rows(uuid, jsonb),
  public.catalog_publish_components(uuid, uuid[]),
  public.catalog_set_component_active(uuid, boolean),
  public.catalog_issues(int)
from public, anon;

-- 16. Стартовые маппинги производителей --------------------------------------------
insert into catalog.manufacturer_mappings (brand_code, name, fields, units, options)
values
  ('abb', 'ABB S201 (универсальный)', 
   '{"sku":"Артикул","name":"Наименование","category":"Категория","rated_current_a":"In","breaking_capacity_ka":"Icn","width_modules":"Ширина, мм","poles":"Полюса","price":"Цена"}'::jsonb,
   '{"breaking_capacity_ka":"kA","width_modules":"mm","price":""}'::jsonb,
   '{"default_category":"breaker","category_map":{"Автоматический выключатель":"breaker","Автомат":"breaker","УЗО":"rcd","АВДТ":"rcbo"}}'::jsonb),
  ('iek', 'IEK ВА47 (универсальный)',
   '{"sku":"Артикул","name":"Наименование","category":"Тип","rated_current_a":"Номинал, А","breaking_capacity_ka":"Icn, кА","width_modules":"Ширина, мм","diff_ma":"IΔn","poles":"Полюса","price":"Цена"}'::jsonb,
   '{"rated_current_a":"A","breaking_capacity_ka":"kA","width_modules":"mm","diff_ma":"mA"}'::jsonb,
   '{"default_category":"breaker","category_map":{"Автомат":"breaker","УЗО":"rcd","Дифавтомат":"rcbo"}}'::jsonb)
on conflict (brand_code, name) do nothing;

-- 17. Бэкфилл эталона из действующего каталога артикулов ---------------------------
insert into catalog.canonical_components (
  sku, manufacturer, brand_code, category, name,
  rated_current_a, breaking_capacity_ka, width_modules, poles, diff_ma,
  price, currency, is_active, raw_data
)
select
  s.article,
  coalesce(b.name, s.brand_code),
  s.brand_code,
  case s.kind
    when 'mcb' then 'breaker'
    when 'rcbo' then 'rcbo'
    when 'rcd' then 'rcd'
    when 'contactor' then 'contactor'
    when 'relay' then 'relay'
    when 'spd' then 'spd'
    when 'meter' then 'meter'
    when 'terminal' then 'terminal'
    else 'other'
  end,
  s.name,
  s.amps,
  coalesce(nullif(s.breaking_ka, 0), case when s.kind in ('mcb', 'rcd', 'rcbo') then coalesce(b.breaking_ka, 6) end),
  s.modules,
  nullif(regexp_replace(coalesce(s.poles, ''), '\D', '', 'g'), '')::smallint,
  nullif(s.diff_ma, 0),
  s.price,
  s.currency,
  true,
  jsonb_build_object('legacy_sku', s.id, 'kind', s.kind, 'article', s.article)
from catalog.skus s
left join catalog.brands b on b.code = s.brand_code
where s.org_id is null
  and not exists (select 1 from catalog.canonical_components cc where cc.sku = s.article);

notify pgrst, 'reload schema';










