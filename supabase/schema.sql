-- =====================================================================
-- Personal AI — Supabase schema (multi-user, safe to run more than once)
-- Supabase Dashboard -> SQL Editor -> New query -> paste ALL -> Run.
--
-- * Login needs no table: Supabase Auth already provides users.
-- * Every row belongs to a user (user_id). Row Level Security makes the
--   DATABASE itself refuse to show anyone else's rows.
-- * Each chat/project/artifact is stored as one JSON document (data).
-- =====================================================================

-- =====================================================================
-- STEP 0 (automatic, safe): if you already ran the OLD version of this file, rename the old
-- "closeai_*" tables/indexes/functions to "personal_ai_*" and KEEP any data. Does nothing on a fresh project.
-- =====================================================================
do $$
declare r record; newname text;
begin
  for r in select tablename from pg_tables where schemaname = 'public' and left(tablename, 8) = 'closeai_' loop
    newname := 'personal_ai_' || substr(r.tablename, 9);
    if not exists (select 1 from pg_tables where schemaname = 'public' and tablename = newname) then
      execute format('alter table public.%I rename to %I', r.tablename, newname);
    end if;
  end loop;
  for r in select indexname from pg_indexes where schemaname = 'public' and left(indexname, 12) = 'idx_closeai_' loop
    newname := 'idx_personal_ai_' || substr(r.indexname, 13);
    if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = newname) then
      execute format('alter index public.%I rename to %I', r.indexname, newname);
    end if;
  end loop;
  for r in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and left(p.proname, 8) = 'closeai_' loop
    newname := 'personal_ai_' || substr(r.proname, 9);
    if not exists (select 1 from pg_proc p2 join pg_namespace n2 on n2.oid = p2.pronamespace where n2.nspname = 'public' and p2.proname = newname) then
      execute format('alter function public.%I() rename to %I', r.proname, newname);
    end if;
  end loop;
end $$;

create table if not exists public.personal_ai_settings (
  user_id    uuid not null references auth.users(id) on delete cascade,
  id         text not null default 'settings',
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.personal_ai_projects (
  user_id    uuid not null references auth.users(id) on delete cascade,
  id         text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.personal_ai_chats (
  user_id    uuid not null references auth.users(id) on delete cascade,
  id         text not null,
  data       jsonb not null,           -- whole conversation (messages = the chat's context)
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.personal_ai_artifacts (
  user_id    uuid not null references auth.users(id) on delete cascade,
  id         text not null,
  chat_id    text,
  data       jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists idx_personal_ai_chats_user_updated     on public.personal_ai_chats (user_id, updated_at desc);
create index if not exists idx_personal_ai_artifacts_user_updated on public.personal_ai_artifacts (user_id, updated_at desc);
create index if not exists idx_personal_ai_artifacts_chat         on public.personal_ai_artifacts (user_id, chat_id);
create index if not exists idx_personal_ai_projects_user_updated  on public.personal_ai_projects (user_id, updated_at desc);

-- ---------------------------------------------------------------------
-- Row Level Security: a signed-in user can only touch their own rows.
-- The public "anon" role gets nothing.
-- ---------------------------------------------------------------------
alter table public.personal_ai_settings  enable row level security;
alter table public.personal_ai_projects  enable row level security;
alter table public.personal_ai_chats     enable row level security;
alter table public.personal_ai_artifacts enable row level security;

revoke all on public.personal_ai_settings, public.personal_ai_projects, public.personal_ai_chats, public.personal_ai_artifacts from anon;
grant select, insert, update, delete on public.personal_ai_settings, public.personal_ai_projects, public.personal_ai_chats, public.personal_ai_artifacts to authenticated;

drop policy if exists "own rows" on public.personal_ai_settings;
drop policy if exists "own rows" on public.personal_ai_projects;
drop policy if exists "own rows" on public.personal_ai_chats;
drop policy if exists "own rows" on public.personal_ai_artifacts;

create policy "own rows" on public.personal_ai_settings  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.personal_ai_projects  for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.personal_ai_chats     for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own rows" on public.personal_ai_artifacts for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------
-- Daily message quota per user (protects YOUR shared Gemini API key).
-- Users can only READ their own usage; counting is done by the function
-- below, so nobody can reset or edit their own counter.
-- To change the limit: edit personal_ai_quota_limit() below and run this file again.
-- ---------------------------------------------------------------------
create table if not exists public.personal_ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null,
  used    integer not null default 0,
  primary key (user_id, day)
);
alter table public.personal_ai_usage enable row level security;
revoke all on public.personal_ai_usage from anon, authenticated;
grant select on public.personal_ai_usage to authenticated;
drop policy if exists "read own usage" on public.personal_ai_usage;
create policy "read own usage" on public.personal_ai_usage for select to authenticated
  using ((select auth.uid()) = user_id);

-- >>> The daily limit lives here. Change 50 to any number and run this file again. <<<
create or replace function public.personal_ai_quota_limit()
returns integer language sql immutable as $$ select 50 $$;

-- Read-only: is the user still under today's limit? (counts nothing)
create or replace function public.personal_ai_check_quota()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select used into v_used from public.personal_ai_usage
   where user_id = auth.uid() and day = (now() at time zone 'utc')::date;
  v_used := coalesce(v_used, 0);
  return jsonb_build_object('allowed', v_used < public.personal_ai_quota_limit(), 'used', v_used, 'limit', public.personal_ai_quota_limit());
end;
$$;

-- Counts ONE successful answer. Failed attempts never call this.
create or replace function public.personal_ai_consume_quota()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.personal_ai_usage (user_id, day, used)
  values (auth.uid(), (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set used = public.personal_ai_usage.used + 1
  returning used into v_used;
  return jsonb_build_object('allowed', v_used <= public.personal_ai_quota_limit(), 'used', v_used, 'limit', public.personal_ai_quota_limit());
end;
$$;

revoke all on function public.personal_ai_check_quota()   from public, anon;
revoke all on function public.personal_ai_consume_quota() from public, anon;
grant execute on function public.personal_ai_check_quota()   to authenticated;
grant execute on function public.personal_ai_consume_quota() to authenticated;
