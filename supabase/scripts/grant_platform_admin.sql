-- Выдача платформенной роли администратора SaaS (доступ к /app/admin).
--
-- Роль живёт в auth.users.raw_app_meta_data → claim app_metadata.nocturne_role.
-- app_metadata может менять только service_role, поэтому клиент подделать claim не может:
--   core.is_platform_admin() → auth.jwt() -> 'app_metadata' ->> 'nocturne_role' = 'admin'
--
-- ГДЕ ЗАПУСКАТЬ
--   • Dashboard → SQL Editor (запрос выполняется от service_role), либо
--   • локально: psql postgresql://postgres:postgres@127.0.0.1:54322/postgres
--     (после `pnpm supabase:start`), либо
--   • Studio → Authentication → Users → пользователь → Edit → Raw App Meta Data.
-- Никогда не выполняйте это из браузера: service_role на клиент не попадает.
--
-- ВАЖНО: claim приходит в JWT. После UPDATE пользователь должен выйти и войти заново
-- (или обновить токен), иначе старый JWT останется без роли.

-- 1) Проверить, что пользователь существует и во что превратится его app_metadata
select id, email, raw_app_meta_data
from auth.users
where email = 'admin@example.com';

-- 2) Выдать роль admin (идемпотентно: повторный запуск ничего не ломает)
update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
                          || '{"nocturne_role": "admin"}'::jsonb
 where email = 'admin@example.com';

-- 3) Отозвать роль
-- update auth.users
--    set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'nocturne_role'
--  where email = 'admin@example.com';

-- 4) Проверка через функцию БД от лица пользователя:
--    выполните в приложении после повторного входа (RPC is_platform_admin)
--    или смените роль соединения:
-- set local role authenticated;
-- set local request.jwt.claims = '{"sub":"<user_id>","app_metadata":{"nocturne_role":"admin"}}';
-- select core.is_platform_admin();

-- После выдачи прав: /app/admin → «Пользователи» и «Главная страница».
-- Роли организации (owner/admin/engineer/viewer) — отдельная сущность core.memberships;
-- их платформенный админ меняет через RPC admin_set_membership.
