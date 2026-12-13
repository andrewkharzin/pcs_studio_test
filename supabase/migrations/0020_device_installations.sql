-- 0020: маркировка аппаратов и «монтажный обход» (as-built).
-- 1) core.device_installations — состояние монтажа по аппарату (tag проекта).
-- 2) RPC фиксируют скан/статус/фото и пишут событие в core.project_events.
-- 3) Публичный API-слой: view + обёртки RPC, RLS и realtime.

-- 1. Перечисление и таблица ----------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type where typname = 'device_install_status' and typnamespace = 'core'::regnamespace) then
    create type core.device_install_status as enum ('pending', 'installed', 'verified', 'issue');
  end if;
end;
$$;

comment on type core.device_install_status is
  'Состояние монтажа аппарата: pending → installed → verified, issue — замечание';

create table if not exists core.device_installations (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null,
  org_id      uuid not null references core.organizations (id) on delete cascade,
  device_tag  text not null check (length(device_tag) between 1 and 24),
  device_id   text,
  status      core.device_install_status not null default 'pending',
  note        text check (length(note) <= 1000),
  photo_path  text,
  checked_by  uuid references auth.users (id) on delete set null,
  checked_at  timestamptz not null default now(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (project_id, device_tag),
  foreign key (project_id, org_id) references core.projects (id, org_id) on delete cascade
);

create index if not exists device_installations_project_idx
  on core.device_installations (project_id, updated_at desc);

comment on table core.device_installations is
  'Результаты монтажного обхода: что уже смонтировано/проверено по каждому аппарату';
comment on column core.device_installations.device_tag is
  'Обозначение аппарата в проекте (QF1, KM1 …) — стабильно между ревизиями';
comment on column core.device_installations.photo_path is
  'Путь фото в бакете project-photos (закрытый, доступ через политики Storage)';

-- 2. RPC: зафиксировать статус монтажа ----------------------------------------
create or replace function core.log_device_installation(
  p_project    uuid,
  p_device_tag text,
  p_status     text default 'installed',
  p_note       text default null,
  p_photo_path text default null,
  p_device_id  text default null
)
returns core.device_installations
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_org_id uuid;
  v_tag    text := upper(trim(coalesce(p_device_tag, '')));
  v_status core.device_install_status;
  v_row    core.device_installations;
  v_kind   text;
  v_tone   text;
begin
  if not core.can_comment_project(p_project) then
    raise exception 'no rights to track installation in project %', p_project using errcode = '42501';
  end if;

  if length(v_tag) = 0 then
    raise exception 'device tag is required' using errcode = '22023';
  end if;

  if p_status is null or p_status not in ('pending', 'installed', 'verified', 'issue') then
    v_status := 'installed';
  else
    v_status := p_status::core.device_install_status;
  end if;

  select p.org_id into v_org_id from core.projects p where p.id = p_project;
  if not found then
    raise exception 'project % not found', p_project using errcode = 'P0002';
  end if;

  insert into core.device_installations (
    project_id, org_id, device_tag, device_id, status, note, photo_path, checked_by, checked_at, updated_at
  )
  values (
    p_project, v_org_id, left(v_tag, 24),
    nullif(left(trim(coalesce(p_device_id, '')), 64), ''),
    v_status,
    nullif(left(trim(coalesce(p_note, '')), 1000), ''),
    nullif(left(trim(coalesce(p_photo_path, '')), 400), ''),
    auth.uid(), now(), now()
  )
  on conflict (project_id, device_tag) do update
    set status     = excluded.status,
        device_id  = coalesce(excluded.device_id, core.device_installations.device_id),
        note       = coalesce(excluded.note, core.device_installations.note),
        photo_path = coalesce(excluded.photo_path, core.device_installations.photo_path),
        checked_by = excluded.checked_by,
        checked_at = now(),
        updated_at = now()
  returning * into v_row;

  v_kind := case v_status
    when 'verified' then 'device.verified'
    when 'issue'    then 'device.issue'
    when 'pending'  then 'device.pending'
    else 'device.installed'
  end;
  v_tone := case v_status when 'issue' then 'warn' else 'ok' end;

  perform core.log_project_event(
    p_project,
    v_org_id,
    v_kind,
    v_tone,
    format('Аппарат %s: %s', v_row.device_tag, v_status),
    jsonb_build_object('device_tag', v_row.device_tag, 'status', v_row.status, 'photo', v_row.photo_path)
  );

  return v_row;
end;
$$;

comment on function core.log_device_installation(uuid, text, text, text, text, text) is
  'Фиксирует статус монтажа аппарата и пишет событие в журнал работ';

create or replace function core.device_installations_list(p_project uuid)
returns setof core.device_installations
language plpgsql
stable
security definer
set search_path = core, public
as $$
begin
  if not core.can_view_project(p_project) then
    raise exception 'no access to project %', p_project using errcode = '42501';
  end if;

  return query
  select d.*
  from core.device_installations d
  where d.project_id = p_project
  order by d.updated_at desc;
end;
$$;

comment on function core.device_installations_list(uuid) is
  'Состояния монтажа аппаратов проекта (для инспектора и протокола обхода)';

create or replace function core.reset_device_installation(p_project uuid, p_device_tag text)
returns void
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_org_id uuid;
  v_tag    text := upper(trim(coalesce(p_device_tag, '')));
begin
  if not core.can_comment_project(p_project) then
    raise exception 'no rights to reset installation in project %', p_project using errcode = '42501';
  end if;

  select p.org_id into v_org_id from core.projects p where p.id = p_project;
  if not found then
    raise exception 'project % not found', p_project using errcode = 'P0002';
  end if;

  delete from core.device_installations d
   where d.project_id = p_project and d.device_tag = v_tag;

  perform core.log_project_event(
    p_project, v_org_id, 'device.reset', 'info',
    format('Аппарат %s: отметка монтажа снята', v_tag),
    jsonb_build_object('device_tag', v_tag)
  );
end;
$$;

comment on function core.reset_device_installation(uuid, text) is
  'Снимает отметку монтажа аппарата и пишет событие в журнал';

-- 3. RLS ----------------------------------------------------------------------
alter table core.device_installations enable row level security;

drop policy if exists device_installations_select on core.device_installations;
create policy device_installations_select on core.device_installations
  for select to authenticated
  using (core.can_view_project(project_id));

grant select on core.device_installations to authenticated;
grant all on core.device_installations to service_role;

-- 4. Публичный API-слой -------------------------------------------------------
create or replace view public.device_installations
  with (security_invoker = true) as select * from core.device_installations;

grant select on public.device_installations to authenticated;

comment on view public.device_installations is
  'API-представление состояния монтажа аппаратов (as-built обход)';

create or replace function public.log_device_installation(
  p_project    uuid,
  p_device_tag text,
  p_status     text default 'installed',
  p_note       text default null,
  p_photo_path text default null,
  p_device_id  text default null
)
returns core.device_installations
language sql security invoker set search_path = public, core
as $$ select core.log_device_installation(p_project, p_device_tag, p_status, p_note, p_photo_path, p_device_id); $$;

create or replace function public.device_installations_list(p_project uuid)
returns setof core.device_installations
language sql stable security invoker set search_path = public, core
as $$ select * from core.device_installations_list(p_project); $$;

create or replace function public.reset_device_installation(p_project uuid, p_device_tag text)
returns void
language sql security invoker set search_path = public, core
as $$ select core.reset_device_installation(p_project, p_device_tag); $$;

grant execute on function
  core.log_device_installation(uuid, text, text, text, text, text),
  core.device_installations_list(uuid),
  core.reset_device_installation(uuid, text)
to authenticated;

grant execute on function
  public.log_device_installation(uuid, text, text, text, text, text),
  public.device_installations_list(uuid),
  public.reset_device_installation(uuid, text)
to authenticated;

revoke execute on function
  public.log_device_installation(uuid, text, text, text, text, text),
  public.device_installations_list(uuid),
  public.reset_device_installation(uuid, text)
from public, anon;

-- 5. Realtime -----------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  begin
    execute 'alter publication supabase_realtime add table core.device_installations';
  exception when duplicate_object then
    null;
  end;
end;
$$;

notify pgrst, 'reload schema';
