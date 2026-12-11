# Everwold — launch checklist

Status: Phase 6 hardening. The app is live at <https://everwold.app>; this list
is the gate between “working” and “open to everyone”.

## Content and legal

- [ ] Confirm provenance and commercial rights for every chapter illustration,
      achievement badge, collectable card, map and the completion medal.
- [ ] Confirm the story and world are original and owned by Scott.
- [ ] Confirm the self-hosted fonts are covered by their OFL licences.
- [ ] Add a privacy policy and terms of use.
- [ ] Name the data controller and a support/privacy contact.
- [ ] State what Strava data is stored, why, and how account deletion works.

## Strava

- [ ] Decide the launch audience. The app is in single-player mode until the
      API dashboard is upgraded to 10 athletes.
- [ ] Submit the app for Strava review before public signup beyond 10 athletes.
- [ ] Check current rate limits and the API Agreement against the expected
      traffic.
- [ ] Keep the webhook subscription healthy and document how to recreate it
      (`strava-subscribe`).
- [ ] Verify the consent screen name, icon and website are Everwold.
- [ ] Verify deauthorisation removes tokens and stops syncing.
- [ ] Confirm the private-activities scope is explained on the consent screen.

## Supabase and auth

- [ ] Turn **Confirm email** back on for public signup.
- [ ] Configure production SMTP and test signup, confirmation and password reset.
- [ ] Set the Auth Site URL to `https://everwold.app` and redirects to
      `https://everwold.app/**`.
- [ ] Review RLS on every table; progress tables should stay read-only to the
      browser.
- [ ] Confirm `strava_tokens` has no browser policies and no grants.
- [ ] Confirm account deletion cascades profiles, journeys, activities and
      progress, and deauthorises Strava.
- [ ] Enable database backups and a restore test.
- [ ] Rotate the Cloudflare API token and Supabase service-role key on a schedule.

## Production

- [ ] `everwold.app` and `www.everwold.app` resolve, with HTTPS and a redirect
      from `www` if desired.
- [ ] `_headers` cache rules verified in production.
- [ ] GitHub Actions deploy is the only deploy path; Cloudflare Builds disabled.
- [ ] OG image and social preview verified.
- [ ] PWA install and offline shell verified on iPhone and Android.
- [ ] Error monitoring or at least a support inbox for failed syncs.

## QA

- [ ] Full 500 km path re-run after the final content freeze.
- [ ] Mobile reader, map, choices, collection and completion screen.
- [ ] Multiple thresholds unlocked by one long activity, read in order.
- [ ] Reload, replay, skipped choices and duplicate sync.
- [ ] Account deletion and Strava deauthorisation from Strava’s side.
- [ ] Lighthouse accessibility, best practices and SEO on the landing, reader,
      dashboard and completion screens.
- [ ] Remove test accounts and test activities from the production database.

## Already verified

- 102/102 scenes, 20 choices, 10 collectables and 16 achievements on a 500 km
  test journey.
- Feather gifted, keepsakes home, epilogue completed.
- Webhook, Realtime, sync-on-open and daily backstop.
- Completion medal, illustrated journal export and route map.
- Account deletion, idempotent grants and distance/order locks.
