-- 0017: совместная работа над проектом.
-- 1) Приглашённые участники с ролями: просмотр / правки (через утверждение) / монтаж.
-- 2) Предложенные правки: снапшот конфигурации, применяется администратором,
--    предыдущее состояние сохраняется для откатa.
-- 3) Комментарии и фото монтажников (диалог с инженером).
-- 4) core.project_events — «умный» журнал работ, часть проектной документации.
-- 5) Realtime-публикация для SDVV и взаимодействия, бакет project-photos.

-- 1. Перечисления -------------------------------------------------------------
-- Идемпотентно: повторный прогон миграции не падает на существующих типах.
do $$
begin
  if not exists (select 1 from pg_type where typname = 'project_role' and typnamespace = 'core'::regnamespace) then
    create type core.project_role as enum ('viewer', 'editor', 'installer');
  end if;
  if not exists (select 1 from pg_type where typname = 'proposal_status' and typnamespace = 'core'::regnamespace) then
    create type core.proposal_status as enum ('pending', 'approved', 'rejected', 'rolled_back');
  end if;
end;
$$;

comment on type core.project_role is
  'Роль приглашённого: viewer — только просмотр, editor — правки с утверждением, '
  'installer — просмотр + комментарии и фото монтажа';
comment on type core.proposal_status is
  'Статус предложенной правки: pending → approved/rejected, approved → rolled_back';

-- 2. Таблицы ------------------------------------------------------------------
create table if not exists core.project_collaborators (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null,
  org_id      uuid not null references core.organizations (id) on delete cascade,
  email       extensions.citext not null,
  user_id     uuid references auth.users (id) on delete set null,
  role        core.project_role not null default 'viewer',
  status      text not null default 'invited'
              check (status in ('invited', 'active', 'revoked')),
  invited_by  uuid references auth.users (id) on delete set null,
  invited_at  timestamptz not null default now(),
  accepted_at timestamptz,
  unique (project_id, email),
  unique (id, project_id),
  foreign key (project_id, org_id) references core.projects (id, org_id) on delete cascade
);

create index if not exists project_collaborators_user_idx
  on core.project_collaborators (user_id)
  where status = 'active';

comment on table core.project_collaborators is
  'Приглашённые в проект участники и их проектные роли (независимо от роли в организации)';
comment on column core.project_collaborators.email is
  'Почта приглашённого: по ней приглашение «подхватывается» при входе (claim_project_invites)';
comment on column core.project_collaborators.user_id is
  'Заполняется, когда приглашённый вошёл в сервис — тогда действуют RLS-политики проекта';

create table if not exists core.project_proposals (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null,
  org_id           uuid not null references core.organizations (id) on delete cascade,
  title            text not null check (length(title) between 1 and 160),
  summary          text not null default '' check (length(summary) <= 2000),
  base_revision    int  not null check (base_revision > 0),
  params           jsonb,
  layout           jsonb not null,
  status           core.proposal_status not null default 'pending',
  author           uuid references auth.users (id) on delete set null,
  author_email     text,
  reviewed_by      uuid references auth.users (id) on delete set null,
  reviewed_at      timestamptz,
  review_note      text,
  applied_revision int,
  snapshot_before  jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (project_id, org_id) references core.projects (id, org_id) on delete cascade
);

create index if not exists project_proposals_project_idx
  on core.project_proposals (project_id, created_at desc);
create index if not exists project_proposals_pending_idx
  on core.project_proposals (project_id)
  where status = 'pending';

comment on table core.project_proposals is
  'Предложенные правки: полный снапшот params/layout ждёт утверждения администратора';
comment on column core.project_proposals.layout is 'Предлагаемый projects.layout (снапшот дизайнера)';
comment on column core.project_proposals.snapshot_before is
  'Состояние проекта до утверждения — источник откатa (rollback_project_proposal)';
comment on column core.project_proposals.base_revision is
  'Ревизия, от которой готовилась правка: видно, устарела ли она';

create table if not exists core.project_comments (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null,
  org_id       uuid not null references core.organizations (id) on delete cascade,
  author       uuid references auth.users (id) on delete set null,
  author_email text,
  author_role  text,
  body         text not null check (length(body) between 1 and 4000),
  device_tag   text,
  photo_path   text,
  resolved     boolean not null default false,
  created_at   timestamptz not null default now(),
  foreign key (project_id, org_id) references core.projects (id, org_id) on delete cascade
);

create index if not exists project_comments_project_idx
  on core.project_comments (project_id, created_at desc);

comment on table core.project_comments is
  'Диалог по монтажу: комментарии инженера и монтажников, фото работ (Storage)';
comment on column core.project_comments.device_tag is
  'Аппарат, к которому относится замечание (QF1, QD2, …) — связь со щитом и SDVV';
comment on column core.project_comments.photo_path is
  'Путь в бакете project-photos: <project_id>/<uuid>-<имя файла>';

create table if not exists core.project_events (
  id          bigserial primary key,
  project_id  uuid not null references core.projects (id) on delete cascade,
  org_id      uuid not null references core.organizations (id) on delete cascade,
  kind        text not null check (length(kind) between 3 and 64),
  severity    text not null default 'info' check (severity in ('info', 'ok', 'warn', 'err')),
  message     text not null check (length(message) between 1 and 500),
  actor       uuid,
  actor_email text,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists project_events_project_idx
  on core.project_events (project_id, created_at desc);

comment on table core.project_events is
  'Умный журнал работ по проекту: приглашения, правки, утверждения, комментарии, ревизии. '
  'Позже входит в проектную документацию (печать из раздела «Журнал»)';
comment on column core.project_events.kind is
  'Машиночитаемый тип: project.saved, proposal.submitted, proposal.approved, comment.added, …';

-- 3. Проверки доступа ---------------------------------------------------------
-- Все функции — SECURITY DEFINER: читают memberships/collaborators в обход RLS,
-- поэтому политики не рекурсируют и остаются дешёвыми.

create or replace function core.safe_uuid(p_value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_value::uuid;
exception when others then
  return null;
end;
$$;

comment on function core.safe_uuid(text) is
  'Безопасное приведение текста к uuid (null вместо ошибки) — для политик Storage';

create or replace function core.project_collaborator_role(p_project uuid)
returns text
language sql
stable
security definer
set search_path = core, public
as $$
  select c.role::text
  from core.project_collaborators c
  where c.project_id = p_project
    and c.user_id = auth.uid()
    and c.status = 'active'
  limit 1;
$$;

comment on function core.project_collaborator_role(uuid) is
  'Проектная роль текущего пользователя как приглашённого (viewer/editor/installer)';

create or replace function core.is_project_collaborator(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = core, public
as $$
  select exists (
    select 1
    from core.project_collaborators c
    where c.project_id = p_project
      and c.user_id = auth.uid()
      and c.status = 'active'
  );
$$;

create or replace function core.project_role_of(p_project uuid)
returns text
language sql
stable
security definer
set search_path = core, public
as $$
  with proj as (
    select p.org_id from core.projects p where p.id = p_project
  ), member as (
    select m.role::text as role
    from core.memberships m
    join proj on proj.org_id = m.org_id
    where m.user_id = auth.uid()
    limit 1
  )
  select case
    when (select role from member) in ('owner', 'admin') then 'admin'
    when (select role from member) = 'engineer' then 'engineer'
    when (select role from member) = 'viewer' then coalesce(core.project_collaborator_role(p_project), 'viewer')
    else core.project_collaborator_role(p_project)
  end;
$$;

comment on function core.project_role_of(uuid) is
  'Действующая роль пользователя в проекте: admin/engineer (организация) или роль приглашённого';

create or replace function core.can_view_project(p_project uuid)
returns boolean language sql stable security definer set search_path = core, public
as $$ select core.project_role_of(p_project) is not null; $$;

create or replace function core.can_write_project(p_project uuid)
returns boolean language sql stable security definer set search_path = core, public
as $$ select coalesce(core.project_role_of(p_project) in ('admin', 'engineer'), false); $$;

create or replace function core.can_propose_project(p_project uuid)
returns boolean language sql stable security definer set search_path = core, public
as $$ select coalesce(core.project_role_of(p_project) in ('admin', 'engineer', 'editor'), false); $$;

create or replace function core.can_approve_project(p_project uuid)
returns boolean language sql stable security definer set search_path = core, public
as $$ select coalesce(core.project_role_of(p_project) = 'admin', false); $$;

create or replace function core.can_comment_project(p_project uuid)
returns boolean language sql stable security definer set search_path = core, public
as $$ select coalesce(core.project_role_of(p_project) in ('admin', 'engineer', 'editor', 'installer'), false); $$;

comment on function core.can_view_project(uuid) is 'Виден ли проект текущему пользователю (участник организации или приглашённый)';
comment on function core.can_write_project(uuid) is 'Прямая запись снапшота: owner/admin/engineer организации';
comment on function core.can_propose_project(uuid) is 'Может предложить правку: инженер или приглашённый редактор';
comment on function core.can_approve_project(uuid) is 'Может утвердить/отклонить правку: owner/admin организации';
comment on function core.can_comment_project(uuid) is 'Может комментировать монтаж: все, кроме роли «только просмотр»';

-- 4. Права и роль в проекте для клиента --------------------------------------
create or replace function core.my_project_access(p_project uuid)
returns table (
  can_view     boolean,
  can_write    boolean,
  can_propose  boolean,
  can_approve  boolean,
  can_comment  boolean,
  project_role text,
  org_role     text,
  revision     int
)
language plpgsql
stable
security definer
set search_path = core, public
as $$
declare
  v_org_id  uuid;
  v_rev     int;
  v_org     text;
  v_project text;
begin
  select p.org_id, p.revision into v_org_id, v_rev
  from core.projects p
  where p.id = p_project and p.deleted_at is null;

  if not found then
    return;
  end if;

  select m.role::text into v_org
  from core.memberships m
  where m.org_id = v_org_id and m.user_id = auth.uid()
  limit 1;

  v_project := core.project_collaborator_role(p_project);

  can_view := coalesce((v_org is not null) or (v_project is not null), false);
  can_write := coalesce(v_org in ('owner', 'admin', 'engineer'), false);
  can_approve := coalesce(v_org in ('owner', 'admin'), false);
  can_propose := can_write or v_project = 'editor';
  can_comment := can_write or coalesce(v_project in ('editor', 'installer'), false);
  project_role := case
    when v_org in ('owner', 'admin') then 'admin'
    when v_org = 'engineer' then 'engineer'
    when v_org = 'viewer' then coalesce(v_project, 'viewer')
    else v_project
  end;
  org_role := v_org;
  revision := v_rev;
  return next;
end;
$$;

comment on function core.my_project_access(uuid) is
  'Права текущего пользователя в проекте: что можно смотреть, править, предлагать, утверждать и комментировать';

-- Приглашение «подхватывается» при входе: почта из JWT → user_id + status active
create or replace function core.claim_project_invites()
returns int
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_user  uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_count int;
begin
  if v_user is null or v_email = '' then
    return 0;
  end if;

  with claimed as (
    update core.project_collaborators c
       set user_id = v_user,
           status = 'active',
           accepted_at = coalesce(c.accepted_at, now())
     where lower(c.email::text) = v_email
       and c.status = 'invited'
       and (c.user_id is null or c.user_id = v_user)
    returning c.project_id, c.org_id, c.role
  ), logged as (
    insert into core.project_events (project_id, org_id, kind, severity, message, actor, actor_email, payload)
    select project_id, org_id, 'collaborator.joined', 'ok',
           'Участник присоединился к проекту: ' || v_email,
           v_user, v_email, jsonb_build_object('role', role)
    from claimed
    returning 1
  )
  select count(*) into v_count from claimed;

  return coalesce(v_count, 0);
end;
$$;

comment on function core.claim_project_invites() is
  'Связывает приглашения по email с текущим пользователем (вызывается клиентом после входа)';

-- 5. Участники проекта --------------------------------------------------------
create or replace function core.invite_project_collaborator(
  p_project uuid,
  p_email   text,
  p_role    text
)
returns uuid
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_org_id uuid;
  v_email  text := lower(trim(coalesce(p_email, '')));
  v_role   core.project_role;
  v_id     uuid;
begin
  if not core.can_approve_project(p_project) then
    raise exception 'only project admin can invite collaborators' using errcode = '42501';
  end if;

  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'invalid email %', p_email using errcode = '22023';
  end if;

  begin
    v_role := p_role::core.project_role;
  exception when invalid_text_representation then
    raise exception 'unknown project role %', p_role using errcode = '22023';
  end;

  select p.org_id into v_org_id from core.projects p where p.id = p_project;
  if not found then
    raise exception 'project % not found', p_project using errcode = 'P0002';
  end if;

  insert into core.project_collaborators (project_id, org_id, email, role, invited_by)
  values (p_project, v_org_id, v_email, v_role, auth.uid())
  on conflict (project_id, email) do update
    set role       = excluded.role,
        status     = case when core.project_collaborators.status = 'revoked' then 'invited'
                          else core.project_collaborators.status end,
        invited_by = coalesce(core.project_collaborators.invited_by, excluded.invited_by)
  returning id into v_id;

  return v_id;
end;
$$;

comment on function core.invite_project_collaborator(uuid, text, text) is
  'Приглашает участника в проект с ролью viewer/editor/installer (повторный вызов меняет роль)';

create or replace function core.set_project_collaborator_role(
  p_collaborator uuid,
  p_role         text
)
returns void
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_project uuid;
  v_role    core.project_role;
begin
  select c.project_id into v_project
  from core.project_collaborators c
  where c.id = p_collaborator;

  if not found then
    raise exception 'collaborator % not found', p_collaborator using errcode = 'P0002';
  end if;

  if not core.can_approve_project(v_project) then
    raise exception 'only project admin can change roles' using errcode = '42501';
  end if;

  begin
    v_role := p_role::core.project_role;
  exception when invalid_text_representation then
    raise exception 'unknown project role %', p_role using errcode = '22023';
  end;

  update core.project_collaborators c
     set role = v_role
   where c.id = p_collaborator;
end;
$$;

create or replace function core.revoke_project_collaborator(p_collaborator uuid)
returns void
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_project uuid;
begin
  select c.project_id into v_project
  from core.project_collaborators c
  where c.id = p_collaborator;

  if not found then
    raise exception 'collaborator % not found', p_collaborator using errcode = 'P0002';
  end if;

  if not core.can_approve_project(v_project) then
    raise exception 'only project admin can revoke access' using errcode = '42501';
  end if;

  update core.project_collaborators c
     set status = 'revoked'
   where c.id = p_collaborator;
end;
$$;

comment on function core.revoke_project_collaborator(uuid) is
  'Отзывает доступ приглашённого (строка остаётся в журнале со статусом revoked)';

-- 6. Предложенные правки ------------------------------------------------------
create or replace function core.submit_project_proposal(
  p_project       uuid,
  p_title         text,
  p_summary       text,
  p_layout        jsonb,
  p_params        jsonb default null,
  p_base_revision int   default null
)
returns uuid
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_org_id uuid;
  v_rev    int;
  v_id     uuid;
begin
  if not core.can_propose_project(p_project) then
    raise exception 'no rights to propose changes in project %', p_project using errcode = '42501';
  end if;

  if p_layout is null then
    raise exception 'proposal layout is required' using errcode = '22023';
  end if;

  select p.org_id, p.revision into v_org_id, v_rev
  from core.projects p
  where p.id = p_project and p.deleted_at is null;

  if not found then
    raise exception 'project % not found', p_project using errcode = 'P0002';
  end if;

  insert into core.project_proposals (
    project_id, org_id, title, summary, base_revision, params, layout, author, author_email
  )
  values (
    p_project,
    v_org_id,
    left(coalesce(nullif(trim(p_title), ''), 'Предложенная правка'), 160),
    left(coalesce(p_summary, ''), 2000),
    coalesce(p_base_revision, v_rev),
    p_params,
    p_layout,
    auth.uid(),
    auth.jwt() ->> 'email'
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function core.submit_project_proposal(uuid, text, text, jsonb, jsonb, int) is
  'Сохраняет предложенную конфигурацию проекта (ожидает утверждения администратора)';

create or replace function core.approve_project_proposal(p_proposal uuid)
returns int
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_prop core.project_proposals;
  v_proj core.projects;
  v_rev  int;
begin
  select * into v_prop from core.project_proposals p where p.id = p_proposal for update;
  if not found then
    raise exception 'proposal % not found', p_proposal using errcode = 'P0002';
  end if;

  if not core.can_approve_project(v_prop.project_id) then
    raise exception 'only project admin can approve proposals' using errcode = '42501';
  end if;

  if v_prop.status <> 'pending' then
    raise exception 'proposal % is not pending (status %)', p_proposal, v_prop.status using errcode = '23514';
  end if;

  select * into v_proj from core.projects p where p.id = v_prop.project_id for update;
  if not found then
    raise exception 'project % not found', v_prop.project_id using errcode = 'P0002';
  end if;

  v_rev := v_proj.revision + 1;

  update core.project_proposals p
     set status           = 'approved',
         reviewed_by      = auth.uid(),
         reviewed_at      = now(),
         applied_revision = v_rev,
         snapshot_before  = jsonb_build_object(
           'params', v_proj.params,
           'layout', v_proj.layout,
           'revision', v_proj.revision
         ),
         updated_at       = now()
   where p.id = p_proposal;

  update core.projects p
     set params     = coalesce(v_prop.params, p.params),
         layout     = v_prop.layout,
         revision   = v_rev,
         updated_by = auth.uid()
   where p.id = v_prop.project_id;

  insert into core.project_revisions (project_id, org_id, revision, snapshot, author)
  values (
    v_prop.project_id,
    v_proj.org_id,
    v_rev,
    jsonb_build_object('params', coalesce(v_prop.params, v_proj.params), 'layout', v_prop.layout),
    auth.uid()
  );

  return v_rev;
end;
$$;

comment on function core.approve_project_proposal(uuid) is
  'Утверждает правку: применяет снапшот к проекту, поднимает ревизию, запоминает состояние до правки';

create or replace function core.reject_project_proposal(p_proposal uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_prop core.project_proposals;
begin
  select * into v_prop from core.project_proposals p where p.id = p_proposal for update;
  if not found then
    raise exception 'proposal % not found', p_proposal using errcode = 'P0002';
  end if;

  if not core.can_approve_project(v_prop.project_id) then
    raise exception 'only project admin can reject proposals' using errcode = '42501';
  end if;

  if v_prop.status <> 'pending' then
    raise exception 'proposal % is not pending (status %)', p_proposal, v_prop.status using errcode = '23514';
  end if;

  update core.project_proposals p
     set status      = 'rejected',
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         review_note = left(coalesce(p_note, ''), 2000),
         updated_at  = now()
   where p.id = p_proposal;
end;
$$;

create or replace function core.rollback_project_proposal(p_proposal uuid)
returns int
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_prop core.project_proposals;
  v_proj core.projects;
  v_rev  int;
  v_params jsonb;
  v_layout jsonb;
begin
  select * into v_prop from core.project_proposals p where p.id = p_proposal for update;
  if not found then
    raise exception 'proposal % not found', p_proposal using errcode = 'P0002';
  end if;

  if not core.can_approve_project(v_prop.project_id) then
    raise exception 'only project admin can roll back proposals' using errcode = '42501';
  end if;

  if v_prop.status <> 'approved' or v_prop.snapshot_before is null then
    raise exception 'proposal % has no approved snapshot to roll back', p_proposal using errcode = '23514';
  end if;

  select * into v_proj from core.projects p where p.id = v_prop.project_id for update;
  if not found then
    raise exception 'project % not found', v_prop.project_id using errcode = 'P0002';
  end if;

  v_params := v_prop.snapshot_before -> 'params';
  v_layout := v_prop.snapshot_before -> 'layout';
  v_rev := v_proj.revision + 1;

  update core.projects p
     set params     = coalesce(v_params, p.params),
         layout     = coalesce(v_layout, p.layout),
         revision   = v_rev,
         updated_by = auth.uid()
   where p.id = v_prop.project_id;

  insert into core.project_revisions (project_id, org_id, revision, snapshot, author)
  values (
    v_prop.project_id,
    v_proj.org_id,
    v_rev,
    jsonb_build_object('params', coalesce(v_params, v_proj.params), 'layout', coalesce(v_layout, v_proj.layout)),
    auth.uid()
  );

  update core.project_proposals p
     set status = 'rolled_back', updated_at = now()
   where p.id = p_proposal;

  return v_rev;
end;
$$;

comment on function core.rollback_project_proposal(uuid) is
  'Откат утверждённой правки к состоянию, сохранённому перед утверждением';

-- 7. Диалог с монтажниками ----------------------------------------------------
create or replace function core.add_project_comment(
  p_project    uuid,
  p_body       text,
  p_device_tag text default null,
  p_photo_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_org_id uuid;
  v_id     uuid;
  v_body   text := trim(coalesce(p_body, ''));
begin
  if not core.can_comment_project(p_project) then
    raise exception 'no rights to comment project %', p_project using errcode = '42501';
  end if;

  if length(v_body) = 0 then
    raise exception 'comment body is required' using errcode = '22023';
  end if;

  select p.org_id into v_org_id from core.projects p where p.id = p_project;
  if not found then
    raise exception 'project % not found', p_project using errcode = 'P0002';
  end if;

  insert into core.project_comments (
    project_id, org_id, author, author_email, author_role, body, device_tag, photo_path
  )
  values (
    p_project,
    v_org_id,
    auth.uid(),
    auth.jwt() ->> 'email',
    core.project_role_of(p_project),
    left(v_body, 4000),
    nullif(left(trim(coalesce(p_device_tag, '')), 24), ''),
    nullif(left(trim(coalesce(p_photo_path, '')), 400), '')
  )
  returning id into v_id;

  return v_id;
end;
$$;

comment on function core.add_project_comment(uuid, text, text, text) is
  'Добавляет комментарий монтажа (с опциональным аппаратом и фото из Storage)';

create or replace function core.set_project_comment_resolved(p_comment uuid, p_resolved boolean)
returns void
language plpgsql
security definer
set search_path = core, public
as $$
declare
  v_project uuid;
begin
  select c.project_id into v_project from core.project_comments c where c.id = p_comment;
  if not found then
    raise exception 'comment % not found', p_comment using errcode = 'P0002';
  end if;

  if not core.can_comment_project(v_project) then
    raise exception 'no rights to resolve comments in project %', v_project using errcode = '42501';
  end if;

  update core.project_comments c
     set resolved = coalesce(p_resolved, true)
   where c.id = p_comment;
end;
$$;

-- 8. Журнал работ -------------------------------------------------------------
create or replace function core.log_project_event(
  p_project  uuid,
  p_org      uuid,
  p_kind     text,
  p_severity text,
  p_message  text,
  p_payload  jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = core, public
as $$
begin
  insert into core.project_events (project_id, org_id, kind, severity, message, actor, actor_email, payload)
  values (
    p_project, p_org, p_kind,
    case when p_severity in ('info', 'ok', 'warn', 'err') then p_severity else 'info' end,
    left(p_message, 500), auth.uid(), auth.jwt() ->> 'email', coalesce(p_payload, '{}'::jsonb)
  );
end;
$$;

comment on function core.log_project_event(uuid, uuid, text, text, text, jsonb) is
  'Пишет событие в журнал работ проекта (используется триггерами и RPC)';

create or replace function core.project_events_list(
  p_project uuid,
  p_limit   int default 100,
  p_offset  int default 0
)
returns setof core.project_events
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
  select e.*
  from core.project_events e
  where e.project_id = p_project
  order by e.created_at desc, e.id desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

comment on function core.project_events_list(uuid, int, int) is
  'Журнал работ проекта по убыванию времени (для раздела «Журнал» и документов)';

-- 9. Триггеры журнала: события пишутся автоматически --------------------------
create or replace function core.trg_proposals_log()
returns trigger
language plpgsql
security definer
set search_path = core, public
as $$
begin
  if tg_op = 'INSERT' then
    perform core.log_project_event(
      new.project_id, new.org_id, 'proposal.submitted', 'warn',
      'Предложена правка: ' || new.title,
      jsonb_build_object('proposal_id', new.id, 'author', new.author_email, 'base_revision', new.base_revision)
    );
    return new;
  end if;

  if new.status is distinct from old.status then
    perform core.log_project_event(
      new.project_id, new.org_id, 'proposal.' || new.status::text,
      case new.status
        when 'approved' then 'ok'
        when 'rejected' then 'warn'
        when 'rolled_back' then 'err'
        else 'info'
      end,
      'Правка «' || new.title || '» → ' || new.status::text,
      jsonb_build_object(
        'proposal_id', new.id,
        'applied_revision', new.applied_revision,
        'note', new.review_note,
        'author', new.author_email
      )
    );
  end if;

  return new;
end;
$$;

drop trigger if exists project_proposals_log on core.project_proposals;
create trigger project_proposals_log
after insert or update on core.project_proposals
for each row execute function core.trg_proposals_log();

create or replace function core.trg_comments_log()
returns trigger
language plpgsql
security definer
set search_path = core, public
as $$
begin
  perform core.log_project_event(
    new.project_id, new.org_id, 'comment.added', 'info',
    case
      when new.device_tag is not null then 'Комментарий монтажа по ' || new.device_tag || ': ' || left(new.body, 160)
      else 'Комментарий монтажа: ' || left(new.body, 160)
    end,
    jsonb_build_object(
      'comment_id', new.id,
      'author', new.author_email,
      'role', new.author_role,
      'device_tag', new.device_tag,
      'has_photo', new.photo_path is not null
    )
  );
  return new;
end;
$$;

drop trigger if exists project_comments_log on core.project_comments;
create trigger project_comments_log
after insert on core.project_comments
for each row execute function core.trg_comments_log();

create or replace function core.trg_collaborators_log()
returns trigger
language plpgsql
security definer
set search_path = core, public
as $$
begin
  if tg_op = 'INSERT' then
    perform core.log_project_event(
      new.project_id, new.org_id, 'collaborator.invited', 'info',
      'Приглашён участник ' || new.email::text || ' (роль ' || new.role::text || ')',
      jsonb_build_object('collaborator_id', new.id, 'email', new.email::text, 'role', new.role::text)
    );
    return new;
  end if;

  if new.role is distinct from old.role then
    perform core.log_project_event(
      new.project_id, new.org_id, 'collaborator.role_changed', 'warn',
      'Роль участника ' || new.email::text || ': ' || old.role::text || ' → ' || new.role::text,
      jsonb_build_object('collaborator_id', new.id, 'email', new.email::text, 'role', new.role::text)
    );
  end if;

  if new.status is distinct from old.status and new.status = 'revoked' then
    perform core.log_project_event(
      new.project_id, new.org_id, 'collaborator.revoked', 'err',
      'Отозван доступ участника ' || new.email::text,
      jsonb_build_object('collaborator_id', new.id, 'email', new.email::text)
    );
  end if;

  return new;
end;
$$;

drop trigger if exists project_collaborators_log on core.project_collaborators;
create trigger project_collaborators_log
after insert or update on core.project_collaborators
for each row execute function core.trg_collaborators_log();

create or replace function core.trg_project_snapshot_log()
returns trigger
language plpgsql
security definer
set search_path = core, public
as $$
begin
  perform core.log_project_event(
    new.id, new.org_id, 'project.saved', 'info',
    'Сохранён снимок проекта · ревизия ' || new.revision::text,
    jsonb_build_object('revision', new.revision, 'previous_revision', old.revision)
  );
  return new;
end;
$$;

drop trigger if exists projects_snapshot_log on core.projects;
create trigger projects_snapshot_log
after update on core.projects
for each row
when (new.revision is distinct from old.revision)
execute function core.trg_project_snapshot_log();

-- 10. RLS --------------------------------------------------------------------
alter table core.project_collaborators enable row level security;
alter table core.project_proposals    enable row level security;
alter table core.project_comments     enable row level security;
alter table core.project_events       enable row level security;

-- Приглашённый видит проект так же, как участник организации
drop policy if exists projects_select_collaborator on core.projects;
create policy projects_select_collaborator on core.projects
  for select to authenticated
  using (deleted_at is null and core.is_project_collaborator(id));

drop policy if exists project_revisions_select_collaborator on core.project_revisions;
create policy project_revisions_select_collaborator on core.project_revisions
  for select to authenticated
  using (core.can_view_project(project_id));

drop policy if exists project_collaborators_select on core.project_collaborators;
create policy project_collaborators_select on core.project_collaborators
  for select to authenticated
  using (
    core.can_view_project(project_id)
    or (status = 'invited' and lower(email::text) = lower(coalesce(auth.jwt() ->> 'email', '')))
  );

drop policy if exists project_proposals_select on core.project_proposals;
create policy project_proposals_select on core.project_proposals
  for select to authenticated
  using (core.can_view_project(project_id));

drop policy if exists project_comments_select on core.project_comments;
create policy project_comments_select on core.project_comments
  for select to authenticated
  using (core.can_view_project(project_id));

drop policy if exists project_events_select on core.project_events;
create policy project_events_select on core.project_events
  for select to authenticated
  using (core.can_view_project(project_id));

-- Запись — только через SECURITY DEFINER RPC ниже: клиент не может подделать
-- автора, статус правки или org_id.
grant select on
  core.project_collaborators,
  core.project_proposals,
  core.project_comments,
  core.project_events
to authenticated;

grant all on
  core.project_collaborators,
  core.project_proposals,
  core.project_comments,
  core.project_events
to service_role;

-- 11. Публичный API-слой для PostgREST ---------------------------------------
create or replace view public.project_collaborators
  with (security_invoker = true) as select * from core.project_collaborators;

create or replace view public.project_proposals
  with (security_invoker = true) as select * from core.project_proposals;

create or replace view public.project_comments
  with (security_invoker = true) as select * from core.project_comments;

create or replace view public.project_events
  with (security_invoker = true) as select * from core.project_events;

grant select on
  public.project_collaborators,
  public.project_proposals,
  public.project_comments,
  public.project_events
to authenticated;

comment on view public.project_proposals is
  'API-представление предложенных правок: снапшот конфигурации и состояние согласования';
comment on view public.project_events is
  'API-представление журнала работ проекта (умный трекинг-лог)';

-- 12. Обёртки RPC в public (клиент не знает про схему core) -------------------
create or replace function public.claim_project_invites()
returns int
language sql security invoker set search_path = public, core
as $$ select core.claim_project_invites(); $$;

create or replace function public.my_project_access(p_project uuid)
returns table (
  can_view     boolean,
  can_write    boolean,
  can_propose  boolean,
  can_approve  boolean,
  can_comment  boolean,
  project_role text,
  org_role     text,
  revision     int
)
language sql stable security invoker set search_path = public, core
as $$
  select r.can_view, r.can_write, r.can_propose, r.can_approve, r.can_comment, r.project_role, r.org_role, r.revision
  from core.my_project_access(p_project) as r;
$$;

create or replace function public.invite_project_collaborator(p_project uuid, p_email text, p_role text)
returns uuid
language sql security invoker set search_path = public, core
as $$ select core.invite_project_collaborator(p_project, p_email, p_role); $$;

create or replace function public.set_project_collaborator_role(p_collaborator uuid, p_role text)
returns void
language sql security invoker set search_path = public, core
as $$ select core.set_project_collaborator_role(p_collaborator, p_role); $$;

create or replace function public.revoke_project_collaborator(p_collaborator uuid)
returns void
language sql security invoker set search_path = public, core
as $$ select core.revoke_project_collaborator(p_collaborator); $$;

create or replace function public.submit_project_proposal(
  p_project       uuid,
  p_title         text,
  p_layout        jsonb,
  p_summary       text  default '',
  p_params        jsonb default null,
  p_base_revision int   default null
)
returns uuid
language sql security invoker set search_path = public, core
as $$ select core.submit_project_proposal(p_project, p_title, p_summary, p_layout, p_params, p_base_revision); $$;

create or replace function public.approve_project_proposal(p_proposal uuid)
returns int
language sql security invoker set search_path = public, core
as $$ select core.approve_project_proposal(p_proposal); $$;

create or replace function public.reject_project_proposal(p_proposal uuid, p_note text default null)
returns void
language sql security invoker set search_path = public, core
as $$ select core.reject_project_proposal(p_proposal, p_note); $$;

create or replace function public.rollback_project_proposal(p_proposal uuid)
returns int
language sql security invoker set search_path = public, core
as $$ select core.rollback_project_proposal(p_proposal); $$;

create or replace function public.add_project_comment(
  p_project    uuid,
  p_body       text,
  p_device_tag text default null,
  p_photo_path text default null
)
returns uuid
language sql security invoker set search_path = public, core
as $$ select core.add_project_comment(p_project, p_body, p_device_tag, p_photo_path); $$;

create or replace function public.set_project_comment_resolved(p_comment uuid, p_resolved boolean default true)
returns void
language sql security invoker set search_path = public, core
as $$ select core.set_project_comment_resolved(p_comment, p_resolved); $$;

create or replace function public.project_events_list(p_project uuid, p_limit int default 100, p_offset int default 0)
returns setof core.project_events
language sql stable security invoker set search_path = public, core
as $$ select * from core.project_events_list(p_project, p_limit, p_offset); $$;

comment on function public.my_project_access(uuid) is
  'Права текущего пользователя в проекте (RLS-safe RPC для гейтинга интерфейса)';
comment on function public.submit_project_proposal(uuid, text, jsonb, text, jsonb, int) is
  'Предложить правку конфигурации — применяется администратором';
comment on function public.approve_project_proposal(uuid) is
  'Утвердить предложенную правку и запомнить предыдущее состояние для отката';

-- Обёртки — security invoker, поэтому права на core-функции нужны authenticated
grant execute on function
  core.safe_uuid(text),
  core.project_collaborator_role(uuid),
  core.is_project_collaborator(uuid),
  core.project_role_of(uuid),
  core.can_view_project(uuid),
  core.can_write_project(uuid),
  core.can_propose_project(uuid),
  core.can_approve_project(uuid),
  core.can_comment_project(uuid),
  core.my_project_access(uuid),
  core.claim_project_invites(),
  core.invite_project_collaborator(uuid, text, text),
  core.set_project_collaborator_role(uuid, text),
  core.revoke_project_collaborator(uuid),
  core.submit_project_proposal(uuid, text, text, jsonb, jsonb, int),
  core.approve_project_proposal(uuid),
  core.reject_project_proposal(uuid, text),
  core.rollback_project_proposal(uuid),
  core.add_project_comment(uuid, text, text, text),
  core.set_project_comment_resolved(uuid, boolean),
  core.project_events_list(uuid, int, int)
to authenticated;

grant execute on function
  public.claim_project_invites(),
  public.my_project_access(uuid),
  public.invite_project_collaborator(uuid, text, text),
  public.set_project_collaborator_role(uuid, text),
  public.revoke_project_collaborator(uuid),
  public.submit_project_proposal(uuid, text, jsonb, text, jsonb, int),
  public.approve_project_proposal(uuid),
  public.reject_project_proposal(uuid, text),
  public.rollback_project_proposal(uuid),
  public.add_project_comment(uuid, text, text, text),
  public.set_project_comment_resolved(uuid, boolean),
  public.project_events_list(uuid, int, int)
to authenticated;

-- По умолчанию EXECUTE есть у PUBLIC: снимаем, чтобы anon не видел поверхность
revoke execute on function
  public.my_project_access(uuid),
  public.invite_project_collaborator(uuid, text, text),
  public.set_project_collaborator_role(uuid, text),
  public.revoke_project_collaborator(uuid),
  public.submit_project_proposal(uuid, text, jsonb, text, jsonb, int),
  public.approve_project_proposal(uuid),
  public.reject_project_proposal(uuid, text),
  public.rollback_project_proposal(uuid),
  public.add_project_comment(uuid, text, text, text),
  public.set_project_comment_resolved(uuid, boolean),
  public.project_events_list(uuid, int, int)
from public, anon;

-- 13. Realtime: SDVV и взаимодействие по проекту ------------------------------
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;

  foreach t in array array[
    'core.projects',
    'core.project_collaborators',
    'core.project_proposals',
    'core.project_comments',
    'core.project_events'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table %s', t);
    exception when duplicate_object then
      null; -- таблица уже в публикации
    end;
  end loop;
end;
$$;

-- 14. Storage: фото выполненных работ ----------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-photos',
  'project-photos',
  false,
  8388608,
  array['image/png', 'image/jpeg', 'image/webp', 'image/heic']
)
on conflict (id) do nothing;

drop policy if exists project_photos_select on storage.objects;
create policy project_photos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'project-photos'
    and core.can_view_project(core.safe_uuid((storage.foldername(name))[1]))
  );

drop policy if exists project_photos_insert on storage.objects;
create policy project_photos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'project-photos'
    and core.can_comment_project(core.safe_uuid((storage.foldername(name))[1]))
  );

drop policy if exists project_photos_delete on storage.objects;
create policy project_photos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'project-photos'
    and owner = auth.uid()
    and core.can_comment_project(core.safe_uuid((storage.foldername(name))[1]))
  );

notify pgrst, 'reload schema';











