-- Origami's data. Every table belongs to a signed-in user and row level security
-- keeps each user to their own rows. Columns are camelCase, quoted, to match the app.

-- Who someone is to Origami: their plan, which sets their limits, and what they've said about themselves.
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  about text not null default '' check (char_length(about) <= 500),
  "createdAt" timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "read own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));
-- Only "about" can be changed by its owner; the plan is changed by an admin.
create policy "update own profile" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
revoke update on public.profiles from authenticated, anon;
grant update (about) on public.profiles to authenticated;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end $$;
create trigger "onAuthUserCreated" after insert on auth.users for each row execute function public.handle_new_user();

create function public.touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new."updatedAt" := now();
  return new;
end $$;

-- A task: one goal, its conversation and the pages found for it.
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  "userId" uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(title) <= 200),
  items jsonb not null default '[]',
  pages jsonb not null default '[]',
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index on public.tasks ("userId", "updatedAt" desc);
create trigger touch before update on public.tasks for each row execute function public.touch();
alter table public.tasks enable row level security;
create policy "own tasks" on public.tasks for all to authenticated using ("userId" = (select auth.uid())) with check ("userId" = (select auth.uid()));

-- An app: the program, what it's made from, and what the user has done in it.
create table public.apps (
  id uuid primary key default gen_random_uuid(),
  "userId" uuid not null default auth.uid() references auth.users on delete cascade,
  "taskId" uuid references public.tasks on delete set null,
  title text not null check (char_length(title) <= 200),
  idea jsonb not null,
  -- The pages as read, kept so the reader can show where each value came from. Null once built from search only.
  docs jsonb not null default '[]',
  program text,
  data jsonb,
  state jsonb not null default '{}',
  "readAt" timestamptz,
  -- Set when the user shares it; anyone with the link can see the app, never its pages or state.
  "shareId" text unique,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index on public.apps ("userId", "updatedAt" desc);
create index on public.apps ("taskId");
create trigger touch before update on public.apps for each row execute function public.touch();
alter table public.apps enable row level security;
create policy "own apps" on public.apps for all to authenticated using ("userId" = (select auth.uid())) with check ("userId" = (select auth.uid()));

-- A shared app, without the pages it was read from or what its owner did in it.
create function public.shared_app("shareId" text)
returns table (title text, idea jsonb, program text, data jsonb, "readAt" timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.title, a.idea, a.program, a.data, a."readAt" from public.apps a where a."shareId" = shared_app."shareId" and a.program is not null;
$$;
grant execute on function public.shared_app(text) to anon, authenticated;

-- What was found on a page, by what the page said and what was asked of it. Per user,
-- so no one can plant facts for anyone else.
create table public.extractions (
  "userId" uuid not null default auth.uid() references auth.users on delete cascade,
  key text not null,
  found jsonb not null,
  "createdAt" timestamptz not null default now(),
  primary key ("userId", key)
);
alter table public.extractions enable row level security;
create policy "own extractions" on public.extractions for all to authenticated using ("userId" = (select auth.uid())) with check ("userId" = (select auth.uid()));

-- How much each plan may do in a day, by kind of request.
create table public.limits (
  plan text not null,
  kind text not null,
  "perDay" int not null check ("perDay" >= 0),
  primary key (plan, kind)
);
alter table public.limits enable row level security;
create policy "anyone signed in reads limits" on public.limits for select to authenticated using (true);
insert into public.limits (plan, kind, "perDay") values
  ('free', 'search', 20), ('free', 'ideas', 30), ('free', 'read', 200), ('free', 'build', 15), ('free', 'change', 40), ('free', 'ask', 60),
  ('pro', 'search', 200), ('pro', 'ideas', 300), ('pro', 'read', 2000), ('pro', 'build', 150), ('pro', 'change', 400), ('pro', 'ask', 600);

-- Each request that costs money, recorded by use_quota.
create table public.usage (
  id bigint generated always as identity primary key,
  "userId" uuid not null references auth.users on delete cascade,
  kind text not null,
  "createdAt" timestamptz not null default now()
);
create index on public.usage ("userId", kind, "createdAt" desc);
alter table public.usage enable row level security;
create policy "read own usage" on public.usage for select to authenticated using ("userId" = (select auth.uid()));
-- No insert policy: usage is only ever written by use_quota.

-- Spend one of today's allowance of a kind, or refuse. Runs in the database so a
-- client can't skip it, and holds a lock so two requests at once can't both take the last one.
create function public.use_quota(kind text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  allowed int;
  used int;
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select l."perDay" into allowed from public.limits l join public.profiles p on p.plan = l.plan where p.id = uid and l.kind = use_quota.kind;
  if allowed is null then raise exception 'unknown kind of request: %', use_quota.kind using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text || ':' || use_quota.kind, 0));
  select count(*) into used from public.usage u where u."userId" = uid and u.kind = use_quota.kind and u."createdAt" > now() - interval '1 day';
  if used >= allowed then
    raise exception 'quota exceeded' using errcode = 'P0429', detail = json_build_object('kind', use_quota.kind, 'limit', allowed)::text;
  end if;
  insert into public.usage ("userId", kind) values (uid, use_quota.kind);
  return allowed - used - 1;
end $$;
revoke execute on function public.use_quota(text) from public, anon;
grant execute on function public.use_quota(text) to authenticated;

-- Today's allowance and use, for the usage meter.
create function public.quota() returns table (kind text, "limit" int, used int)
language sql stable security definer set search_path = '' as $$
  select l.kind, l."perDay", (select count(*)::int from public.usage u where u."userId" = auth.uid() and u.kind = l.kind and u."createdAt" > now() - interval '1 day')
  from public.limits l join public.profiles p on p.plan = l.plan where p.id = auth.uid() order by l.kind;
$$;
revoke execute on function public.quota() from public, anon;
grant execute on function public.quota() to authenticated;
