-- Run this once in your Supabase project's SQL Editor (Project -> SQL Editor -> New query).
-- It creates the one table the app needs, and locks it down so each signed-in user can
-- only ever read or write their own row - that's what makes it safe to use the public
-- "anon" API key directly from the browser (webui/static/auth.js), no backend needed.

create table if not exists profiles (
  id uuid references auth.users on delete cascade primary key,
  favorite_team text,
  favorite_driver text,
  updated_at timestamptz default now()
);

alter table profiles enable row level security;

create policy "profiles: read own row" on profiles
  for select using (auth.uid() = id);

create policy "profiles: insert own row" on profiles
  for insert with check (auth.uid() = id);

create policy "profiles: update own row" on profiles
  for update using (auth.uid() = id);
