# Effects: `effect.json`

Status effects and other effects. **Potions and spells apply effects by key**, so the same effect can come
from either (the fly spell and the potion of flying both apply `flying`). When adding a spell or potion,
**reuse an existing effect if it does the same thing**. Effects stack: the same key can be active several times.

Descriptions should say what the effect actually does (not "as the X spell"), since they're shown on the
Status line whatever the source.

| Field | Required | Meaning |
|---|---|---|
| `key`, `name` | yes | Id, and the name shown on the Status line. |
| `description` | no | What it does, in plain words (shown in tooltips and info windows). |
| `instant` | no | `true` = happens once and doesn't become a status (e.g. healing). Default: lasting. |
| `effect` | yes | Mechanics object (see below), or `null` for effects that are only described (the DM resolves them). |

## Mechanics (`effect` object, all fields optional)

| Field | Meaning | Used by |
|---|---|---|
| `heal` | Instant healing dice. The **total** is read through the Scarlet Heroes damage table (2–5 → 1, 6–9 → 2, 10+ → 4). | healing, regeneration |
| `heal_per_level` | Added to the `heal` roll per caster level, before the table lookup. | serious healing (2d6 + 1/level) |
| `heal_all_but` | Instant: HP goes to max minus this roll, read through the Scarlet Heroes damage table like all healing (never down). | full healing (the heal spell: all but 1d4) |
| `removes` | Instant: ends every active status with these keys. | cures (blinded, diseased, cursed, petrified…) |
| `bonus_AC` | Added to Armor Class. Negative = penalty. | invulnerable (+2), shielded (+3), blinded (−4) |
| `attack` | Added to every attack roll (shown in Attack Bonus). Negative = penalty. | heroism, blessed (+1), baned (−1) |
| `melee_attack` / `melee_damage` | Added to melee **and thrown** attacks / damage. Shown in Attack Bonus and the weapons tray. | giant strength, growth (+5/+5) |
| `temp_hit_dice` | Temporary hit dice; damage comes off them first (the DM tracks them). Shown next to HP. | heroism |
| `by_class_level` | `[{ "class", "max_level", "attack"?, "temp_hit_dice"? }]`: overrides for a class at or below a level. The first match wins. | heroism (Fighter levels 1–3 / 4–5 / 6–7) |
| `by_caster_level` | `[{ "min_level", <stat fields> }]`: overrides from a caster level. The highest row reached wins. The caster level is stored on the status when a spell is cast (it defaults to the hero's level). | blessed, baned (±2 from caster level 7) |
| `checks` | Added to every **check and save** (2d8 rolls that aren't attacks). | sick (−2) |
| `ranged_attack` | Added to ranged (missile) attack rolls. | snow blind (−4) |
| `travel_speed` | Added to world-map travel speed %. | sick (−50) |
| `no_foraging` | `true`: no foraging, hunting or fishing while active. | snow blind |
| `save` | `{ "dc", "who", "roll"? }`. `who: "drinker"`: the hero rolls automatically (**2d8** + ability mod + trait/specialist bonuses ≥ DC, `roll` = a save key from `src/rules/rolls.json` such as `"constitution_save"`); **a success resists the effect**. `who: "target"`: the affected creature saves; the DM rolls. | control potions (target, DC 13), poison (CON, DC 13), delusion (WIS, DC 13). 2d8 DCs: Simple 9, Average 11, Hard 13, Extreme 15, Heroic 17 (`DIFFICULTIES` in `src/rules/rolls.ts`) |

**Stacking:** effect instances stack, but **the same stat doesn't**: the highest bonus counts (two potions
of giant strength still give +5), and only the worst penalty counts (blinded twice is still −4). A bonus and
a penalty to the same stat combine (blessed and blinded: +1 − 4 = −3). Different stats combine.

**Durations:** a status stores `duration: {amount, unit}` (potions: turns; spells: rounds, minutes, turns,
hours, days or years). Only statuses with `untilDay` (wilderness events: sick, snow blind) end on their own,
when the world-map clock reaches that day; the others aren't counted down yet.

`encumbered` is rule-driven: it's applied automatically while carrying more than capacity, and can't be
removed by hand.

This file is imported directly (it doesn't go through the item catalog).
