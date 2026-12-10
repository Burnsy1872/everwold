# Everwold content build report

Source package: `Everwold_Creative_Handover_v1.6_Final_Map`
Source ZIP SHA-256: `3398CE85E59B0F76DADD7ED73ACAB10796F699119722BD50E6373DE79D296679`
Schema: `1.0.0` · content `1.6` · canon `1.0`

## Counts

| Item | Count |
| --- | ---: |
| scenes | 103 |
| chapters | 21 |
| encounters | 80 |
| prologue | 1 |
| epilogue | 1 |
| choices | 20 |
| collectables | 10 |
| achievements | 16 |
| journalEntries | 16 |
| meanwhileEntries | 12 |
| routePoints | 11 |

## Validation

**Errors:** 0

- None.

**Warnings:** 3

- Early journal entries embedded in prose (e.g. CH03) are not in the journal extract.
- Art provenance and licensing are not verified.
- Illustrated-map waypoint pins are still pending.

## Presentation transforms

- 21 chapter slices parsed.
- 80 encounters linked to their parent chapter.
- 7 embedded achievement cards removed from player text.
- 1 completion screen removed from CH21.
- Act-complete blocks removed; the app renders act transitions from `acts`.
- Stale approval labels removed with the act blocks.
- Epilogue end matter retained as `endMatter`, not story body.

## Review diff

### 1. EN465 — valley-road flash-forward

**Title:** `A Traveller on the Valley Road` → `A Traveller at the Gate`

**Before**

```text
At Elsie’s gate, a hare with a travelling bag asked Rowan about the valley road.

“Perhaps I shall see you there,” he said.

*Later, on the valley road…*

The same hare caught up with the three companions. He recognised Pip’s purple scarf and wished them a safe journey.

“I’m bound for Fernhollow myself,” he said, continuing ahead.

Pip waved until he disappeared around the bend.
```

**After (approved 10 December 2026)**

```text
A hare with a travelling bag stopped at Elsie’s gate to ask about the valley road. Rowan mentioned that the three companions were heading for Fernhollow too.

“Then perhaps I shall see you on the road,” the hare said.

Pip wished him a safe journey.
```

**Why:** removes the jump forward to the valley road. The later meeting
is already reported by CH20’s Meanwhile scene.

### 2. EN480, EN485, EN490 — evening, not memory

| Scene | Before | After |
| --- | --- | --- |
| EW_B01_EN480 | Memory of the final camp evening before sleep; Four named keepsakes | Later that evening at the final camp; four named keepsakes. |
| EW_B01_EN485 | Memory of the final camp evening before sleep; Conversation | Later that evening at the final camp; conversation. |
| EW_B01_EN490 | Memory of the final camp evening before sleep; Friendship | Later that evening at the final camp; friendship. |

**Why:** keeps the final camp sequence linear after CH20. The prose is
unchanged; only the developer-facing continuity label moves.

### 3. Stale approval labels

**Removed from player text:**

- CH09: `**Act II — Secrets of the Elderwood: Complete upon approval**`
- CH13: `**Act III — Beyond the Shadows: Complete upon approval**`
- CH17: `Storyline complete, awaiting approval.`

The act transitions are now structural data, not prose. See the
`acts` array in `content.json`.

### 4. Embedded app UI

These were removed from the reading view and are rendered by the app:

| Scene | Removed card |
| --- | --- |
| EW_B01_CH05 | The First Hundred |
| EW_B01_CH09 | Beyond the Mist |
| EW_B01_CH11 | Halfway Home |
| EW_B01_CH13 | Heart of Stone |
| EW_B01_CH15 | Among the Peaks |
| EW_B01_CH17 | Beyond the Mountains |
| EW_B01_CH19 | A Light to Guide You |

### 5. CH21 completion screen

The embedded completion UI is removed from the chapter. The app owns the
sequence: homecoming → final journal → achievement/medal → epilogue.
See the `completion` object in `content.json`.

### 6. Epilogue end matter

The `EVERWOLD / End of Book I / The adventure will continue...` block is
retained as `endMatter` on the epilogue scene, not as story body.

## Pending

- Illustrated-map waypoint pins (x/y) are not authored yet.
- Early journal entries embedded in prose (e.g. CH03) are not in the journal extract.
- Art provenance and licensing are not verified.
