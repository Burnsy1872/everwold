-- Everwold — explicit table privileges.
--
-- RLS narrows rows; these grants are the layer below it. Deliberately absent:
-- any grant on strava_tokens to anon/authenticated. Only the service role may
-- touch tokens.

grant usage on schema public to anon, authenticated, service_role;

-- Start from a clean slate for the browser roles.
revoke all on all tables in schema public from anon, authenticated;

-- Service role: full access. It bypasses RLS by design.
grant all privileges on all tables in schema public to service_role;

-- Signed-in users: read their own rows. RLS narrows this to auth.uid() or the
-- user's journeys.
grant select on
  public.profiles,
  public.journeys,
  public.strava_links,
  public.activities,
  public.scene_progress,
  public.choice_saves,
  public.collectable_grants,
  public.achievement_grants
to authenticated;

grant update on public.profiles, public.journeys to authenticated;

-- The browser creates its own one-time OAuth state row before redirecting to
-- Strava. It cannot read the table.
grant insert on public.oauth_states to authenticated;

-- Explicitly keep tokens invisible to the browser roles.
revoke all on public.strava_tokens from anon, authenticated;
