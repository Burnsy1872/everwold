# Everwold Supabase setup

New Supabase project only. **Do not run any of this against Wayfarer.**

Project region: EU West / Ireland (closest to the UK).

## 1. Schema

Open **SQL Editor** and run, in order:

1. `migrations/0001_init.sql`
2. `migrations/0002_grants.sql`
3. `migrations/0003_realtime.sql`

This creates:

| Table | Purpose |
| --- | --- |
| `profiles` | Display name; one per auth user. |
| `journeys` | One Everwold journey per user; start date and sport mode. |
| `strava_links` | Public link state: athlete name, last sync, deauthorised. |
| `strava_tokens` | Secrets. RLS on, no policies; service role only. |
| `activities` | Synced Strava activities, linked to a journey. |
| `oauth_states` | One-time Strava OAuth state rows. |
| `scene_progress` | Unlocked/completed scenes. |
| `choice_saves` | Saved optional reflections. |
| `collectable_grants` | Keepsakes and memories, with status transitions. |
| `achievement_grants` | Earned achievements. |

The sign-up trigger creates a profile and a default `everwold` journey with
`start_date` from the browser's local date.

Progress tables are **read-only to the browser**. The `progress` edge function
writes grants with the service role, so duplicate sync or replay cannot duplicate
an award.

## 2. Edge function secrets

Set these in **Project Settings → Edge Functions → Secrets**:

```text
STRAVA_CLIENT_ID=...
STRAVA_CLIENT_SECRET=...
STRAVA_WEBHOOK_VERIFY_TOKEN=...      # any long random string
APP_URL=https://everwold.app         # http://localhost:8123 locally
CRON_SECRET=...                      # any long random string
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by the platform.

## 3. Deploy the functions

Set `verify_jwt` per function:

| Function | verify_jwt | Why |
| --- | --- | --- |
| `strava-callback` | `false` | Strava redirects with no Supabase token. |
| `strava-webhook` | `false` | Strava signs with its own verify token. |
| `strava-sync-all` | `false` | Scheduled job sends `x-cron-secret`. |
| `strava-subscribe` | `false` | One-time webhook setup; sends `x-cron-secret`. |
| `strava-sync` | `true` | Called by the signed-in browser. |
| `strava-disconnect` | `true` | Called by the signed-in browser. |
| `journey` | `true` | Reads the signed-in athlete's data. |
| `progress` | `true` | Completes scenes, saves choices and grants rewards. |
| `delete-account` | `true` | Deletes the signed-in athlete. |

Deploy from the Supabase CLI or the dashboard. Example:

```powershell
supabase functions deploy strava-callback --no-verify-jwt
supabase functions deploy strava-webhook --no-verify-jwt
supabase functions deploy strava-sync-all --no-verify-jwt
supabase functions deploy strava-subscribe --no-verify-jwt
supabase functions deploy strava-sync
supabase functions deploy strava-disconnect
supabase functions deploy journey
supabase functions deploy progress
supabase functions deploy delete-account
```

`progress` validates scene order, distance and prerequisites, then records
completion, collectables and achievements. Its scene catalogue is generated from
the content model:

```powershell
python scripts/build_progress_catalog.py
```

Run that after any content change, before deploying `progress`.

## 4. Strava application

Create the **new Strava account** and its API application (see the root
`SETUP.md`). A Strava subscription is required on the account that owns the API
application. Use:

- **Authorization Callback Domain:** `<project-ref>.supabase.co`
- **Redirect URI used by the app:**
  `https://<project-ref>.supabase.co/functions/v1/strava-callback`

## 5. Strava webhook subscription

Deploy `strava-subscribe`, then call it once with the cron secret:

```powershell
curl.exe -X POST `
  -H "x-cron-secret: <CRON_SECRET>" `
  https://<project-ref>.supabase.co/functions/v1/strava-subscribe
```

It creates the push subscription (or returns the existing one) and prints the
subscription id. This keeps the Strava client secret inside Supabase.

Strava immediately sends a GET validation request to `strava-webhook`; the
function answers with `hub.challenge` when the verify token matches.

## 6. Freshness and daily sync

The app updates through four layers:

- **Webhook:** activity create/update/delete events call `strava-webhook`.
- **Realtime:** `migrations/0003_realtime.sql` publishes `activities`; open
  pages re-fetch the journey when rows change.
- **On open:** if `last_sync_at` is older than 15 minutes, the browser calls
  `strava-sync`.
- **Daily backstop:** pg_cron calls `strava-sync-all` at 05:15 UTC, covering any
  missed webhook.

The daily job is:

```sql
select cron.schedule(
  'everwold-strava-sync',
  '15 5 * * *',
  $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/strava-sync-all',
    headers := jsonb_build_object(
      'x-cron-secret', '<CRON_SECRET>',
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);
```

## 7. RLS model

| Table | Browser can read | Browser writes | Service role |
| --- | --- | --- | --- |
| `profiles` | own row | own row | full |
| `journeys` | own rows | own row | full |
| `strava_links` | own row | none | full |
| `strava_tokens` | **nothing** | none | full |
| `activities` | own rows | none | full |
| `oauth_states` | none | insert own | full |
| `scene_progress` | own journey | none | full |
| `choice_saves` | own journey | none | full |
| `collectable_grants` | own journey | none | full |
| `achievement_grants` | own journey | none | full |
