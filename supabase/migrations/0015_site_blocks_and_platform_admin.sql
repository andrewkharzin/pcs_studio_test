-- 0015: административная часть SaaS — управление пользователями и контентом главной.
-- 1) core.is_platform_admin() — платформенный админ по claim app_metadata.nocturne_role:
--    app_metadata выставляется только service_role, клиент подделать его не может.
-- 2) core.site_blocks — статические блоки лендинга: публичное чтение, запись — админу.
-- 3) RPC public.admin_* — список пользователей/организаций, роли, блокировка доступа.

-- 1. Признак администратора платформы -----------------------------------------
create or replace function core.is_platform_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'nocturne_role') = 'admin', false);
$$;

comment on function core.is_platform_admin() is
  'Платформенный администратор SaaS (app_metadata.nocturne_role = admin). '
  'Права выдаются только через service_role, клиент подделать claim не может';

grant execute on function core.is_platform_admin() to authenticated, service_role;

-- 2. Статические блоки главной страницы ---------------------------------------
create table if not exists core.site_blocks (
  slug         extensions.citext primary key,
  section      text not null check (section ~ '^[a-z0-9_-]{2,32}$'),
  label        text not null,
  body         text not null default '',
  accent       text,
  position     int  not null default 100,
  is_published boolean not null default true,
  updated_by   uuid references auth.users (id) default auth.uid(),
  updated_at   timestamptz not null default now(),
  constraint site_blocks_slug_format check (slug::text ~ '^[a-z0-9._-]{3,64}$')
);

comment on table core.site_blocks is
  'Статические тексты главной страницы: строка = один слот вёрстки (slug)';
comment on column core.site_blocks.body is 'Основной текст блока';
comment on column core.site_blocks.accent is
  'Акцентная часть: подсвеченное слово заголовка, тег карточки, подзаголовок панели';
comment on column core.site_blocks.is_published is
  'Опубликован ли блок на публичной главной странице';

create or replace function core.site_blocks_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists site_blocks_touch on core.site_blocks;
create trigger site_blocks_touch
before insert or update on core.site_blocks
for each row execute function core.site_blocks_touch();

alter table core.site_blocks enable row level security;

-- Лендинг открывается без входа: опубликованные блоки читает любой
drop policy if exists site_blocks_select_public on core.site_blocks;
create policy site_blocks_select_public on core.site_blocks
  for select to anon, authenticated
  using (is_published);

-- Админ видит и черновики
drop policy if exists site_blocks_select_admin on core.site_blocks;
create policy site_blocks_select_admin on core.site_blocks
  for select to authenticated
  using (core.is_platform_admin());

drop policy if exists site_blocks_insert_admin on core.site_blocks;
create policy site_blocks_insert_admin on core.site_blocks
  for insert to authenticated
  with check (core.is_platform_admin());

drop policy if exists site_blocks_update_admin on core.site_blocks;
create policy site_blocks_update_admin on core.site_blocks
  for update to authenticated
  using (core.is_platform_admin())
  with check (core.is_platform_admin());

drop policy if exists site_blocks_delete_admin on core.site_blocks;
create policy site_blocks_delete_admin on core.site_blocks
  for delete to authenticated
  using (core.is_platform_admin());

-- anon получает usage схемы core только ради этого представления: грантов на
-- остальные таблицы core у него нет, строки ограничены RLS.
grant usage on schema core to anon;
grant select on core.site_blocks to anon;
grant select, insert, update, delete on core.site_blocks to authenticated, service_role;

create or replace view public.site_blocks
  with (security_invoker = true) as select * from core.site_blocks;

grant select on public.site_blocks to anon, authenticated;
grant insert, update, delete on public.site_blocks to authenticated;

comment on view public.site_blocks is
  'API-представление core.site_blocks: статические блоки главной страницы';

insert into core.site_blocks (slug, section, label, body, accent, position) values
  ('landing.hero.eyebrow', 'hero', 'Надзаголовок героя',
   'Модуль студии · Щитовой CAD v3', null, 10),
  ('landing.hero.title', 'hero', 'Заголовок героя',
   'Объект, щит и', 'проводники', 20),
  ('landing.hero.lead', 'hero', 'Лид героя',
   'Этажи, помещения и потребители дают модель нагрузок. Группы, аппараты и кабель считаются автоматически, монтаж на DIN-рейках виден до последнего НШВИ, защиты проверяются симулятором.',
   null, 30),
  ('landing.hero.cta.primary', 'hero', 'Кнопка «Открыть студию»', 'Открыть студию', null, 40),
  ('landing.hero.cta.secondary', 'hero', 'Кнопка «Войти»', 'Войти', null, 50),
  ('landing.framework.panel', 'framework', 'Панель «Что внутри каркаса»',
   'Что внутри каркаса', 'структура по implement_plan.txt', 110),
  ('landing.framework.core', 'framework', 'Карточка @nocturne/core',
   'Чистое расчётное ядро: подбор автоматов, ΔU, баланс фаз, симулятор, SVG-однолинейка. Общее для браузера, воркера и Edge Functions.',
   '@nocturne/core', 120),
  ('landing.framework.ui', 'framework', 'Карточка @nocturne/ui',
   'Дизайн-токены и компоненты студии: палитра из ui_template.html, панели, KPI, теги, подсказки, тема шапки и меню.',
   '@nocturne/ui', 130),
  ('landing.framework.schema', 'framework', 'Карточка @nocturne/schema',
   'Zod-схемы ввода и типы БД для supabase-js. Миграции подключаются отдельным этапом.',
   '@nocturne/schema', 140)
on conflict (slug) do nothing;

-- 3. Управление пользователями SaaS -------------------------------------------
-- Функции ниже — SECURITY DEFINER с проверкой core.is_platform_admin():
-- в браузере живёт только anon key, service_role туда не попадает.

create or replace function core.admin_list_users(
  p_search text default null,
  p_limit  int  default 50,
  p_offset int  default 0
)
returns table (
  user_id         uuid,
  email           text,
  created_at      timestamptz,
  last_sign_in_at timestamptz,
  is_confirmed    boolean,
  banned_until    timestamptz,
  orgs            jsonb
)
language plpgsql
stable
security definer
set search_path = core, public
as $$
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  return query
  select
    u.id,
    u.email::text,
    u.created_at,
    u.last_sign_in_at,
    (u.email_confirmed_at is not null),
    u.banned_until,
    coalesce(
      jsonb_agg(
        jsonb_build_object('org_id', o.id, 'name', o.name, 'slug', o.slug::text, 'role', m.role)
        order by o.name
      ) filter (where o.id is not null),
      '[]'::jsonb
    )
  from auth.users u
  left join core.memberships m on m.user_id = u.id
  left join core.organizations o on o.id = m.org_id and o.deleted_at is null
  where coalesce(p_search, '') = ''
     or u.email ilike '%' || coalesce(p_search, '') || '%'
  group by u.id
  order by u.created_at desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

comment on function core.admin_list_users(text, int, int) is
  'Пользователи SaaS с организациями и ролями; только для платформенного админа';

create or replace function core.admin_list_orgs()
returns table (
  org_id     uuid,
  name       text,
  slug       text,
  plan       text,
  seats      int,
  members    bigint,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = core, public
as $$
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  return query
  select
    o.id,
    o.name,
    o.slug::text,
    o.plan::text,
    o.seats,
    (select count(*) from core.memberships m where m.org_id = o.id),
    o.created_at
  from core.organizations o
  where o.deleted_at is null
  order by o.name
  limit 500;
end;
$$;

comment on function core.admin_list_orgs() is
  'Организации SaaS с числом участников; только для платформенного админа';

create or replace function core.admin_set_membership(
  p_org  uuid,
  p_user uuid,
  p_role text
)
returns void
language plpgsql
security definer
set search_path = core, public
as $$
declare
  target_role   core.org_role;
  existing_role core.org_role;
  owners        int;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  begin
    target_role := p_role::core.org_role;
  exception when invalid_text_representation then
    raise exception 'unknown role %', p_role using errcode = '22023';
  end;

  if not exists (select 1 from auth.users u where u.id = p_user) then
    raise exception 'user % not found', p_user using errcode = 'P0002';
  end if;

  if not exists (select 1 from core.organizations o where o.id = p_org) then
    raise exception 'organization % not found', p_org using errcode = 'P0002';
  end if;

  select m.role into existing_role
  from core.memberships m
  where m.org_id = p_org and m.user_id = p_user;

  -- не оставляем организацию без владельца
  if existing_role = 'owner' and target_role <> 'owner' then
    select count(*) into owners
    from core.memberships m
    where m.org_id = p_org and m.role = 'owner';
    if owners <= 1 then
      raise exception 'organization % must keep at least one owner', p_org using errcode = '23514';
    end if;
  end if;

  insert into core.memberships (org_id, user_id, role, invited_by)
  values (p_org, p_user, target_role, auth.uid())
  on conflict (org_id, user_id) do update set role = excluded.role;
end;
$$;

comment on function core.admin_set_membership(uuid, uuid, text) is
  'Выдать/сменить роль пользователя в организации (upsert memberships)';

create or replace function core.admin_remove_membership(p_org uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = core, public
as $$
declare
  owners int;
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  if exists (
    select 1 from core.memberships m
    where m.org_id = p_org and m.user_id = p_user and m.role = 'owner'
  ) then
    select count(*) into owners
    from core.memberships m
    where m.org_id = p_org and m.role = 'owner';
    if owners <= 1 then
      raise exception 'organization % must keep at least one owner', p_org using errcode = '23514';
    end if;
  end if;

  delete from core.memberships m where m.org_id = p_org and m.user_id = p_user;
end;
$$;

comment on function core.admin_remove_membership(uuid, uuid) is
  'Исключить пользователя из организации, сохраняя минимум одного владельца';

create or replace function core.admin_set_user_blocked(p_user uuid, p_blocked boolean)
returns void
language plpgsql
security definer
set search_path = core, public
as $$
begin
  if not core.is_platform_admin() then
    raise exception 'platform admin access required' using errcode = '42501';
  end if;

  if p_user = auth.uid() then
    raise exception 'cannot change access for yourself' using errcode = '23514';
  end if;

  update auth.users u
  set banned_until = case
    when p_blocked then now() + interval '100 years'
    else null
  end
  where u.id = p_user;

  if not found then
    raise exception 'user % not found', p_user using errcode = 'P0002';
  end if;
end;
$$;

comment on function core.admin_set_user_blocked(uuid, boolean) is
  'Блокировка входа в SaaS через auth.users.banned_until (GoTrue проверяет при логине)';

-- 4. Публичные обёртки для PostgREST ------------------------------------------
-- Клиент вызывает rpc() и не знает про схему core; роль передаётся текстом,
-- чтобы PostgREST не резолвил enum из непубличной схемы.

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security invoker
set search_path = public, core
as $$ select core.is_platform_admin(); $$;

create or replace function public.admin_list_users(
  p_search text default null,
  p_limit  int  default 50,
  p_offset int  default 0
)
returns table (
  user_id         uuid,
  email           text,
  created_at      timestamptz,
  last_sign_in_at timestamptz,
  is_confirmed    boolean,
  banned_until    timestamptz,
  orgs            jsonb
)
language sql
stable
security invoker
set search_path = public, core
as $$
  select r.user_id, r.email, r.created_at, r.last_sign_in_at, r.is_confirmed, r.banned_until, r.orgs
  from core.admin_list_users(p_search, p_limit, p_offset) as r;
$$;

create or replace function public.admin_list_orgs()
returns table (
  org_id     uuid,
  name       text,
  slug       text,
  plan       text,
  seats      int,
  members    bigint,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = public, core
as $$
  select r.org_id, r.name, r.slug, r.plan, r.seats, r.members, r.created_at
  from core.admin_list_orgs() as r;
$$;

create or replace function public.admin_set_membership(
  p_org  uuid,
  p_user uuid,
  p_role text
)
returns void
language sql
security invoker
set search_path = public, core
as $$ select core.admin_set_membership(p_org, p_user, p_role); $$;

create or replace function public.admin_remove_membership(p_org uuid, p_user uuid)
returns void
language sql
security invoker
set search_path = public, core
as $$ select core.admin_remove_membership(p_org, p_user); $$;

create or replace function public.admin_set_user_blocked(p_user uuid, p_blocked boolean)
returns void
language sql
security invoker
set search_path = public, core
as $$ select core.admin_set_user_blocked(p_user, p_blocked); $$;

-- Обёртки — security invoker, поэтому права на core-функции нужны роли authenticated
grant execute on function
  core.admin_list_users(text, int, int),
  core.admin_list_orgs(),
  core.admin_set_membership(uuid, uuid, text),
  core.admin_remove_membership(uuid, uuid),
  core.admin_set_user_blocked(uuid, boolean)
to authenticated;

grant execute on function
  public.is_platform_admin(),
  public.admin_list_users(text, int, int),
  public.admin_list_orgs(),
  public.admin_set_membership(uuid, uuid, text),
  public.admin_remove_membership(uuid, uuid),
  public.admin_set_user_blocked(uuid, boolean)
to authenticated;

-- anon не должен даже пробовать: внутри всё равно страж 42501
revoke execute on function
  public.admin_list_users(text, int, int),
  public.admin_list_orgs(),
  public.admin_set_membership(uuid, uuid, text),
  public.admin_remove_membership(uuid, uuid),
  public.admin_set_user_blocked(uuid, boolean)
from anon;

notify pgrst, 'reload schema';
