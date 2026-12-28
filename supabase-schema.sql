-- Run this once in Supabase Dashboard > SQL Editor.
-- New sign-ups are visitors. Promote the site owner to admin using the SQL
-- command at the end of README.md; never allow a browser to change its role.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text not null,
  role text not null default 'visitor' check (role in ('visitor', 'admin')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);

create or replace function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
  );
$$;

revoke all on function public.is_site_admin() from public;
grant execute on function public.is_site_admin() to authenticated;

create or replace function public.sync_auth_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = excluded.display_name;
  return new;
end;
$$;

drop trigger if exists sync_auth_profile on auth.users;
create trigger sync_auth_profile
after insert or update on auth.users
for each row execute function public.sync_auth_profile();

create table if not exists public.visitor_notes (
  user_id uuid not null references public.profiles (id) on delete cascade,
  id text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.visitor_doubts (
  user_id uuid not null references public.profiles (id) on delete cascade,
  id text not null,
  payload jsonb not null,
  admin_reply text not null default '',
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.visitor_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  page_path text not null check (length(page_path) <= 300),
  visited_at timestamptz not null default now()
);

create index if not exists visitor_events_user_time_idx
  on public.visitor_events (user_id, visited_at desc);

create table if not exists public.site_content (
  key text primary key,
  value text not null default '',
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists touch_visitor_notes on public.visitor_notes;
create trigger touch_visitor_notes before update on public.visitor_notes
for each row execute function public.touch_updated_at();

drop trigger if exists touch_visitor_doubts on public.visitor_doubts;
create trigger touch_visitor_doubts before update on public.visitor_doubts
for each row execute function public.touch_updated_at();

drop trigger if exists touch_site_content on public.site_content;
create trigger touch_site_content before update on public.site_content
for each row execute function public.touch_updated_at();

create or replace function public.guard_admin_replies()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_site_admin()
     and ((tg_op = 'INSERT' and (new.admin_reply <> '' or new.status <> 'open'))
       or (tg_op = 'UPDATE' and (new.admin_reply, new.status) is distinct from (old.admin_reply, old.status))) then
    raise exception 'Only site administrators may change replies or status';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_admin_replies on public.visitor_doubts;
create trigger guard_admin_replies before insert or update on public.visitor_doubts
for each row execute function public.guard_admin_replies();

alter table public.profiles enable row level security;
alter table public.visitor_notes enable row level security;
alter table public.visitor_doubts enable row level security;
alter table public.visitor_events enable row level security;
alter table public.site_content enable row level security;

drop policy if exists "Profiles readable by owner or admin" on public.profiles;
create policy "Profiles readable by owner or admin"
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select public.is_site_admin()));

drop policy if exists "Owners update their display name" on public.profiles;
create policy "Owners update their display name"
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

drop policy if exists "Visitors manage their own notes" on public.visitor_notes;
create policy "Visitors manage their own notes"
on public.visitor_notes for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists "Visitors read and create their own doubts" on public.visitor_doubts;
create policy "Visitors read and create their own doubts"
on public.visitor_doubts for select to authenticated
using (user_id = (select auth.uid()) or (select public.is_site_admin()));
drop policy if exists "Visitors create their own doubts" on public.visitor_doubts;
create policy "Visitors create their own doubts"
on public.visitor_doubts for insert to authenticated
with check (user_id = (select auth.uid()));
drop policy if exists "Visitors and admins update doubts" on public.visitor_doubts;
create policy "Visitors and admins update doubts"
on public.visitor_doubts for update to authenticated
using (user_id = (select auth.uid()) or (select public.is_site_admin()))
with check (user_id = (select auth.uid()) or (select public.is_site_admin()));
drop policy if exists "Owners or admins delete doubts" on public.visitor_doubts;
create policy "Owners or admins delete doubts"
on public.visitor_doubts for delete to authenticated
using (user_id = (select auth.uid()) or (select public.is_site_admin()));

drop policy if exists "Visitors record their own page views" on public.visitor_events;
create policy "Visitors record their own page views"
on public.visitor_events for insert to authenticated
with check (user_id = (select auth.uid()));
drop policy if exists "Admins view page visits" on public.visitor_events;
create policy "Admins view page visits"
on public.visitor_events for select to authenticated
using ((select public.is_site_admin()));

drop policy if exists "Anyone can read published site content" on public.site_content;
create policy "Anyone can read published site content"
on public.site_content for select to anon, authenticated
using (true);
drop policy if exists "Admins manage site content" on public.site_content;
create policy "Admins manage site content"
on public.site_content for all to authenticated
using ((select public.is_site_admin()))
with check ((select public.is_site_admin()));

grant select, insert, update, delete on public.visitor_notes to authenticated;
grant select, insert, update, delete on public.visitor_doubts to authenticated;
grant select, insert on public.visitor_events to authenticated;
grant select on public.site_content to anon, authenticated;
grant insert, update, delete on public.site_content to authenticated;
grant usage, select on sequence public.visitor_events_id_seq to authenticated;
