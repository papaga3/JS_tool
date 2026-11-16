# Traits: `traits/*.json`

Bought with trait points on the sheet (3 at level 1, +3 for a Thief, +1 per level after). A trait point can
instead be traded for 1 stat point (heroes of level 3+); stat points raise ability scores (`src/rules/statPoints.ts`). Every `.json` file here is loaded (same rules as
`items/`: arrays of entries with unique `key`s). Entries are checked at startup (`resolveTrait` in
`src/rules/traits.ts`): a bad entry stops the app with an error naming the trait.

There are two kinds of trait, set by `class`:
- **Generic** (`"class": "generic"`): any class may take it, e.g. hard laborer (`traits.json`).
- **Background** (`"class": "cleric"` etc.): only that class may take it, e.g. `cleric_trait.json`,
  `fighter_trait.json`, `magic_user_trait.json`, `thief_trait.json`. The
  name matches the class JSON's `class_name` ignoring case, spaces and underscores (`magic_user` = Magic User).
  If the hero changes class, a background trait of the old class stays taken but gives nothing (flagged in
  red on the sheet).

A background trait generally gives **2 roll bonus points per level** in total, e.g. +1 to two rolls (abbot:
religion and intimidation) or +2 to one (templar: melee attack). This is a design guideline, not checked.

| Field | Meaning |
|---|---|
| `key`, `name` | Id and display name. |
| `class` | `"generic"` or a class name (see above). Missing = generic. |
| `bonus.per_level_bonus` | Bonus entries multiplied by the trait's level. |
| `bonus.one_time_bonus` | Bonus entries applied once, at level 1 or higher. |

Bonus entries (in either list):

| Entry | Meaning |
|---|---|
| `{ "capacity": 20 }` | A numeric stat bonus: +20 lb carrying capacity (per level, if per-level). |
| `{ "roll_bonus": { "bonus_value": 1, "roll_type": ["religion_roll", "intimidation_roll"] } }` | +1 to each listed roll. Roll keys are in `src/rules/rolls.json` (e.g. `acrobatics_roll`, `melee_attack_roll`, `range_attack_roll`). |
| `{ "max_weapon_damage": "1d8" }` | Raises the class's weapon damage cap to 1d8 (`"none"` removes it). It never lowers a cap. Templar: a Cleric's 1d6 becomes 1d8. |
| `{ "money": { "dice": "1d4", "cp_per_point": 1000, "reason": "sold an antique item" } }` | **`one_time_bonus` only.** Money rolled and added to the purse the first time the character takes the trait: dice × `cp_per_point` cp (1000 = 10 gp, so this is 1d4 × 10 gp; default 1). Paid once per character: removing and re-adding the trait pays nothing (the character's `paidTraitMoney` remembers it). Historian uses it. |

Stacking: bonuses from different traits add up (abbot + inquisitor = +2 intimidation at level 1).
`melee_attack_roll` covers melee attacks only; thrown and ranged attacks use `range_attack_roll`.

Known stats: `capacity` (lb). A new stat needs code that reads it, and a label in `STAT_LABELS`
(`src/rules/traits.ts`).
