# Everwold provenance

Recorded 11 December 2026.

## Story and world

The Everwold story, characters, world and route are original work by Scott Burns.
No third-party story IP is used.

## Artwork

Chapter illustrations, achievement badges, collectable cards, the illustrated
map and the completion medal are AI-generated. Scott confirmed on 11 December
2026 that commercial use is permitted for the generated assets.

The supplied files are in `content/source/05_ARTWORK`. The app uses the WebP
copies in `public/assets`. The completion medal is rendered with a transparent
background at build time; the source file is unchanged.

## Fonts

Self-hosted under the SIL Open Font License 1.1:

- **Cinzel** and **Cinzel Decorative**
- **EB Garamond**
- **Alegreya**

Font files are in `public/assets/fonts`. They are loaded locally; the site makes
no third-party font requests.

## Code

The Everwold application, content compiler and Supabase functions are written for
this project. Generic infrastructure patterns were adapted from Scott’s Wayfarer
project; no Wayfarer story content, map or prose is used.

Runtime dependencies: Supabase JS from `esm.sh`, Cloudflare Workers static
assets, Supabase Auth/Postgres/Edge Functions, and the Strava API.

## Not covered

This record is not a trademark, copyright or licensing opinion. Confirm
“Everwold” trademark/domain availability separately before a public launch.
