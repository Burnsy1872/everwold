# Everwold content review — Phase 1

**Prepared:** 10 December 2026
**Source:** `Everwold_Creative_Handover_v1.6_Final_Map`
**Model:** `content/build/content.json` (103 scenes, 0 validation errors)

The source package is untouched. The transforms below live in the compiler and
are applied to the generated model. Please approve or amend the four items.

---

## 1. EN465 — title and body

**Current source title:** `A Traveller on the Valley Road`
**Proposed title:** `A Traveller at the Gate`

**Before**

```text
At Elsie’s gate, a hare with a travelling bag asked Rowan about the valley road.

“Perhaps I shall see you there,” he said.

*Later, on the valley road…*

The same hare caught up with the three companions. He recognised Pip’s purple
scarf and wished them a safe journey.

“I’m bound for Fernhollow myself,” he said, continuing ahead.

Pip waved until he disappeared around the bend.
```

**After (pending your final wording)**

```text
A hare with a travelling bag stopped at Elsie’s gate to ask about the valley
road. Rowan mentioned that the three companions were heading for Fernhollow
too.

“Then perhaps I shall see you on the road,” the hare said.

Pip wished him a safe journey.
```

**Why:** the original jumps forward to the valley road, then EN470 returns to
the night before departure. The simpler gate conversation keeps the order
linear. The later meeting is already reported by CH20’s Meanwhile scene.

---

## 2. EN480, EN485, EN490 — evening, not memory

The prose stays the same; only the developer-facing continuity label changes.

| Scene | Before | After |
| --- | --- | --- |
| EN480 | Memory of the final camp evening before sleep; Four named keepsakes | Later that evening at the final camp; four named keepsakes. |
| EN485 | Memory of the final camp evening before sleep; Conversation | Later that evening at the final camp; conversation. |
| EN490 | Memory of the final camp evening before sleep; Friendship | Later that evening at the final camp; friendship. |

**Why:** these scenes sit after CH20, which already contains the final camp.
Treating them as “later that evening” keeps the sequence linear instead of
framing them as flashbacks.

---

## 3. Stale approval labels

These lines are editorial/approval annotations, not story. They are removed
from the player-facing text:

- CH09: `**Act II — Secrets of the Elderwood: Complete upon approval**`
- CH13: `**Act III — Beyond the Shadows: Complete upon approval**`
- CH17: `Storyline complete, awaiting approval.`

The act transitions are now structural data in `acts`, so the app can render
“Act I complete / Act II unlocked” without exposing draft labels.

---

## 4. Embedded app UI

These printed cards are removed from the reading view. The app renders the
same achievements from `achievements`:

| Scene | Removed card |
| --- | --- |
| CH05 | The First Hundred |
| CH09 | Beyond the Mist |
| CH11 | Halfway Home |
| CH13 | Heart of Stone |
| CH15 | Among the Peaks |
| CH17 | Beyond the Mountains |
| CH19 | A Light to Guide You |
| CH21 | Completion screen (The Keeper of Three Lanterns) |

The CH21 completion screen is replaced by the app sequence: homecoming → final
journal → achievement/medal → epilogue.

---

## 5. Epilogue end matter

The `EVERWOLD / End of Book I / The adventure will continue...` block is kept
as `endMatter`, not story body. The app can render it as the closing card.

---

## Approval

- [x] EN465 title and body
- [x] EN480–490 continuity labels
- [x] Remove stale approval labels
- [x] Remove embedded achievement/completion UI
- [x] Keep epilogue end matter as a closing card

Approved by Scott on 10 December 2026. Phase 1 is complete.
