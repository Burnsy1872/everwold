# Everwold — Collectables and inventory v0.1

Design draft; no changes to locked prose.

## Collection design

Four permanent keepsakes, one gifted object and five memory records. Memory records are not assertions of current possession. All are unlocked on reading the relevant scene; no choice, extra distance or streak required.

## Catalogue

### Woodland feather — 25 km

ID: `EW_B01_COL_FEATHER` · gift · `EW_B01_CH02`

A little feather from the first days together, later given to Corvin in friendship.

Artwork brief: Small ordinary woodland feather, muted brown and cream; not a raven feather.

Transition: {'milestone_id': 'EW_B01_CH13', 'status': 'gifted'}

### Smooth pebble — 25 km

ID: `EW_B01_COL_PEBBLE` · memory · `EW_B01_CH02`

An unusually smooth pebble that caught Pip’s attention. Its later whereabouts are not established.

Artwork brief: Small rounded grey pebble.

Transition: None; historical record only.

### Tiny hat acorn — 25 km

ID: `EW_B01_COL_NATURAL_ACORN` · memory · `EW_B01_CH02`

A natural acorn shaped rather like a tiny hat. Not the carved gift from Mosswick.

Artwork brief: Natural acorn with distinctive cap.

Transition: None; historical record only.

### Wooden acorn — 50 km

ID: `EW_B01_COL_WOODEN_ACORN` · keepsake · `EW_B01_CH03`

A gift from a young squirrel in Mosswick, remembering the kindness of strangers.

Artwork brief: Tiny hand-carved wooden acorn.

Transition: {'milestone_id': 'EW_B01_CH21', 'status': 'home_collection'}

### Bronze leaf pendant — 125 km

ID: `EW_B01_COL_BRONZE_LEAF` · keepsake · `EW_B01_CH06`

Found among the ruins along the ancient road. A little reminder of those who travelled before.

Artwork brief: Weathered bronze leaf pendant, no glow.

Transition: {'milestone_id': 'EW_B01_CH21', 'status': 'home_collection'}

### Three-seat wooden boat — 200 km

ID: `EW_B01_COL_BOAT` · keepsake · `EW_B01_CH09`

Rowan earned this little boat for Pip by repairing a railing in Reedhaven. Three seats for three friends.

Artwork brief: Miniature carved wooden boat with exactly three seats.

Transition: {'milestone_id': 'EW_B01_CH21', 'status': 'home_collection'}

### Traveller’s token — 250 km

ID: `EW_B01_COL_TOKEN` · keepsake · `EW_B01_CH11`

A bronze disc from the Sunken City, bearing seven leaves. A reminder that someone may be waiting for you. It is not magical.

Artwork brief: Weathered circular bronze disc with seven-leaf emblem, no glow.

Transition: {'milestone_id': 'EW_B01_CH21', 'status': 'home_collection'}

### A stone for someone — 275 km

ID: `EW_B01_COL_CAIRN` · memory · `EW_B01_CH12`

The companions leave stones at a remembrance cairn. Pip remembers her mother.

Artwork brief: Small cairn of ordinary stones, no magical effects.

Transition: None; historical record only.

### A light for home — 450 km

ID: `EW_B01_COL_LANTERN` · memory · `EW_B01_CH19`

A shared brass lantern dedicated to those waiting at home and to Hazel.

Artwork brief: Warm brass lantern with ordinary flame.

Transition: None; historical record only.

### Two little foxes — 500 km

ID: `EW_B01_COL_FOXES` · memory · `EW_B01_CH21`

Rowan gives Finn and Rosie the wooden foxes he carved along the journey.

Artwork brief: Two small hand-carved wooden foxes, distinct sizes.

Transition: None; historical record only.

## Interface

Backpack: four keepsakes plus feather until gifted. Memories: five illustrated records and optional choice reflections. Gift history: feather remains visible after transfer. At home, move four keepsakes to a home collection view; this is a UI state, not a claim that Pip has already placed them on a shelf. Hide locked titles and art. No trading, selling, rarity tiers, capacity or random drops.

## Continuity exclusions

Lost purse is not a reward. Scarf, staff, rope, journals and provisions are narrative equipment, not player collectables. Black feathers at 150 km and in the epilogue are mystery clues, never inventory. Cairn stones are left behind; lantern is a dedication, not a backpack item. Rowan’s foxes belong to his children. The early pebble and natural acorn have no established later fate; do not invent one.

## Persistence and testing

Use adventure ID plus collectable ID as unique key. Process story completions in order, transactionally; repeat reads and sync retries must not duplicate grants. Replay of choices cannot mutate saved state. Keep choice reflections separate from canon journal. Test skipped choices, bulk distance sync, replay, gift at 300 km, and four keepsakes at 500 km. Do not revoke read rewards on activity correction without a separately approved progression policy.

## Verification and decisions

Referenced milestones exist in master v0.2. Four keepsakes match manuscript v0.4 and Story Bible. Twenty choice records imported unchanged. Memory cards and home collection UI are proposed additions; artwork not generated and runtime not implemented.
