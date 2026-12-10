-- Everwold — initial schema
--
-- New Supabase project only. Do not run this against Wayfarer.
--
-- Two deliberate choices copied from the Wayfarer pattern:
--   * Strava tokens live in their own table with RLS on and NO policies, so
--     the browser can never read them. Only the service role touches them.
--   * Public Strava metadata lives in strava_links, which the owner may read.
--
-- Everwold adds a journeys table and read-only progress tables. Clients read
-- progress; the service role writes grants, so awards stay idempotent and
-- server-controlled.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles are self-readable" on public.profiles;
create policy "profiles are self-readable"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "profiles are self-updatable" on public.profiles;
create policy "profiles are self-updatable"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ---------------------------------------------------------------------------
-- Journeys
-- ---------------------------------------------------------------------------

create table if not exists public.journeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  theme text not null default 'everwold',
  start_date date not null default current_date,
  sports text not null default 'foot' check (sports in ('foot', 'wheel', 'both')),
  created_at timestamptz not null default now(),
  unique (user_id, theme)
);

create index if not exists journeys_user_idx
  on public.journeys (user_id);

alter table public.journeys enable row level security;

drop policy if exists "own journeys are readable" on public.journeys;
create policy "own journeys are readable"
  on public.journeys for select
  using (auth.uid() = user_id);

drop policy if exists "own journeys are updatable" on public.journeys;
create policy "own journeys are updatable"
  on public.journeys for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Create a profile and a default Everwold journey on sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  local_start date := current_date;
begin
  if new.raw_user_meta_data ? 'journey_start' then
    begin
      local_start := (new.raw_user_meta_data ->> 'journey_start')::date;
    exception when others then
      local_start := current_date;
    end;
  end if;

  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      new.raw_user_meta_data ->> 'display_name',
      split_part(coalesce(new.email, ''), '@', 1)
    )
  )
  on conflict (id) do nothing;

  insert into public.journeys (user_id, theme, start_date, sports)
  values (new.id, 'everwold', local_start, 'foot')
  on conflict (user_id, theme) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Strava
-- ---------------------------------------------------------------------------

create table if not exists public.strava_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  athlete_id bigint not null unique,
  athlete_name text,
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  deauthorized_at timestamptz
);

alter table public.strava_links enable row level security;

drop policy if exists "own strava link is readable" on public.strava_links;
create policy "own strava link is readable"
  on public.strava_links for select
  using (auth.uid() = user_id);

-- Secrets: RLS on, deliberately no policies. Service role only.
create table if not exists public.strava_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  access_token text not null,
  refresh_token text not null,
  expires_at bigint not null,
  scope text,
  updated_at timestamptz not null default now()
);

alter table public.strava_tokens enable row level security;

comment on table public.strava_tokens is
  'Strava OAuth tokens. No RLS policies on purpose: service role only.';

create table if not exists public.activities (
  id bigint primary key, -- Strava activity id
  user_id uuid not null references auth.users (id) on delete cascade,
  journey_id uuid not null references public.journeys (id) on delete cascade,
  occurred_on date not null,
  sport text not null check (sport in ('foot', 'wheel', 'other')),
  type text,
  name text,
  distance_m integer not null check (distance_m >= 0),
  moving_s integer not null default 0,
  ascent_m integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists activities_user_date_idx
  on public.activities (user_id, occurred_on desc);

create index if not exists activities_journey_date_idx
  on public.activities (journey_id, occurred_on);

alter table public.activities enable row level security;

drop policy if exists "own activities are readable" on public.activities;
create policy "own activities are readable"
  on public.activities for select
  using (auth.uid() = user_id);

-- One-time OAuth state rows. The browser inserts its own row, then Strava
-- redirects to the callback with no Supabase session; the callback consumes
-- the row with the service role.
create table if not exists public.oauth_states (
  state text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.oauth_states enable row level security;

drop policy if exists "own oauth state insert" on public.oauth_states;
create policy "own oauth state insert"
  on public.oauth_states for insert
  with check (auth.uid() = user_id);

create index if not exists oauth_states_created_idx
  on public.oauth_states (created_at);

-- ---------------------------------------------------------------------------
-- Progress
-- ---------------------------------------------------------------------------
-- Clients read these. The progress edge function writes them with the service
-- role, so duplicate sync, replay and reload cannot duplicate an award.

create table if not exists public.scene_progress (
  journey_id uuid not null references public.journeys (id) on delete cascade,
  scene_id text not null,
  unlocked_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (journey_id, scene_id)
);

alter table public.scene_progress enable row level security;

drop policy if exists "own scene progress is readable" on public.scene_progress;
create policy "own scene progress is readable"
  on public.scene_progress for select
  using (
    exists (
      select 1 from public.journeys j
      where j.id = journey_id and j.user_id = auth.uid()
    )
  );

create table if not exists public.choice_saves (
  journey_id uuid not null references public.journeys (id) on delete cascade,
  choice_id text not null,
  option_id text not null,
  saved_at timestamptz not null default now(),
  primary key (journey_id, choice_id)
);

alter table public.choice_saves enable row level security;

drop policy if exists "own choices are readable" on public.choice_saves;
create policy "own choices are readable"
  on public.choice_saves for select
  using (
    exists (
      select 1 from public.journeys j
      where j.id = journey_id and j.user_id = auth.uid()
    )
  );

create table if not exists public.collectable_grants (
  journey_id uuid not null references public.journeys (id) on delete cascade,
  collectable_id text not null,
  status text not null default 'held' check (status in ('held', 'gifted', 'home_collection')),
  granted_at timestamptz not null default now(),
  transitioned_at timestamptz,
  primary key (journey_id, collectable_id)
);

alter table public.collectable_grants enable row level security;

drop policy if exists "own collectables are readable" on public.collectable_grants;
create policy "own collectables are readable"
  on public.collectable_grants for select
  using (
    exists (
      select 1 from public.journeys j
      where j.id = journey_id and j.user_id = auth.uid()
    )
  );

create table if not exists public.achievement_grants (
  journey_id uuid not null references public.journeys (id) on delete cascade,
  achievement_id text not null,
  earned_at timestamptz not null default now(),
  primary key (journey_id, achievement_id)
);

alter table public.achievement_grants enable row level security;

drop policy if exists "own achievements are readable" on public.achievement_grants;
create policy "own achievements are readable"
  on public.achievement_grants for select
  using (
    exists (
      select 1 from public.journeys j
      where j.id = journey_id and j.user_id = auth.uid()
    )
  );
