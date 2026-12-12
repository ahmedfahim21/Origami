-- Say exactly what the API roles may do, rather than relying on a project's default grants:
-- newer hosted projects grant nothing useful (and TRUNCATE, which ignores row level security),
-- while the local stack grants everything. Row level security still decides which rows.

revoke all on all tables in schema public from anon, authenticated;

grant select, insert, update, delete on public.tasks, public.apps, public.extractions to authenticated;
grant select on public.profiles, public.limits, public.usage to authenticated;
grant update (about) on public.profiles to authenticated;

-- Only the trigger calls these.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.touch() from public, anon, authenticated;
