-- Lights Out leaderboard: every account's best time, with a public racing name.
-- Safe to run more than once.

-- The name shown on the board. Optional: without one a player appears as "Rookie 1234".
alter table public.profiles add column if not exists player_name text;

alter table public.profiles drop constraint if exists player_name_format;
alter table public.profiles add constraint player_name_format
  check (player_name ~ '^[A-Za-z0-9][A-Za-z0-9 _.-]{1,14}[A-Za-z0-9]$');       -- 3 to 16 characters

create unique index if not exists profiles_player_name_key on public.profiles (lower(player_name));
create index if not exists lights_scores_user_time on public.lights_scores (user_id, reaction_ms);

-- profiles stays private (each person can only read their own row). This function is the one
-- window onto it, and gives out only what the board shows: no emails and no account ids.
-- Under 100 ms counts as a jump start, the same rule the game uses.
create or replace function public.lights_leaderboard()
returns table (place bigint, name text, team text, best_ms integer, is_me boolean)
language sql stable security definer set search_path = ''
as $$
  select rank() over (order by b.best_ms),
         coalesce(p.player_name, 'Rookie ' || lpad((abs(('x' || substr(md5(b.user_id::text), 1, 7))::bit(28)::int) % 10000)::text, 4, '0')),
         p.favorite_team, b.best_ms, b.user_id = (select auth.uid())
  from (select user_id, min(reaction_ms) as best_ms from public.lights_scores
        where reaction_ms >= 100 group by user_id) b
  left join public.profiles p on p.id = b.user_id
  order by b.best_ms, 2
  limit 500
$$;

revoke all on function public.lights_leaderboard() from public, anon;
grant execute on function public.lights_leaderboard() to authenticated;
