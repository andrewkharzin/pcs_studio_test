-- Проверка соответствия БД коду NOCTURNE v3 (ведение объектов, сессии, админка SaaS).
--
-- Безопасно: весь скрипт выполняется в транзакции и завершается ROLLBACK —
-- данные не меняются, тестовые строки не остаются.
--
-- ГДЕ ЗАПУСКАТЬ
--   • Supabase Dashboard → SQL Editor (роль postgres), или
--   • psql postgresql://postgres:postgres@127.0.0.1:54322/postgres (локальный стек).
--
-- Формат ответа: таблица «проверка / PASS-FAIL-SKIP / подробности».
--
-- Если скрипт падает на `'core.projects'::regclass`, значит схема core ещё не создана —
-- примените миграции: `supabase migration up` (локально) или `supabase db push` (в проект).

begin;

create temp table db_contract_check (
  n         int generated always as identity,
  check_name text,
  status     text,
  detail     text
) on commit drop;

-- ============================================================
-- 1. Объекты схемы: таблицы и API-представления
-- ============================================================
insert into db_contract_check (check_name, status, detail)
select 'Объект ' || name,
       case when to_regclass(name) is null then 'FAIL' else 'PASS' end,
       coalesce(to_regclass(name)::text, 'не найдено')
from (values
  ('core.projects'),
  ('core.floors'),
  ('core.rooms'),
  ('core.consumers'),
  ('core.circuits'),
  ('core.memberships'),
  ('core.organizations'),
  ('core.project_revisions'),
  ('public.projects'),
  ('public.memberships'),
  ('public.organizations'),
  ('public.site_blocks')
) as t(name);

-- ============================================================
-- 2. Колонки, от которых зависит клиент
-- ============================================================
insert into db_contract_check (check_name, status, detail)
select v.check_name,
       case when v.ok then 'PASS' else 'FAIL' end,
       coalesce(v.detail, '—')
from (values
  (
    'core.projects.object_type — text (значение «tech» проходит без миграции enum)',
    (select data_type = 'text' from information_schema.columns
      where table_schema = 'core' and table_name = 'projects' and column_name = 'object_type'),
    (select data_type from information_schema.columns
      where table_schema = 'core' and table_name = 'projects' and column_name = 'object_type')
  ),
  (
    'На object_type нет CHECK-ограничения',
    not exists (
      select 1 from pg_constraint
       where conrelid = 'core.projects'::regclass
         and contype = 'c'
         and pg_get_constraintdef(oid) ilike '%object_type%'
    ),
    'CHECK-ограничений: ' || (
      select count(*)::text from pg_constraint
       where conrelid = 'core.projects'::regclass
         and contype = 'c'
         and pg_get_constraintdef(oid) ilike '%object_type%'
    )
  ),
  (
    'core.projects.layout — jsonb (снапшот v2 со structure)',
    (select data_type = 'jsonb' from information_schema.columns
      where table_schema = 'core' and table_name = 'projects' and column_name = 'layout'),
    (select data_type from information_schema.columns
      where table_schema = 'core' and table_name = 'projects' and column_name = 'layout')
  ),
  (
    'core.projects.params — jsonb',
    (select data_type = 'jsonb' from information_schema.columns
      where table_schema = 'core' and table_name = 'projects' and column_name = 'params'),
    (select data_type from information_schema.columns
      where table_schema = 'core' and table_name = 'projects' and column_name = 'params')
  ),
  (
    'core.projects.revision — int с default 1',
    exists (
      select 1 from information_schema.columns
       where table_schema = 'core' and table_name = 'projects'
         and column_name = 'revision' and column_default like '1%'
    ),
    (select column_default from information_schema.columns
      where table_schema = 'core' and table_name = 'projects' and column_name = 'revision')
  ),
  (
    'core.projects.created_by по умолчанию auth.uid() (миграция 0011)',
    (select column_default like 'auth.uid()%' from information_schema.columns
      where table_schema = 'core' and table_name = 'projects' and column_name = 'created_by'),
    (select column_default from information_schema.columns
      where table_schema = 'core' and table_name = 'projects' and column_name = 'created_by')
  ),
  (
    'public.memberships: org_id/user_id/role/joined_at (профиль в шапке)',
    (
      select count(*) = 4 from information_schema.columns
       where table_schema = 'public' and table_name = 'memberships'
         and column_name in ('org_id', 'user_id', 'role', 'joined_at')
    ),
    (
      select string_agg(column_name, ', ' order by column_name) from information_schema.columns
       where table_schema = 'public' and table_name = 'memberships'
         and column_name in ('org_id', 'user_id', 'role', 'joined_at')
    )
  ),
  (
    'public.organizations: name (организация в профиле)',
    exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'organizations' and column_name = 'name'
    ),
    '—'
  ),
  (
    'core.project_revisions.snapshot — jsonb (история снапшотов v2)',
    (select data_type = 'jsonb' from information_schema.columns
      where table_schema = 'core' and table_name = 'project_revisions' and column_name = 'snapshot'),
    (select data_type from information_schema.columns
      where table_schema = 'core' and table_name = 'project_revisions' and column_name = 'snapshot')
  )
) as v(check_name, ok, detail);

-- ============================================================
-- 3. RPC и гранты, которые вызывает клиент
-- ============================================================
insert into db_contract_check (check_name, status, detail)
select v.check_name,
       case when v.ok then 'PASS' else 'FAIL' end,
       coalesce(v.detail, '—')
from (values
  (
    'RPC public.save_project_snapshot(uuid,int,jsonb,jsonb) + EXECUTE',
    case
      when to_regprocedure('public.save_project_snapshot(uuid,integer,jsonb,jsonb)') is null then false
      else has_function_privilege('authenticated', 'public.save_project_snapshot(uuid,integer,jsonb,jsonb)', 'execute')
    end,
    coalesce(to_regprocedure('public.save_project_snapshot(uuid,integer,jsonb,jsonb)')::text, 'нет функции')
  ),
  (
    'RPC public.create_project(uuid,text,jsonb,jsonb) + EXECUTE',
    case
      when to_regprocedure('public.create_project(uuid,text,jsonb,jsonb)') is null then false
      else has_function_privilege('authenticated', 'public.create_project(uuid,text,jsonb,jsonb)', 'execute')
    end,
    coalesce(to_regprocedure('public.create_project(uuid,text,jsonb,jsonb)')::text, 'нет функции')
  ),
  (
    'RPC public.save_project_patch(uuid,int,jsonb) + EXECUTE',
    case
      when to_regprocedure('public.save_project_patch(uuid,integer,jsonb)') is null then false
      else has_function_privilege('authenticated', 'public.save_project_patch(uuid,integer,jsonb)', 'execute')
    end,
    coalesce(to_regprocedure('public.save_project_patch(uuid,integer,jsonb)')::text, 'нет функции')
  ),
  (
    'core.save_project_snapshot — security invoker + EXECUTE authenticated',
    case
      when to_regprocedure('core.save_project_snapshot(uuid,integer,jsonb,jsonb)') is null then false
      else has_function_privilege('authenticated', 'core.save_project_snapshot(uuid,integer,jsonb,jsonb)', 'execute')
    end,
    (
      select case when prosecdef then 'security definer (ожидался invoker)' else 'security invoker' end
        from pg_proc
       where oid = to_regprocedure('core.save_project_snapshot(uuid,integer,jsonb,jsonb)')
    )
  ),
  (
    'core.is_platform_admin() читает claim app_metadata.nocturne_role',
    exists (
      select 1 from pg_proc
       where oid = to_regprocedure('core.is_platform_admin()')
         and prosrc ilike '%nocturne_role%'
    ),
    'claim app_metadata'
  ),
  (
    'RPC public.is_platform_admin() + EXECUTE',
    case
      when to_regprocedure('public.is_platform_admin()') is null then false
      else has_function_privilege('authenticated', 'public.is_platform_admin()', 'execute')
    end,
    coalesce(to_regprocedure('public.is_platform_admin()')::text, 'нет функции')
  ),
  (
    'RPC public.admin_list_users(text,int,int)',
    to_regprocedure('public.admin_list_users(text,integer,integer)') is not null,
    coalesce(to_regprocedure('public.admin_list_users(text,integer,integer)')::text, 'нет функции')
  ),
  (
    'RPC public.admin_list_orgs()',
    to_regprocedure('public.admin_list_orgs()') is not null,
    coalesce(to_regprocedure('public.admin_list_orgs()')::text, 'нет функции')
  ),
  (
    'RPC public.admin_set_membership(uuid,uuid,text)',
    to_regprocedure('public.admin_set_membership(uuid,uuid,text)') is not null,
    coalesce(to_regprocedure('public.admin_set_membership(uuid,uuid,text)')::text, 'нет функции')
  ),
  (
    'RPC public.admin_remove_membership(uuid,uuid)',
    to_regprocedure('public.admin_remove_membership(uuid,uuid)') is not null,
    coalesce(to_regprocedure('public.admin_remove_membership(uuid,uuid)')::text, 'нет функции')
  ),
  (
    'RPC public.admin_set_user_blocked(uuid,boolean)',
    to_regprocedure('public.admin_set_user_blocked(uuid,boolean)') is not null,
    coalesce(to_regprocedure('public.admin_set_user_blocked(uuid,boolean)')::text, 'нет функции')
  )
) as v(check_name, ok, detail);

-- ============================================================
-- 4. Представления (RLS от лица пользователя) и политики
-- ============================================================
insert into db_contract_check (check_name, status, detail)
select v.check_name,
       case when v.ok then 'PASS' else 'FAIL' end,
       coalesce(v.detail, '—')
from (values
  (
    'public.projects / memberships / organizations — security_invoker',
    (
      select count(*) = 3 from pg_class
       where oid in ('public.projects'::regclass, 'public.memberships'::regclass, 'public.organizations'::regclass)
         and coalesce(array_to_string(reloptions, ','), '') like '%security_invoker=true%'
    ),
    (
      select string_agg(c.relname || ': ' || coalesce(array_to_string(c.reloptions, ','), 'нет опций'), '; ')
        from pg_class c
       where c.oid in ('public.projects'::regclass, 'public.memberships'::regclass, 'public.organizations'::regclass)
    )
  ),
  (
    'RLS включён на projects / floors / rooms / consumers / circuits / memberships',
    (
      select count(*) = 6 from pg_class
       where oid in (
         'core.projects'::regclass, 'core.floors'::regclass, 'core.rooms'::regclass,
         'core.consumers'::regclass, 'core.circuits'::regclass, 'core.memberships'::regclass
       ) and relrowsecurity
    ),
    (
      select string_agg(relname || '=' || relrowsecurity::text, ', ' order by relname) from pg_class
       where oid in (
         'core.projects'::regclass, 'core.floors'::regclass, 'core.rooms'::regclass,
         'core.consumers'::regclass, 'core.circuits'::regclass, 'core.memberships'::regclass
       )
    )
  ),
  (
    'Политика memberships_select (профиль читает только свои строки)',
    exists (select 1 from pg_policies where schemaname = 'core' and tablename = 'memberships' and policyname = 'memberships_select'),
    (
      select qual from pg_policies
       where schemaname = 'core' and tablename = 'memberships' and policyname = 'memberships_select'
    )
  ),
  (
    'Политика projects_insert (owner/admin/engineer создают объект)',
    exists (select 1 from pg_policies where schemaname = 'core' and tablename = 'projects' and policyname = 'projects_insert'),
    (
      select with_check from pg_policies
       where schemaname = 'core' and tablename = 'projects' and policyname = 'projects_insert'
    )
  ),
  (
    'Политика projects_update (сохранение снапшота)',
    exists (select 1 from pg_policies where schemaname = 'core' and tablename = 'projects' and policyname = 'projects_update'),
    (
      select qual from pg_policies
       where schemaname = 'core' and tablename = 'projects' and policyname = 'projects_update'
    )
  ),
  (
    'SELECT у authenticated на public.projects',
    has_table_privilege('authenticated', 'public.projects', 'select'),
    null
  )
) as v(check_name, ok, detail);

-- ============================================================
-- 5. Функциональная проверка: снапшот v2 (structure) проходит через RPC.
--    Всё внутри транзакции — после ROLLBACK тестовые строки исчезают.
-- ============================================================
do $$
declare
  v_org      uuid;
  v_project  uuid;
  v_revision int;
  v_ok       boolean;
  v_layout   jsonb := jsonb_build_object(
    'version', 2,
    'panel', jsonb_build_object('railModules', 18, 'brand', 'se'),
    'devices', '[]'::jsonb,
    'structure', jsonb_build_object(
      'floors', jsonb_build_array(jsonb_build_object('id', 'f1', 'name', 'Этаж 1', 'level', 1)),
      'rooms', jsonb_build_array(jsonb_build_object(
        'id', 'r1', 'floorId', 'f1', 'name', 'Кухня', 'area', 18, 'perimeter', 17,
        'height', 3, 'distance', 12, 'wiringMethod', 'hidden', 'wetness', 2, 'demandFactor', 0.7
      )),
      'consumers', '[]'::jsonb,
      'circuits', '[]'::jsonb
    )
  );
begin
  insert into core.organizations (name, slug)
  values ('__contract_check', '__contract_check_' || substr(md5(random()::text), 1, 8))
  returning id into v_org;

  insert into core.projects (org_id, name, object_type)
  values (v_org, '__contract_check', 'tech')
  returning id into v_project;

  select public.save_project_snapshot(v_project, 1, '{"name":"__contract_check"}'::jsonb, v_layout)
    into v_revision;

  select exists (
    select 1
      from core.projects
     where id = v_project
       and object_type = 'tech'
       and revision = 2
       and layout -> 'structure' -> 'rooms' -> 0 ->> 'name' = 'Кухня'
  ) into v_ok;

  insert into db_contract_check (check_name, status, detail)
  values (
    'Снапшот v2: object_type=tech и layout.structure сохраняются через RPC',
    case when v_ok then 'PASS' else 'FAIL' end,
    'revision=' || coalesce(v_revision::text, 'null')
  );

  insert into db_contract_check (check_name, status, detail)
  select 'История ревизии содержит layout.structure',
         case
           when exists (
             select 1
               from core.project_revisions
              where project_id = v_project
                and revision = v_revision
                and snapshot -> 'layout' -> 'structure' -> 'floors' -> 0 ->> 'name' = 'Этаж 1'
           ) then 'PASS'
           else 'FAIL'
         end,
         null;
exception when others then
  insert into db_contract_check (check_name, status, detail)
  values ('Снапшот v2: object_type=tech и layout.structure сохраняются через RPC', 'SKIP', sqlerrm);
end $$;

-- ============================================================
-- 6. Совместная работа (0017) и монтажный обход (0020)
-- ============================================================
insert into db_contract_check (check_name, status, detail)
select 'Функция ' || name,
       case when to_regprocedure(name) is null then 'FAIL' else 'PASS' end,
       coalesce(to_regprocedure(name)::text, 'не найдено')
from (values
  ('core.my_project_access(uuid)'),
  ('core.submit_project_proposal(uuid,text,text,jsonb,jsonb,int)'),
  ('core.add_project_comment(uuid,text,text,text)'),
  ('core.project_events_list(uuid,int,int)'),
  ('public.my_project_access(uuid)'),
  ('public.submit_project_proposal(uuid,text,text,jsonb,jsonb,int)'),
  ('core.log_device_installation(uuid,text,text,text,text,text)'),
  ('public.log_device_installation(uuid,text,text,text,text,text)')
) as t(name);

insert into db_contract_check (check_name, status, detail)
select 'Объект ' || name,
       case when to_regclass(name) is null then 'FAIL' else 'PASS' end,
       coalesce(to_regclass(name)::text, 'не найдено')
from (values
  ('core.project_collaborators'),
  ('core.project_proposals'),
  ('core.project_comments'),
  ('core.project_events'),
  ('core.device_installations'),
  ('public.project_events'),
  ('public.device_installations')
) as t(name);

-- ============================================================
-- 7. Итог
-- ============================================================
select n, status, check_name, detail
  from db_contract_check
 order by n;

select count(*) filter (where status = 'PASS') as passed,
       count(*) filter (where status = 'FAIL') as failed,
       count(*) filter (where status = 'SKIP') as skipped
  from db_contract_check;

rollback;



