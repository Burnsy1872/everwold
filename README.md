# Everwold

A public, story-first fitness companion.

**Book I — The Long Road Home.** Each athlete connects Strava; their own
accumulated distance advances a personal, serialised journey through an original
woodland fantasy. One story per account. No leaderboards.

## Status

**Phase 6 — hardening in progress.** The full path, completion, route map and
self-contained illustrated journal are live. The journal embeds its images, the
last journey is cached for offline display, and [LAUNCH.md](LAUNCH.md) tracks the
remaining launch gates.

The site is live at <https://everwold.app>. Wayfarer is untouched.

Remaining: art provenance, public-launch legal/Strava gates and the final QA pass.

- [Phase 0 decisions](DECISIONS.md)
- [Setup guide](SETUP.md)
- [Launch checklist](LAUNCH.md)
- [Private alpha invitation](ALPHA_INVITE.md)
- [Progress review deck](review/progress-review.html)
- [Provenance](PROVENANCE.md)
- [Preliminary legal review](LEGAL_REVIEW.md)
- [Content review for Scott](content/REVIEW.md)
- [Content model schema](content/SCHEMA.md)
- [Build report](content/build/REPORT.md)
- [Supabase schema and functions](supabase/README.md)

## Boundaries

- **Wayfarer is untouched.** Its repo, Supabase project, Strava application,
  Cloudflare deployment and theme packs are not modified, shared or redeployed.
- Everwold is a separate app, separate backend, separate Strava account.
- The Wayfarer codebase is a reference. Copy generic infrastructure patterns
  only; never copy Mount Doom content, prose, map or oaths.

## Source material

The creative handover package (v1.6) is copied read-only into
`content/source/`. The compiler turns it into `content/build/content.json`.
`scripts/sync_public.py` copies the model and app-facing art into `public/`.

## Deployment

Every push to `main` deploys the static site to the Cloudflare Worker `everwold`
through GitHub Actions (`.github/workflows/deploy.yml`). The custom domain is
`https://everwold.app`.

## Local preview

```powershell
python scripts/build_content.py
python scripts/sync_public.py
cd public
python -m http.server 8123
```

Open <http://localhost:8123>. To preview a specific scene without an account
(local only):

```text
http://localhost:8123/?preview=EW_B01_CH01
```

To preview the signed-in journey dashboard at a given distance (local only):

```text
http://localhost:8123/?demo=42
```

To preview the completion screen for the signed-in account (local only):

```text
http://localhost:8123/?completion=1
```

## Next

Phase 3 — the phone-first UX spike, once the new Supabase and Strava accounts
exist. Reading progress, choices and rewards follow in Phase 4.
