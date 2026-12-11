# Everwold setup

New accounts, new deployment, no shared secrets with Wayfarer.

## Current project (10 December 2026)

- Supabase project: `everwold`
- Project ref: `xmmprtmtjikfdmabdumo`
- Project URL: `https://xmmprtmtjikfdmabdumo.supabase.co`
- Production: `https://everwold.app`
- Worker: `everwold` · `https://everwold.scott-505.workers.dev`
- Functions: all nine deployed
- Progress engine: scene completion, choices, collectables and achievements
- Strava app: `305904`, linked and synced
- Webhook subscription: `396976`
- Realtime: enabled on `activities`
- Daily sync: `everwold-strava-sync`, 05:15 UTC
- Verified: 1 km manual Strava activity advanced the journey to 1.0 km
- Strava callback domain: `xmmprtmtjikfdmabdumo.supabase.co`
- Strava redirect URI:
  `https://xmmprtmtjikfdmabdumo.supabase.co/functions/v1/strava-callback`

Auth, the signup trigger, `journey`, webhook validation, scheduled sync and
account deletion have been tested end to end. The remaining live step is the new
Strava account and client credentials.

## 0. What you need

- A **new Strava account** for Everwold and its own API application.
- A **new Supabase project** (EU West / Ireland).
- A **new Cloudflare project** and the `everwold.app` domain.
- About 20 minutes for the first setup.

Wayfarer’s repo, Supabase project, Strava application and Cloudflare deployment
are not touched.

## 1. New Strava account and API application

Wayfarer’s setup notes say Strava allows one API application per account, so use
a separate Strava account for Everwold. This also keeps rate limits and branding
separate.

**Cost note:** Strava’s developer docs state that a **Strava subscription is a
prerequisite for creating an API application**. The subscription must be on the
new account. New apps start in single-player mode (only your own account can
authenticate); you can upgrade to 10 athletes from the API dashboard, and submit
for review after that.

**Order tip:** create the Supabase project first (section 2) so you know the
project ref and can set the callback domain correctly. If you create the Strava
app first, set the callback domain to `localhost` and change it after Supabase
exists.

1. Create the new Strava account (use an email you control).
2. Subscribe to Strava on that account.
3. Go to <https://www.strava.com/settings/api>.
4. Create an application:
   - **Application name:** Everwold
   - **Category:** Other
   - **Website:** `https://everwold.app`
   - **Authorization Callback Domain:** `<project-ref>.supabase.co`
     (the Supabase project ref, not the full URL)
5. Note the **Client ID** and **Client Secret**.
6. The consent screen should say Everwold, not Wayfarer.

## 2. Supabase

1. Create a new project named `everwold`, region EU West / Ireland.
2. Open **SQL Editor** and run, in order:
   - `supabase/migrations/0001_init.sql`
   - `supabase/migrations/0002_grants.sql`
3. Set the edge function secrets from `supabase/README.md`:
   - `STRAVA_CLIENT_ID`
   - `STRAVA_CLIENT_SECRET`
   - `STRAVA_WEBHOOK_VERIFY_TOKEN`
   - `APP_URL` (`http://localhost:8123` for local; `https://everwold.app` later)
   - `CRON_SECRET`
4. Deploy the functions with the `verify_jwt` flags in `supabase/README.md`.
5. In **Authentication → URL Configuration**, set:
   - Site URL: `http://localhost:8123` for local dev.
   - Redirect URLs: `http://localhost:8123/**` and later
     `https://everwold.app/**`.
6. In **Authentication → Providers → Email**, turn **Confirm email** off for the
   private beta. Turn it on before public launch, or use magic links later.

## 3. Browser config

Edit `public/js/config.js`:

```js
export const SUPABASE_URL = "https://<project-ref>.supabase.co";
export const SUPABASE_ANON_KEY = "<publishable key>";
export const STRAVA_CLIENT_ID = "<new Strava client id>";
```

These values are public by design. The Strava client secret and the Supabase
`service_role` key must never be in the browser bundle.

## 4. Build and run locally

```powershell
python scripts/build_content.py
python scripts/sync_public.py
cd public
python -m http.server 8123
```

Open <http://localhost:8123>.

The prologue is readable without an account. Sign up, connect Strava, and the
journey card appears. Reading progress, choices and rewards are added in later
phases; this scaffold proves the content model, auth and Strava link.

## 5. Deploy to Cloudflare

Production deploys from `main` through GitHub Actions
(`.github/workflows/deploy.yml`). The workflow uses
`cloudflare/wrangler-action` with Wrangler 4 and the repository secrets
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

- Worker: `everwold`
- Entry point: `src/worker.js`
- Assets: `public/`, exposed through the `ASSETS` binding in `wrangler.jsonc`
- Custom domain: `everwold.app`

A local `npx wrangler deploy` also works if Node is installed. The Cloudflare
Workers Builds Git integration is not used; keep it disabled to avoid a second
deploy path.

Update the Supabase `APP_URL` secret to `https://everwold.app` and add the
production URL to Supabase Auth redirects.

## 6. Production checklist

- [x] `everwold.app` registered and on Cloudflare.
- [x] New Supabase project created and migrations run.
- [x] New Strava account and API application created.
- [x] `APP_URL` secret set to the production origin.
- [x] GitHub Actions deploy working.
- [x] Supabase Auth site URL and redirects updated.
- [ ] Strava webhook subscription created (see `supabase/README.md`).
- [ ] Email confirmation and password reset configured before public signup.
- [ ] Privacy policy, terms and data-controller contact added.
- [ ] Art provenance and licensing verified.

## 7. Local vs production

| Setting | Local | Production |
| --- | --- | --- |
| `APP_URL` secret | `http://localhost:8123` | `https://everwold.app` |
| Supabase Site URL | `http://localhost:8123` | `https://everwold.app` |
| Strava callback domain | `<project-ref>.supabase.co` | `<project-ref>.supabase.co` |
| Browser config | local values | production values |

The Strava callback domain stays the Supabase project domain in both cases; only
the function’s `APP_URL` changes where the user lands after linking.
