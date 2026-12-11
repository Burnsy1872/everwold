# Everwold — launch checklist

Status: private alpha ready. The app is live at <https://everwold.app>; this list
tracks the alpha gate and the remaining public-launch gates.

Decisions recorded 11 December 2026:

- Private alpha first (5–10 athletes), then public.
- Artwork is AI-generated; commercial use confirmed by Scott.
- Data controller: Scott Burns.
- Account email will use `everwold.app` + Resend.
- Privacy and terms pages are drafted in `public/privacy.html` and
  `public/terms.html`.
- Stay **private/invite-only** until the Everwold name is cleared. Preliminary
  review found an existing MMORPG using the name (`LEGAL_REVIEW.md`); no public
  app-store or social marketing until a solicitor advises.

## Content and legal

- [x] Confirm provenance and commercial rights for the artwork
      (`PROVENANCE.md`).
- [x] Confirm the story and world are original and owned by Scott.
- [x] Confirm the self-hosted fonts are covered by their OFL licences.
- [x] Add a privacy policy and terms of use.
- [x] Name the data controller and a privacy contact on the pages.
- [x] State what Strava data is stored, why, and how account deletion works.
- [ ] Review privacy and terms with a legal professional before public launch
      (`LEGAL_REVIEW.md`).
- [ ] Clear the **Everwold** name before public launch. Preliminary review found
      an active MMORPG using the same name; solicitor clearance or rebrand
      decision needed (`LEGAL_REVIEW.md`).

## Alpha email and invitations

- [x] Enable **Cloudflare Email Routing** for `everwold.app`.
- [x] Add Scott’s destination inbox and create `hello@everwold.app` and
      `privacy@everwold.app`.
- [x] Create a **Resend** account and add `everwold.app` as a sending domain.
- [x] Add Resend’s DNS records in Cloudflare and verify the domain.
- [x] Create a Resend API key.
- [x] In Supabase Auth → SMTP, set:
      host `smtp.resend.com`, port `465`, username `resend`, password = API key,
      sender `Everwold <hello@everwold.app>`.
- [x] Turn **Confirm email** back on.
- [x] Add `https://everwold.app/reset` and `http://localhost:8123/reset`
      to Supabase Auth → URL Configuration → Redirect URLs.
- [x] Add the in-app **Forgot password?** flow and `/reset` page.
- [x] Test password reset end to end.
- [x] Test signup confirmation end to end.
- [x] Upgrade the Strava API app from single-player to 10 athletes.
- [ ] Invite 5–10 alpha athletes and watch sync, pacing and support.
- [x] Remove the test accounts before inviting the alpha.

## Strava

- [x] Decide the launch audience: private alpha first.
- [x] Upgrade the app to 10 athletes in the API dashboard.
- [ ] Submit the app for Strava review before public signup beyond 10 athletes.
- [ ] Check current rate limits and the API Agreement against expected traffic.
- [x] Webhook subscription created and documented (`strava-subscribe`).
- [x] Consent screen name, icon and website are Everwold.
- [x] Verify deauthorisation from Strava’s side removes tokens and stops syncing.
- [x] Confirm the private-activities scope is requested and explained.

## Supabase and auth

- [x] Turn **Confirm email** on and configure production SMTP.
- [x] Auth Site URL and redirects set to `https://everwold.app` plus localhost.
- [x] RLS reviewed; progress tables are read-only to the browser.
- [x] `strava_tokens` has no browser policies and no grants.
- [x] Account deletion cascades profiles, journeys, activities and progress.
- [x] Enable database backups and run a restore test.
- [ ] Rotate the Cloudflare API token and Supabase service-role key on a schedule.

## Production

- [x] `everwold.app` resolves with HTTPS; custom domain attached.
- [x] `www.everwold.app` set up and redirected to the apex.
- [x] `_headers` cache/security rules verified in production.
- [x] Cloudflare Builds disabled; GitHub Actions is the only deploy path.
- [x] OG image and social preview added.
- [x] PWA install and offline shell verified on Android (Chrome).
- [x] PWA install and offline shell verified on iPhone (Safari).
- [x] Support inbox delivery tested for `hello@` and `privacy@`; monitor Spam.

## QA

- [x] Full 500 km path re-run after the final content freeze.
- [x] Mobile reader, map, choices, collection and completion screen.
- [x] Multiple thresholds unlocked by one long activity, read in order.
- [x] Reload, replay, skipped choices and duplicate sync.
- [x] Account deletion tested.
- [x] Revoked Strava from Strava’s side; tokens cleared and the app showed disconnected.
- [x] Reconnected Strava; journey and sync survived.
- [x] Pro backups enabled; restore-to-new-project matched production row counts.
- [x] Lighthouse accessibility, best practices and SEO on the main screens.
- [x] Remove the remaining test account and test activity from production.

## Already verified

- 102/102 scenes, 20 choices, 10 collectables and 16 achievements on a 500 km
  test journey.
- Feather gifted, keepsakes home, epilogue completed.
- Webhook, Realtime, sync-on-open and daily backstop.
- Completion medal, self-contained journal export, route map and offline cache.
