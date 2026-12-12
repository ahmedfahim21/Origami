-- psql against an empty disposable database only. Everything rolls back.
\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql as 'select null::uuid';
\ir ../migrations/20261212000000_origami.sql
\ir ../migrations/20261212000001_grants.sql
insert into auth.users values (gen_random_uuid()) returning id as owner \gset
insert into tasks ("userId",title) values (:'owner','Old task') returning id as task \gset
insert into extractions ("userId",key,found) values (:'owner','old','{}');
insert into usage ("userId",kind) values (:'owner','build');
insert into apps ("userId","taskId",title,idea,program,"shareId",state) values
  (:'owner',:'task','Current','{}','export default function App() { return null }','shared','{"n":1}'),
  (:'owner',null,'Draft','{}',null,null,'{}'),
  (:'owner',null,'Unknown','{}','unrecognized program',null,'{}'),
  (:'owner',null,'React','{}','root = App("example"); export default App',null,'{}'),
  (:'owner',:'task','Legacy','{}',E'  root = App("Old", [list])\nlist = Board("Old")','legacy','{}');
create temp table expected as select to_jsonb(a) - 'taskId' as row from apps a where title <> 'Legacy';
create temp table accounts as select * from profiles;
create temp table history as select * from usage;
\ir ../migrations/20261213000000_no_questions.sql
\ir ../migrations/20261214000000_drop_tasks.sql
\ir ../migrations/20261215000000_retire_openui.sql
do $$
begin
  assert to_regclass('public.tasks') is null and to_regclass('public.extractions') is null;
  assert (select count(*) from apps) = 4;
  assert not exists (select row from expected except select to_jsonb(a) from apps a);
  assert not exists (select * from accounts except select * from profiles);
  assert not exists (select * from history except select * from usage);
  assert (select count(*) from auth.users) = 1;
  assert (select count(*) from shared_app('shared')) = 1;
  assert (select count(*) from shared_app('legacy')) = 0;
end $$;
rollback;
