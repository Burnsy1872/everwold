# Everwold — Achievements and rewards v0.1
Design draft; eight locked story achievements retained, eight proposed additions.
## Achievement catalogue
| ID | Name | Category | Requirement | Hidden | Art brief |
|---|---|---|---|---|---|
| EW_B01_ACH_CH05 | The First Hundred | story | Complete Into the Elderwood at 100 km. | No | woodland trail and sunrise |
| EW_B01_ACH_CH09 | Beyond the Mist | story | Complete The Bells of Reedhaven at 200 km. | No | reed silhouettes and lantern |
| EW_B01_ACH_CH11 | Halfway Home | story | Complete The Sunken City at 250 km. | No | half-lit winding road |
| EW_B01_ACH_CH13 | Heart of Stone | story | Complete The Walls of Stonewatch at 300 km. | No | stone gate and hammer |
| EW_B01_ACH_CH15 | Among the Peaks | story | Complete Frostgate Pass at 350 km. | No | snowy watchtower |
| EW_B01_ACH_CH17 | Beyond the Mountains | story | Complete The Greenvale at 400 km. | No | green valley beyond peaks |
| EW_B01_ACH_CH19 | A Light to Guide You | story | Complete Lantern Hill at 450 km. | No | brass lantern on hill |
| EW_B01_ACH_CH21 | The Keeper of Three Lanterns | story | Complete The Long Road Home at 500 km. | No | three glowing lanterns |
| EW_B01_ACH_FIRST_STEP | The Road Begins | exploration | Discover your first short encounter. | No | small bootprint on leaf |
| EW_B01_ACH_MOSSWICK | A Kind Welcome | exploration | Reach Mosswick. | No | cottage and wooden acorn |
| EW_B01_ACH_STONES | The Whispering Circle | exploration | Discover the Whispering Stones. | No | seven stones, six blue lights |
| EW_B01_ACH_TREASURES | Little Things, Great Memories | collection | Discover all four permanent treasures. | No | four keepsakes in open backpack |
| EW_B01_ACH_FEATHER | A Feather for a Friend | discovery | Witness Pip’s gift to Corvin. | Yes | ordinary brown feather tied with thread |
| EW_B01_ACH_REFLECTION | A Thought Along the Way | reflection | Save your first optional choice reflection. | No | open notebook and quill |
| EW_B01_ACH_ENCOUNTERS | Every Little Moment | exploration | Read all eighty short encounters. | No | eighty small marks around a trail |
| EW_B01_ACH_EPILOGUE | Remember the First | discovery | Read the epilogue. | Yes | closed book beside a lantern |

## Implementation rules
- **evaluation:** After ordered scene completion, collectable transition or saved choice reflection; reconcile on reload. Distance sync alone does not grant story badges.
- **idempotency_key:** adventure_id; achievement_id
- **hidden:** Hide name, art and description until earned; no spoiler notifications.
- **progress:** No speed, streak, deadline, rest-day or purchase conditions. No achievement grants distance.
- **completion:** After CH21 homecoming and final journal, grant final badge and show completion UI; then enable epilogue.
- **optional:** Reflection badge optional; not required for completion or medal. All other badges obtainable without choices.
- **rewards:** Digital medal after CH21; Downloadable illustrated journal after CH21, with optional reflections only if saved; Epilogue unlocked without further exercise
- **reconciliation:** Persist earned awards; duplicate sync or replay must not duplicate awards. Activity corrections handled by future progression policy; do not silently revoke awards.

## Completion reward design
Digital medal: circular aged bronze, three lanterns, seven-leaf border, engraved EVERWOLD / THE LONG ROAD HOME / 500 KM. No golden Waystone imagery. Optional display name on share card only; no location or activity data by default. Journal export includes unlocked canonical entries, keepsake illustrations and selected optional reflections; exclude epilogue spoilers by default.
## Acceptance tests
- Sync across multiple thresholds: unlock scenes in order; award only after scene completion.
- Repeat sync, replay, reload: no duplicate awards.
- Skip all choices: homecoming, medal and epilogue remain available.
- Gift feather: badge awarded once, feather removed from active backpack but retained in discovery history.
- All four keepsakes: collection badge once.
- Read all 80 encounters: exploration badge once.
- Hidden achievements do not expose spoilers before earning.
- No activity for weeks: no loss of progress or badges.
- Complete CH21: journal then achievement and completion UI, epilogue available.
## Validation
16 unique achievement IDs; all referenced milestone and collectable IDs exist; 80 encounter requirements verified. No source files modified. Actual UI, artwork, export and runtime tests remain pending.
