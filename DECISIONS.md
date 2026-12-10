# Everwold — Phase 0 decisions

**Status:** Phase 0 confirmed by Scott, 10 December 2026
**Date:** 10 December 2026
**Scope:** decisions and boundaries only. No application code.

## Confirmed 10 December 2026

- **Sports:** foot only for v1.
- **Free sample:** prologue + Chapter I, no signup.
- **Scene order:** a small edit is approved in principle; exact diff in Phase 1.
- **Domain:** `everwold.app` (registry check on 10 Dec 2026 returned no record — likely available; confirm at a registrar).

---

## 1. Hard boundaries

These are not negotiable without an explicit decision to reopen them.

- **Wayfarer is untouched.** No changes to its repo, Supabase project, Strava
  application, Cloudflare deployment, database, edge functions or theme packs.
  No shared secrets, users, tables or deployments.
- Everwold is a **separate app**: separate repo, separate Supabase project,
  separate Cloudflare project, separate Strava account and API application.
- The Wayfarer codebase is a **reference**, not a dependency. Copy generic
  infrastructure patterns only. Never copy Mount Doom content, prose, map or
  oaths.
- The creative handover package is **read-only source**. Story changes require
  Scott’s approval and a versioned note.
- No leaderboards, cross-user comparisons or exposure of one athlete’s Strava
  data to another.

---

## 2. Product decisions

| Area | Decision | Status |
|---|---|---|
| Product | Public, multi-user story-first fitness companion | Locked |
| Name | **Everwold** | Locked |
| Story | Book I — *The Long Road Home* | Locked |
| Positioning | A novel that unfolds as you train; not a branching game | Proposed |
| Audience | Runners and walkers first; cyclists later if pacing is settled | Locked |
| Accounts | One journey per account for v1 | Proposed |
| Auth | Supabase email magic link | Proposed |
| Free sample | Prologue + Chapter I, readable without signup | Locked |
| Full story | App-first; do not publish the whole book as a serial first | Proposed |
| Journey start | Fresh start at connection; no long backdate | Locked |
| Sports | Foot only in v1: run, trail run, walk, hike | Locked |
| Choices | Optional reflections; saved server-side; never gate progress | Proposed |
| Achievements | Server-recorded, idempotent, hidden where specified | Proposed |
| Collectables | Server-recorded; feather has a `gifted` transition at CH13 | Proposed |
| No penalty | No streaks, deadlines, speed targets or rest-day punishment | Locked |
| Distance | Kilometres are kilometres; the story does not redefine them | Locked |

### Why foot-first

500 km is roughly six months at 20 km/week, three months at 40, a year at 10 —
a good season for a walker or runner. For a cyclist it is three to six weeks.
The story is a walking journey; foot-first protects the pacing. Wheel can be
added later as a deliberate decision, not by accident.

### Why fresh start

Wayfarer allows backdating up to 12 weeks. That is safe for a 2,863 km Mount
Doom. For a 500 km Everwold it would let a new user unlock 200–400 km of story
on day one. v1 starts at connection. A short backdate (7 days) can be added
later if it proves useful.

---

## 3. Platform decisions

| Area | Decision | Status |
|---|---|---|
| Repo | New repo at `C:\Users\burns\dev\everwold` | Locked |
| Hosting | Cloudflare Workers/Pages | Proposed |
| Domain | `everwold.app` (registry check: likely available; confirm at registrar) | Chosen |
| Backend | New Supabase project, EU West / Ireland | Proposed |
| Database | New schema, RLS on every table | Proposed |
| Strava | **New Strava account** with its own subscription and API application | Proposed |
| Strava callback | New Supabase edge function URL | Proposed |
| Secrets | Strava client secret and service role only in Supabase env | Locked |
| Content | Compiler turns the package into a typed scene model | Proposed |
| Art | WebP at runtime; PNG originals kept out of the bundle | Proposed |
| PWA | Offline shell and cached scene text/art | Proposed |

### Strava account, not just a Strava app

Wayfarer’s setup notes state that Strava allows **one API application per
account**. So Everwold needs its own Strava account, with its own API
application, name and icon. That also gives Everwold its own rate-limit
capacity. Scott has confirmed he is happy to create this.

### Schema direction

Even with one journey per account, model the journey explicitly from day one:

- `profiles` — identity, display name
- `journeys` — user, theme, start date, sports, created_at
- `strava_links`, `strava_tokens`, `activities` — copied from the Wayfarer pattern
- `scene_progress` — journey, scene id, unlocked/read timestamps
- `choice_saves` — journey, choice id, option id, saved_at
- `collectable_grants` — journey, collectable id, status, timestamps
- `achievement_grants` — journey, achievement id, earned_at

Every grant table gets a unique key so duplicate sync, replay or reload cannot
duplicate an award. Distance unlocks scenes; **reading completes them**.

---

## 4. Content decisions

| Area | Decision | Status |
|---|---|---|
| Canon | Canon Lock v1.0 is authoritative | Locked |
| Presentation | Strip editor/approval labels from player-facing text | Required |
| Embedded UI | Remove achievement cards and completion UI from the reading view | Approved in principle |
| CH21 | App owns: homecoming → final journal → badge/medal → epilogue | Approved in principle |
| Journal export | Needs explicit extraction model; do not scrape headings | Proposed |
| Map pins | Author 11 coordinates on the illustrated map by hand | Proposed |
| Encounter variety | One optional editorial pass, later | Open |
| 465/470/480–495 order | Small edit approved in principle; exact diff in Phase 1 | Approved |

### The three content wrinkles — resolved approach

1. **Stale approval labels.** CH13 ends “Complete upon approval”; CH17 ends
   “Storyline complete, awaiting approval.” These must not reach players.
2. **Embedded app UI.** CH05/09/11/13/15/17/19 contain achievement cards; CH21
   contains the completion screen. The app should render these, not the prose.
3. **The final sequence.** Approved in principle:
   - EN465 returns to the simple “traveller at the gate” conversation. No
     flash-forward. The later meeting on the valley road stays reported by
     CH20’s “Meanwhile in Fernhollow”.
   - EN480–490 are relabelled as **later that evening at the final camp**, not
     “memories”, so the order is linear after CH20.
   - EN495 remains “before the dawn” and leads directly into CH21.

These are presentation and ordering changes, not story rewrites. The exact
side-by-side diff will be reviewed in Phase 1 before the compiler applies it.

---

## 5. Non-goals for v1

- No Wayfarer changes.
- No shared database or auth with Wayfarer.
- No leaderboards or social graph.
- No branching narrative or choice-gated progress.
- No new lore, characters or mysteries.
- No multi-story account UI beyond the one Everwold journey.
- No wheel/foot weighting until a deliberate pacing decision.

---

## 6. Open decisions for Scott

1. **Strava account.** Which email should own the new Strava account and API
   application? The consent screen should say “Everwold”.
2. **Launch shape.** Private alpha size (5–10?), then an open beta cap.
3. **Legal.** Who is the data controller for privacy/terms: Scott personally or
   a company? Needed before public launch, not before the build.
4. **Art provenance.** Confirm rights for all chapter, badge, collectable and map
   art before public launch.
5. **Domain purchase.** Register `everwold.app` and point it at Cloudflare. The
   registry check found no record, but availability is only confirmed at
   purchase.

---

## 7. Phase 0 exit criteria

- [x] Wayfarer boundary written down.
- [x] Product defaults proposed and confirmed.
- [x] Platform direction proposed.
- [x] Content wrinkles identified and approach approved.
- [x] Scott confirms the proposals (10 December 2026).
- [x] Domain chosen: `everwold.app` (registry check: likely available).
- [x] No code written yet.
- [ ] Strava account email and app name confirmed (Phase 2 setup).

Phase 0 is complete. Phase 1 was approved by Scott on 10 December 2026; the
content model, validator and review are in `content/`. Phase 2 scaffold is now
in place and waiting for the new Supabase project, Strava account and Cloudflare
deployment.

---

## 8. Phase summary

| Phase | Deliverable | Gate |
|---|---|---|
| 0 | This charter | Confirmed 10 Dec 2026 |
| 1 | Validated, typed scene model + review diff | Content approved |
| 2 | New repo, Supabase, Strava app, Cloudflare deploy | Auth + sync works |
| 3 | Phone-first UX spike: prologue, CH01, one encounter, one choice | “Feels right” |
| 4 | Vertical slice: distance → queue → read → grant → persist | Loop works |
| 5 | All 101 scenes, choices, collectables, achievements, completion | Book I playable |
| 6 | Sync edge cases, replay, deletion, offline, accessibility | Beta-ready |
| 7 | Private alpha, then public beta | Launch |

**Critical path:** decisions → content model → UX spike → vertical slice → full
import. Strava integration runs in parallel; OAuth must not block the story.
