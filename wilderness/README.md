# Wilderness data

Data for wilderness adventures on the world map (DESIGN_NOTES "Wilderness adventures and the world map").
Every `*.json` file in each sub-folder is loaded (bundled at build time, `src/data/wildernessData.ts`); each
entry needs a unique `key` (a duplicate throws). All text here is our own (original, committable). The
event tables are elsewhere: `src/data/wilderness/events_placeholder.json` (original) or the user's private
`ref/sh/wilderness_events.json` (gitignored, never committed).

## `feature_types/`: what a hex feature can be

When the feature threshold triggers, the **feature type** is rolled (ruin, natural, structure, settlement,
dungeon: 20 % each), then a **sub-type** of that type by `weight`.

| Field | Required | What |
|---|---|---|
| `key` | yes | Unique id. Flavor `tags` name these keys. |
| `type` | yes | `ruin`, `natural`, `structure`, `settlement` or `dungeon`. |
| `name` | yes | Shown on the map ("Ruined temple", "Hot spring"). Settlements get a generated name instead. |
| `weight` | yes | Chance weight within its type (settlements: hamlet 45, village 35, town 15, metropolis 5). |
| `explore` | no | Structures: `true` = can be explored once (whole day) on the ruin table, with "active" content flavor. |
| `special` | no | Structures: `road_inn` (rest and food) or `trade_post` (buy and sell). |
| `hazard_save` | no | Natural features: the default save against their hazard (a save key from `src/rules/rolls.json`). |
| `gems` | no | Natural features: `true` = the Explore result 19 gives 1d3 costly gems instead of a potion (mineral deposit). |

## `flavor/`: descriptive lines

| Field | Required | What |
|---|---|---|
| `key` | yes | Unique id. |
| `set` | yes | `details` (exterior of ruins and structures), `natural` (exterior of natural features), `settlement`, or `content` (what investigating / exploring finds when nothing else happens). |
| `column` | yes | `details`: `builder`, `reason`, `past_event`, `current_state`, `walls`, `towers`, `adornments`, `other`. `natural`: `appearance`, `sound_smell`, `traces`. `settlement`: `people`, `livelihood`, `sight`. `content`: `ruin`, `active` (lived-in structures), `natural`. |
| `text` | yes | The line. |
| `tags` | no | Feature sub-type keys this line fits. **Untagged lines fit everything**; tagged lines only appear for those sub-types (flavor must fit the feature, user). |

Ruins get builder, reason, past event, current state and one look (walls, towers, adornments or other);
structures get builder, reason and two looks (they are lived in, so no past event or current state).
Settlement mood (welcoming / wary / hostile) is rolled in code because it sets the base heat (0 / 2 / 3).
