-- 0019: двухэтапный импорт прайсов (feat02 / SUBPART02).
--
-- Этап 1: сырые строки файла попадают в catalog.import_staging (JSONB) как есть —
--   ничего не нормализуем, чтобы ничего не потерять и не блокировать интерфейс.
-- Этап 2: catalog.transform_staging разбирает названия регулярками, нормализует числа
--   по маппингу, валидирует и ищет похожий эталон (pg_trgm — аналог npm-fuzzy),
--   спорные строки уходят в очередь «needs_review» для ручного разбора в админке.
--
-- Плюс политика цен: в каталоге хранится базовая цена без НДС (price_base, vat_rate),
-- а цена клиента считается на лету (скидка + множитель бренда + НДС) в @nocturne/core.

-- 1. Слой staging ------------------------------------------------------------------
create table if not exists catalog.import_staging (
  id                   uuid primary key default gen_random_uuid(),
  batch_id             uuid not null references catalog.import_batches (id) on delete cascade,
  row_index            int  not null check (row_index >= 0),
  raw                  jsonb not null,
  parsed               jsonb not null default '{}'::jsonb,
  match_score          numeric(5,4) check (match_score >= 0 and match_score <= 1),
  matched_component_id uuid references catalog.canonical_components (id) on delete set null,
  problems             jsonb not null default '[]'::jsonb,
  status               text not null default 'new'
                       check (status in ('new', 'parsed', 'needs_review', 'accepted', 'rejected')),
  edited               jsonb,
  note                 text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (batch_id, row_index)
);

create index if not exists staging_batch_status_idx
  on catalog.import_staging (batch_id, status, row_index);

comment on table catalog.import_staging is
  'Сырые строки прайса (JSONB) и результат разбора: parsed/problems/match — вход очереди валидации';
comment on column catalog.import_staging.parsed is
  'Разобранные поля: sku/name/category/current/poles/curve/ka/width/diff + значения из маппинга';
comment on column catalog.import_staging.edited is
  'Ручные правки админа в очереди валидации: перекрывают parsed при приёме строки';
comment on column catalog.import_staging.match_score is
  'Похожесть на эталон (pg_trgm): >= 0.9 — автоматическая привязка к канону';

-- 2. Политика цен: базовая цена без НДС + ставка ------------------------------------
alter table catalog.canonical_components
  add column if not exists price_base numeric(12,2) check (price_base >= 0),
  add column if not exists vat_rate   numeric(4,3) not null default 0.200 check (vat_rate between 0 and 1);

alter table catalog.user_components
  add column if not exists price_base numeric(12,2) check (price_base >= 0),
  add column if not exists vat_rate   numeric(4,3) not null default 0.200 check (vat_rate between 0 and 1);

update catalog.canonical_components
   set price_base = round(price / (1 + vat_rate), 2)
 where price_base is null;

update catalog.user_components
   set price_base = round(price / (1 + vat_rate), 2)
 where price_base is null;

comment on column catalog.canonical_components.price_base is
  'Базовая цена без НДС из прайса; цена клиента считается на лету (скидка + НДС), price остаётся для совместимости';
comment on column catalog.canonical_components.vat_rate is
  'Ставка НДС позиции (0.20 по умолчанию) — нужна, чтобы корректно разбирать прайсы «с НДС»';

create or replace function catalog.price_split(p_price numeric, p_vat numeric default 0.2, p_mode text default 'gross')
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_price is null then null
    when lower(coalesce(p_mode, 'gross')) in ('base', 'net', 'без ндс') then round(p_price, 2)
    else round(p_price / (1 + coalesce(p_vat, 0.2)), 2)
  end;
$$;

comment on function catalog.price_split(numeric, numeric, text) is
  'Приводит цену прайса к базовой без НДС: mode=base — цена уже без НДС, иначе вычитаем ставку';

-- 3. Regex-парсер названий производителя -------------------------------------------
-- Примеры: «AV-6 1P 10A (B) 6kA», «ВА47-29 3P 16А C 4,5кА», «УЗО 40А 30мА 2P»
create or replace function catalog.parse_component_name(p_name text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := upper(coalesce(p_name, ''));
  m text[];
  v_sku     text;
  v_current numeric;
  v_poles   int;
  v_curve   text;
  v_ka      numeric;
  v_width   int;
  v_diff    numeric;
  v_type    text;
begin
  if trim(v) = '' then
    return '{}'::jsonb;
  end if;

  -- Номинальный ток: «16A», «16 А», «10АМП»
  m := regexp_match(v, '([0-9]{1,4}(?:\.[0-9]+)?)\s*(?:A|А|АМП)(?:[^A-ZА-Я0-9]|$)');
  if m is not null then
    v_current := m[1]::numeric;
  end if;

  -- Кривая расцепления: C16, (B), D63 (но не «6kA»/«30мА»)
  m := regexp_match(v, '(?:^|[^A-ZА-Я])([BCD])(?:[^A-ZА-Я]|$)');
  if m is not null then
    v_curve := m[1];
  end if;

  if v_current is null then
    m := regexp_match(v, '([BCD])\s?([0-9]{1,4})(?![0-9])(?!\s*(?:KA|КА|MA|МА))');
    if m is not null then
      v_current := m[2]::numeric;
    end if;
  end if;

  -- Отключающая способность: 6kA, 4,5кА (запятая уже заменена на точку)
  m := regexp_match(v, '([0-9]{1,2}(?:\.[0-9]+)?)\s*(?:KA|КA|КА)(?:[^A-ZА-Я]|$)');
  if m is not null then
    v_ka := m[1]::numeric;
  end if;

  -- Ширина в модулях: 3M, 2МОД, или в миллиметрах 54ММ → 3M
  m := regexp_match(v, '(?:^|[^A-ZА-Я0-9])([0-9]{1,2})\s*(?:M|МОД|МОДУЛ)(?:[^A-ZА-Я]|$)');
  if m is not null then
    v_width := m[1]::int;
  end if;
  if v_width is null then
    m := regexp_match(v, '([0-9]{2,3})\s*(?:ММ|MM)(?:[^A-ZА-Я]|$)');
    if m is not null then
      v_width := greatest(1, round(m[1]::numeric / 18)::int);
    end if;
  end if;

  -- Уставка УЗО: 30MA, 10-30МА
  m := regexp_match(v, '([0-9]{2,3})\s*(?:MA|МА)(?:[^A-ZА-Я]|$)');
  if m is not null then
    v_diff := m[1]::numeric;
  end if;

  -- Полюса: 1P…4P (IP54 не считается)
  m := regexp_match(v, '(?:^|[^A-ZА-Я0-9])([1-4])\s*[PР](?:[^A-ZА-Я0-9]|$)');
  if m is not null then
    v_poles := m[1]::int;
  end if;

  -- Тип расцепителя УЗО: «ТИП A», «ТИП AC»
  m := regexp_match(v, 'ТИП\s*(AC|A|B)(?:[^A-ZА-Я]|$)');
  if m is not null then
    v_type := m[1];
  end if;

  -- Артикул: первый токен вида AV-6, SH201, ВА47-29
  m := regexp_match(v, '(?:^|[^A-ZА-Я0-9])([A-ZА-Я]{1,6}[-/]?[0-9]{1,6}[A-ZА-Я0-9./-]*)');
  if m is not null then
    v_sku := m[1];
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'sku', v_sku,
    'current', v_current,
    'poles', v_poles,
    'curve', v_curve,
    'ka', v_ka,
    'width', v_width,
    'diff', v_diff,
    'rcd_type', v_type
  ));
end;
$$;

comment on function catalog.parse_component_name(text) is
  'Разбор названия производителя регулярками: артикул, ток, полюса, кривую, кА, модули, уставку УЗО';

-- Заменяем запятые на точки до разбора: «4,5кА»
create or replace function catalog.parse_component_name_ru(p_name text)
returns jsonb
language sql
immutable
set search_path = catalog
as $$ select catalog.parse_component_name(replace(coalesce(p_name, ''), ',', '.')); $$;

-- 4. Похожесть на эталон (pg_trgm + совпадение характеристик) -----------------------
drop function if exists catalog.suggest_base(text, text, int);

create or replace function catalog.suggest_base(
  p_name     text,
  p_sku      text    default null,
  p_limit    int     default 3,
  p_category text    default null,
  p_current  numeric default null,
  p_poles    int     default null,
  p_ka       numeric default null
)
returns table (id uuid, sku text, name text, category text, score numeric)
language sql
stable
security definer
set search_path = catalog, extensions, public
as $$
  select cc.id,
         cc.sku,
         cc.name,
         cc.category,
         round(greatest(
           extensions.similarity(lower(cc.name), lower(coalesce(p_name, ''))),
           extensions.similarity(lower(cc.sku), lower(coalesce(p_sku, p_name, ''))),
           case
             -- совпали категория, ток и полюса — это фактически тот же аппарат
             when p_category is not null and cc.category = p_category
              and p_current is not null and cc.rated_current_a = p_current
              and (p_poles is null or cc.poles = p_poles) then 0.95
             -- категория и ток — вероятный аналог
             when p_category is not null and cc.category = p_category
              and p_current is not null and cc.rated_current_a = p_current then 0.85
             -- категория и одинаковые полюса/кА — кандидат для ручной привязки
             when p_category is not null and cc.category = p_category
              and ((p_poles is not null and cc.poles = p_poles) or (p_ka is not null and cc.breaking_capacity_ka = p_ka))
               then 0.70
             else 0
           end
         )::numeric, 4) as score
  from catalog.canonical_components cc
  where cc.is_active
    and (
      extensions.similarity(lower(cc.name), lower(coalesce(p_name, ''))) > 0.25
      or extensions.similarity(lower(cc.sku), lower(coalesce(p_sku, p_name, ''))) > 0.25
      or (p_category is not null and cc.category = p_category
          and p_current is not null and cc.rated_current_a = p_current)
    )
  order by score desc, cc.name
  limit least(greatest(coalesce(p_limit, 3), 1), 10);
$$;

comment on function catalog.suggest_base(text, text, int, text, numeric, int, numeric) is
  'Похожие эталонные компоненты: pg_trgm по названию/артикулу + совпадение категории, тока, полюсов, кА';

-- 5. Этап 1: сырые строки в staging ------------------------------------------------
create or replace function catalog.stage_rows(p_batch uuid, p_rows jsonb)
returns int
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  v_count int := 0;
  v_index int;
  v_row jsonb;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  if not exists (select 1 from catalog.import_batches b where b.id = p_batch) then
    raise exception 'import batch % not found', p_batch using errcode = 'P0002';
  end if;

  select coalesce(max(s.row_index), -1) into v_index
  from catalog.import_staging s
  where s.batch_id = p_batch;

  for v_row in select value from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    v_index := v_index + 1;
    insert into catalog.import_staging (batch_id, row_index, raw)
    values (p_batch, v_index, v_row)
    on conflict (batch_id, row_index) do nothing;
    v_count := v_count + 1;
  end loop;

  update catalog.import_batches b
     set rows_total = (select count(*) from catalog.import_staging s where s.batch_id = p_batch),
         status = case when b.status = 'queued' then 'running' else b.status end
   where b.id = p_batch;

  return v_count;
end;
$$;

comment on function catalog.stage_rows(uuid, jsonb) is
  'Этап 1: складывает сырые строки прайса в staging (чанками, без нормализации)';

-- Число из сырой строки по маппингу: канон → колонка + единица
create or replace function catalog.staging_number(p_raw jsonb, p_fields jsonb, p_units jsonb, p_field text)
returns numeric
language sql
immutable
set search_path = catalog
as $$
  select catalog.convert_unit(
    catalog.safe_number(p_raw ->> coalesce(p_fields ->> p_field, p_field)),
    p_field,
    p_units ->> p_field
  );
$$;


-- 6. Этап 2: разбор, валидация и поиск эталона --------------------------------------
create or replace function catalog.transform_staging(p_batch uuid)
returns jsonb
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  v_map         catalog.manufacturer_mappings;
  v_fields      jsonb;
  v_units       jsonb;
  v_options     jsonb;
  v_vat         numeric;
  v_mode        text;
  r             record;
  v_parsed_name jsonb;
  v_name        text;
  v_sku_raw     text;
  v_raw_cat     text;
  v_category    text;
  v_current     numeric;
  v_voltage     numeric;
  v_ka          numeric;
  v_width       int;
  v_poles       int;
  v_diff        numeric;
  v_price       numeric;
  v_price_base  numeric;
  v_parsed      jsonb;
  v_problems    jsonb;
  v_match       record;
  v_ok          int := 0;
  v_review      int := 0;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  select m.* into v_map
  from catalog.import_batches b
  join catalog.manufacturer_mappings m on m.id = b.mapping_id
  where b.id = p_batch;

  v_fields := coalesce(v_map.fields, '{}'::jsonb);
  v_units := coalesce(v_map.units, '{}'::jsonb);
  v_options := coalesce(v_map.options, '{}'::jsonb);
  v_vat := coalesce(catalog.safe_number(v_options ->> 'vat_rate'), 0.2);
  v_mode := coalesce(v_options ->> 'price_mode', 'gross');

  for r in
    select * from catalog.import_staging
    where batch_id = p_batch and status in ('new', 'needs_review')
    order by row_index
  loop
    v_name := nullif(trim(r.raw ->> coalesce(v_fields ->> 'name', 'name')), '');
    v_sku_raw := nullif(trim(r.raw ->> coalesce(v_fields ->> 'sku', 'sku')), '');
    v_raw_cat := nullif(trim(r.raw ->> coalesce(v_fields ->> 'category', 'category')), '');
    v_category := coalesce(
      v_options -> 'category_map' ->> v_raw_cat,
      v_raw_cat,
      v_options ->> 'default_category',
      'other'
    );

    v_parsed_name := catalog.parse_component_name_ru(coalesce(v_name, v_sku_raw, ''));

    -- Маппинг приоритетнее регулярки: если в файле есть отдельная колонка, берём её
    v_current := coalesce(
      catalog.staging_number(r.raw, v_fields, v_units, 'rated_current_a'),
      catalog.safe_number(v_parsed_name ->> 'current')
    );
    v_voltage := catalog.staging_number(r.raw, v_fields, v_units, 'rated_voltage_v');
    v_ka := coalesce(
      catalog.staging_number(r.raw, v_fields, v_units, 'breaking_capacity_ka'),
      catalog.safe_number(v_parsed_name ->> 'ka')
    );
    v_width := coalesce(
      catalog.staging_number(r.raw, v_fields, v_units, 'width_modules')::int,
      catalog.safe_number(v_parsed_name ->> 'width')::int
    );
    v_poles := coalesce(
      catalog.staging_number(r.raw, v_fields, v_units, 'poles')::int,
      catalog.safe_number(v_parsed_name ->> 'poles')::int
    );
    -- Эвристика: ширина не указана, но полюса известны — 1P…4P = 1…4 модуля
    if v_width is null and v_poles is not null then
      v_width := v_poles;
    end if;
    v_diff := coalesce(
      catalog.staging_number(r.raw, v_fields, v_units, 'diff_ma'),
      catalog.safe_number(v_parsed_name ->> 'diff')
    );
    v_price := catalog.staging_number(r.raw, v_fields, v_units, 'price');
    v_price_base := catalog.price_split(v_price, v_vat, v_mode);

    v_problems := catalog.component_problems(v_category, v_current, v_voltage, v_ka, v_width, v_poles, v_diff);

    v_parsed := jsonb_build_object(
      'sku', coalesce(v_sku_raw, v_parsed_name ->> 'sku', 'STG-' || substr(r.id::text, 1, 8)),
      'name', coalesce(v_name, v_sku_raw, 'Позиция ' || r.row_index),
      'manufacturer', coalesce(r.raw ->> coalesce(v_fields ->> 'manufacturer', 'manufacturer'), v_map.brand_code),
      'category', v_category,
      'current', v_current,
      'voltage', v_voltage,
      'ka', v_ka,
      'width', v_width,
      'poles', v_poles,
      'diff', v_diff,
      'curve', v_parsed_name ->> 'curve',
      'price', v_price,
      'price_base', v_price_base,
      'vat_rate', v_vat
    );

    select * into v_match
    from catalog.suggest_base(v_name, v_sku_raw, 1, v_category, v_current, v_poles, v_ka);

    update catalog.import_staging s
       set parsed = v_parsed,
           problems = v_problems,
           match_score = v_match.score,
           matched_component_id = case when coalesce(v_match.score, 0) >= 0.9 then v_match.id end,
           status = case when jsonb_array_length(v_problems) > 0 then 'needs_review' else 'parsed' end,
           updated_at = now()
     where s.id = r.id;

    if jsonb_array_length(v_problems) > 0 then
      v_review := v_review + 1;
    else
      v_ok := v_ok + 1;
    end if;
  end loop;

  update catalog.import_batches b
     set status = 'running',
         rows_total = (select count(*) from catalog.import_staging s where s.batch_id = p_batch),
         rows_invalid = (select count(*) from catalog.import_staging s
                          where s.batch_id = p_batch and s.status = 'needs_review')
   where b.id = p_batch;

  return jsonb_build_object('parsed', v_ok, 'review', v_review);
end;
$$;

comment on function catalog.transform_staging(uuid) is
  'Этап 2: разбирает названия, нормализует по маппингу, валидирует и ищет эталон (pg_trgm)';

-- 7. Очередь валидации: чтение, правка, отклонение, приём --------------------------
create or replace function catalog.staging_list(
  p_batch  uuid,
  p_status text default null,
  p_limit  int  default 100,
  p_offset int  default 0
)
returns setof catalog.import_staging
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
  select * from catalog.import_staging s
  where s.batch_id = p_batch
    and (p_status is null or s.status = p_status)
  order by s.row_index
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function catalog.update_staging(p_id uuid, p_edited jsonb)
returns text
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  v_row      catalog.import_staging;
  v_parsed   jsonb;
  v_problems jsonb;
  v_status   text;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  select * into v_row from catalog.import_staging s where s.id = p_id for update;
  if not found then
    raise exception 'staging row % not found', p_id using errcode = 'P0002';
  end if;

  v_parsed := coalesce(v_row.parsed, '{}'::jsonb) || coalesce(p_edited, '{}'::jsonb);

  -- Пересчитываем базовую цену, если админ правил цену
  if (p_edited ? 'price') or (p_edited ? 'price_base') then
    v_parsed := v_parsed || jsonb_build_object(
      'price_base', catalog.price_split(
        catalog.safe_number(v_parsed ->> 'price'),
        coalesce(catalog.safe_number(v_parsed ->> 'vat_rate'), 0.2),
        coalesce(v_parsed ->> 'price_mode', 'gross')
      )
    );
  end if;

  v_problems := catalog.component_problems(
    v_parsed ->> 'category',
    catalog.safe_number(v_parsed ->> 'current'),
    catalog.safe_number(v_parsed ->> 'voltage'),
    catalog.safe_number(v_parsed ->> 'ka'),
    catalog.safe_number(v_parsed ->> 'width')::int,
    catalog.safe_number(v_parsed ->> 'poles')::int,
    catalog.safe_number(v_parsed ->> 'diff')
  );

  v_status := case when jsonb_array_length(v_problems) > 0 then 'needs_review' else 'parsed' end;

  update catalog.import_staging s
     set parsed = v_parsed,
         edited = p_edited,
         problems = v_problems,
         status = v_status,
         updated_at = now()
   where s.id = p_id;

  return v_status;
end;
$$;

comment on function catalog.update_staging(uuid, jsonb) is
  'Ручная правка строки в очереди валидации: пересчёт проблем и статуса';

create or replace function catalog.reject_staging(p_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = catalog, core, public
as $$
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  update catalog.import_staging s
     set status = 'rejected',
         note = left(coalesce(p_note, ''), 500),
         updated_at = now()
   where s.id = p_id;

  if not found then
    raise exception 'staging row % not found', p_id using errcode = 'P0002';
  end if;
end;
$$;

create or replace function catalog.attach_staging(p_id uuid, p_component uuid)
returns void
language plpgsql
security definer
set search_path = catalog, core, public
as $$
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  if p_component is not null
     and not exists (select 1 from catalog.canonical_components cc where cc.id = p_component) then
    raise exception 'component % not found', p_component using errcode = 'P0002';
  end if;

  update catalog.import_staging s
     set matched_component_id = p_component,
         match_score = case when p_component is null then s.match_score else 1 end,
         updated_at = now()
   where s.id = p_id;
end;
$$;

comment on function catalog.attach_staging(uuid, uuid) is
  'Ручная привязка строки staging к эталону (или снятие привязки) в очереди валидации';

-- 8. Приём строк в черновики эталона ------------------------------------------------
create or replace function catalog.accept_staging(p_batch uuid)
returns jsonb
language plpgsql
security definer
set search_path = catalog, core, public
as $$
declare
  r          record;
  v          jsonb;
  v_brand    text;
  v_sku      text;
  v_imported int := 0;
  v_skipped  int := 0;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  select b.brand_code into v_brand from catalog.import_batches b where b.id = p_batch;

  for r in
    select * from catalog.import_staging
    where batch_id = p_batch and status in ('parsed', 'needs_review')
    order by row_index
  loop
    if r.status <> 'parsed' then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v := coalesce(r.parsed, '{}'::jsonb) || coalesce(r.edited, '{}'::jsonb);
    v_sku := nullif(trim(v ->> 'sku'), '');

    if v_sku is null or nullif(trim(v ->> 'name'), '') is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    insert into catalog.canonical_components (
      sku, manufacturer, brand_code, category, name,
      rated_current_a, rated_voltage_v, breaking_capacity_ka, width_modules, poles, diff_ma,
      price, price_base, vat_rate, currency, is_active, source_batch, raw_data, attrs, created_by
    )
    values (
      left(v_sku, 64),
      nullif(trim(v ->> 'manufacturer'), ''),
      v_brand,
      coalesce(nullif(trim(v ->> 'category'), ''), 'other'),
      left(v ->> 'name', 160),
      catalog.safe_number(v ->> 'current'),
      catalog.safe_number(v ->> 'voltage'),
      catalog.safe_number(v ->> 'ka'),
      catalog.safe_number(v ->> 'width')::int,
      catalog.safe_number(v ->> 'poles')::int,
      catalog.safe_number(v ->> 'diff'),
      coalesce(catalog.safe_number(v ->> 'price'), 0),
      catalog.safe_number(v ->> 'price_base'),
      coalesce(catalog.safe_number(v ->> 'vat_rate'), 0.2),
      'RUB',
      false,
      p_batch,
      r.raw,
      jsonb_build_object(
        'staging_id', r.id,
        'match_score', r.match_score,
        'matched_component', r.matched_component_id
      ),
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
      price_base           = excluded.price_base,
      vat_rate             = excluded.vat_rate,
      source_batch         = excluded.source_batch,
      raw_data             = excluded.raw_data,
      updated_at           = now();

    update catalog.import_staging s
       set status = 'accepted', updated_at = now()
     where s.id = r.id;

    v_imported := v_imported + 1;
  end loop;

  update catalog.import_batches b
     set rows_imported = (select count(*) from catalog.import_staging s
                          where s.batch_id = p_batch and s.status = 'accepted'),
         rows_invalid = (select count(*) from catalog.import_staging s
                         where s.batch_id = p_batch and s.status = 'needs_review'),
         status = case
                    when exists (select 1 from catalog.import_staging s
                                 where s.batch_id = p_batch and s.status = 'accepted') then 'imported'
                    else 'failed'
                  end,
         finished_at = now()
   where b.id = p_batch;

  return jsonb_build_object('imported', v_imported, 'skipped', v_skipped);
end;
$$;

comment on function catalog.accept_staging(uuid) is
  'Приём: строки со статусом parsed превращаются в черновики эталона (публикация — отдельно)';

-- 9. Согласование цен: базовая без НДС ↔ цена с НДС --------------------------------
create or replace function catalog.price_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.price_base is null then
    new.price_base := round(coalesce(new.price, 0) / (1 + coalesce(new.vat_rate, 0.2)), 2);
  else
    new.price := round(new.price_base * (1 + coalesce(new.vat_rate, 0.2)), 2);
  end if;
  return new;
end;
$$;

drop trigger if exists canonical_price_defaults on catalog.canonical_components;
create trigger canonical_price_defaults
before insert or update on catalog.canonical_components
for each row execute function catalog.price_defaults();

drop trigger if exists user_components_price_defaults on catalog.user_components;
create trigger user_components_price_defaults
before insert or update on catalog.user_components
for each row execute function catalog.price_defaults();

comment on function catalog.price_defaults() is
  'Храним базовую цену без НДС, price (с НДС) всегда пересчитывается — скидки применяются на лету';

-- 10. Эффективный каталог теперь отдаёт базовую цену и ставку НДС -------------------
drop function if exists catalog.effective_components(uuid, text, text, int, int);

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
  price_base           numeric,
  vat_rate             numeric,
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
    select cc.id as id, 'canonical'::text as source, null::uuid as base_id,
           cc.sku, cc.name, cc.manufacturer, cc.category,
           cc.rated_current_a, cc.rated_voltage_v, cc.breaking_capacity_ka,
           cc.width_modules, cc.poles, cc.diff_ma,
           cc.price, cc.price_base, cc.vat_rate, cc.currency::text as currency,
           'approved'::text as status, true as is_verified, '[]'::jsonb as problems, cc.updated_at
    from catalog.canonical_components cc
    where cc.is_active
      and not exists (select 1 from overrides o where o.base_component_id = cc.id)

    union all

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
           coalesce(o.price_base, cc.price_base),
           coalesce(o.vat_rate, cc.vat_rate),
           coalesce(o.currency::text, cc.currency::text),
           o.status::text,
           jsonb_array_length(o.problems) = 0,
           o.problems,
           greatest(o.updated_at, cc.updated_at)
    from overrides o
    join catalog.canonical_components cc on cc.id = o.base_component_id

    union all

    select uc.id, 'user'::text, null::uuid,
           uc.sku, uc.name, uc.manufacturer, uc.category,
           uc.rated_current_a, uc.rated_voltage_v, uc.breaking_capacity_ka,
           uc.width_modules, uc.poles, uc.diff_ma,
           uc.price, uc.price_base, uc.vat_rate, uc.currency::text,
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
         m.width_modules, m.poles, m.diff_ma, m.price, m.price_base, m.vat_rate, m.currency,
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
  'Эффективный каталог: эталон + оверрайды организации, базовая цена без НДС и ставка';

-- 11. RLS, гранты и публичный API ---------------------------------------------------
alter table catalog.import_staging enable row level security;

drop policy if exists staging_admin on catalog.import_staging;
create policy staging_admin on catalog.import_staging
  for all to authenticated
  using (core.is_platform_admin())
  with check (core.is_platform_admin());

grant select, insert, update, delete on catalog.import_staging to authenticated;
grant all on all tables in schema catalog to service_role;

create or replace view public.catalog_staging
  with (security_invoker = true) as select * from catalog.import_staging;

grant select on public.catalog_staging to authenticated;

-- Обёртки для PostgREST
drop function if exists public.catalog_effective_components(uuid, text, text, int, int);

create or replace function public.catalog_effective_components(
  p_org uuid, p_category text default null, p_search text default null,
  p_limit int default 200, p_offset int default 0
)
returns table (
  id uuid, source text, base_id uuid, sku text, name text, manufacturer text, category text,
  rated_current_a numeric, rated_voltage_v numeric, breaking_capacity_ka numeric,
  width_modules int, poles smallint, diff_ma numeric, price numeric, price_base numeric,
  vat_rate numeric, currency text, status text, is_verified boolean, problems jsonb,
  updated_at timestamptz
)
language sql stable security invoker set search_path = public, catalog
as $$ select * from catalog.effective_components(p_org, p_category, p_search, p_limit, p_offset); $$;

create or replace function public.catalog_stage_rows(p_batch uuid, p_rows jsonb)
returns int
language sql security invoker set search_path = public, catalog
as $$ select catalog.stage_rows(p_batch, p_rows); $$;

create or replace function public.catalog_transform_staging(p_batch uuid)
returns jsonb
language sql security invoker set search_path = public, catalog
as $$ select catalog.transform_staging(p_batch); $$;

create or replace function public.catalog_staging_list(
  p_batch uuid, p_status text default null, p_limit int default 100, p_offset int default 0
)
returns setof catalog.import_staging
language sql stable security invoker set search_path = public, catalog
as $$ select * from catalog.staging_list(p_batch, p_status, p_limit, p_offset); $$;

create or replace function public.catalog_update_staging(p_id uuid, p_edited jsonb)
returns text
language sql security invoker set search_path = public, catalog
as $$ select catalog.update_staging(p_id, p_edited); $$;

create or replace function public.catalog_reject_staging(p_id uuid, p_note text default null)
returns void
language sql security invoker set search_path = public, catalog
as $$ select catalog.reject_staging(p_id, p_note); $$;

create or replace function public.catalog_attach_staging(p_id uuid, p_component uuid)
returns void
language sql security invoker set search_path = public, catalog
as $$ select catalog.attach_staging(p_id, p_component); $$;

create or replace function public.catalog_accept_staging(p_batch uuid)
returns jsonb
language sql security invoker set search_path = public, catalog
as $$ select catalog.accept_staging(p_batch); $$;

drop function if exists public.catalog_suggest_base(text, text, int);

create or replace function public.catalog_suggest_base(
  p_name text,
  p_sku text default null,
  p_limit int default 3,
  p_category text default null,
  p_current numeric default null,
  p_poles int default null,
  p_ka numeric default null
)
returns table (id uuid, sku text, name text, category text, score numeric)
language sql stable security invoker set search_path = public, catalog
as $$
  select * from catalog.suggest_base(p_name, p_sku, p_limit, p_category, p_current, p_poles, p_ka);
$$;

create or replace function public.catalog_parse_name(p_name text)
returns jsonb
language sql immutable security invoker set search_path = public, catalog
as $$ select catalog.parse_component_name_ru(p_name); $$;

grant execute on function
  catalog.stage_rows(uuid, jsonb),
  catalog.transform_staging(uuid),
  catalog.staging_list(uuid, text, int, int),
  catalog.update_staging(uuid, jsonb),
  catalog.reject_staging(uuid, text),
  catalog.attach_staging(uuid, uuid),
  catalog.accept_staging(uuid),
  catalog.suggest_base(text, text, int),
  catalog.parse_component_name(text),
  catalog.parse_component_name_ru(text),
  catalog.price_split(numeric, numeric, text),
  catalog.staging_number(jsonb, jsonb, jsonb, text),
  catalog.safe_number(text),
  catalog.convert_unit(numeric, text, text),
  catalog.component_problems(text, numeric, numeric, numeric, int, int, numeric),
  catalog.effective_components(uuid, text, text, int, int)
to authenticated;

grant execute on function
  public.catalog_stage_rows(uuid, jsonb),
  public.catalog_transform_staging(uuid),
  public.catalog_staging_list(uuid, text, int, int),
  public.catalog_update_staging(uuid, jsonb),
  public.catalog_reject_staging(uuid, text),
  public.catalog_attach_staging(uuid, uuid),
  public.catalog_accept_staging(uuid),
  public.catalog_suggest_base(text, text, int, text, numeric, int, numeric),
  public.catalog_parse_name(text),
  public.catalog_effective_components(uuid, text, text, int, int)
to authenticated;

revoke execute on function
  public.catalog_stage_rows(uuid, jsonb),
  public.catalog_transform_staging(uuid),
  public.catalog_staging_list(uuid, text, int, int),
  public.catalog_update_staging(uuid, jsonb),
  public.catalog_reject_staging(uuid, text),
  public.catalog_attach_staging(uuid, uuid),
  public.catalog_accept_staging(uuid),
  public.catalog_suggest_base(text, text, int, text, numeric, int, numeric),
  public.catalog_parse_name(text)
from public, anon;

comment on function public.catalog_transform_staging(uuid) is
  'Этап 2 импорта: regex-разбор, нормализация, валидация и pg_trgm-сопоставление строк staging';
comment on function public.catalog_accept_staging(uuid) is
  'Приём принятых строк staging в черновики эталонного каталога';

notify pgrst, 'reload schema';






