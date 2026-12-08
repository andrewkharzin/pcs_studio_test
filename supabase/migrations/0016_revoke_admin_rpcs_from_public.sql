-- 0016: admin-RPC не должны быть доступны роли PUBLIC/anon.
--
-- Причина: в PostgreSQL функции по умолчанию имеют EXECUTE для PUBLIC, поэтому
-- `revoke ... from anon` в 0015 не снимал унаследованный грант — anon мог вызвать
-- admin_* (внутри срабатывал страж 42501, но лишняя поверхность атаки не нужна).
-- Проверка после применения:
--   select p.proname, has_function_privilege('anon', p.oid, 'execute')
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname like 'admin\_%';
--   -- ожидается anon_can_execute = false, authenticated = true

revoke execute on function
  core.admin_list_users(text, int, int),
  core.admin_list_orgs(),
  core.admin_set_membership(uuid, uuid, text),
  core.admin_remove_membership(uuid, uuid),
  core.admin_set_user_blocked(uuid, boolean)
from public;

revoke execute on function
  public.admin_list_users(text, int, int),
  public.admin_list_orgs(),
  public.admin_set_membership(uuid, uuid, text),
  public.admin_remove_membership(uuid, uuid),
  public.admin_set_user_blocked(uuid, boolean)
from public;

-- authenticated сохраняет явный грант из 0015; is_platform_admin остаётся
-- доступной авторизованным (и публично безвредной: для anon возвращает false).
notify pgrst, 'reload schema';
