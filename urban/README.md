# Urban adventure data

Lists the urban adventure plots draw from. Same rules as `items/` (see `items/README.md`):
**every `.json` file in a folder is loaded**, each file is a JSON array, and every entry needs a unique
`key` (snake_case, never shown) and a `name` (what the player sees). Add a new file or a new entry to
extend a list; no code change is needed.

| Folder | What | Used by |
|---|---|---|
| `location/` | Places in a city, a simple noun (`Inn`, `Market`…). | Plot 4 (disaster): where it happens. |
| `disaster/` | Disasters that strike a location (`Fire`, `Riot`…). | Plot 4 (disaster). |
| `crime_type/` | What the crime is (`Arson`, `Murder`…). | Plots 5, 7, 8 (crime). |
| `crime_location/` | Where the crime happens, a kind of place (`Business`, `Home`…). | Plots 5, 7, 8. |
| `witness/` | Who saw a crime that already happened (`Local`, `Hidden watcher`…). | Plots 7, 8. |
| `marginalized_group/` | The target's marginalized group (`Poor people`, `Religious minority`…). | Plot 8. |
| `inaction_reason/` | Why nothing was done about the crime (`Official bribes`…). May carry an `effect`. | Plot 7. |
| `fight_difficulty/` | Which foes a fight of a given difficulty brings (see below). | Urban fights. |
| `foe/` | The urban foes' stats (see below). | Urban fights. |

## `effect` (inaction reasons only, optional)

Rules a reason applies to the rest of the crime:

| Field | Meaning |
|---|---|
| `antagonist_min_power` | The antagonist is at least this strong compared with the hero: a UNE power key (`much_weaker`, `slightly_weaker`, `comparable`, `slightly_stronger`, `much_stronger`). *Culprit's status* uses `comparable` ("at least equal power to the hero"). |
| `no_witness` | `true`: the crime's witness is cleared (none). |

Origin of the entries:
- Locations: the user's list (2026-11-13). "Guid Hall" was read as **Guild Hall**.
- Crime types, crime locations, witnesses, inaction reasons: the user's lists (2026-11-13). **Smuggling
  and forgery** were added to the crime types by Claude (the list ended with "etc.").
- Marginalized groups: poor people, ethnic minority, religious minority are the user's; **foreigners,
  demi-humans and former convicts were added by Claude** ("etc.").
- Disasters: fire, riot, building collapse, flood, monster outbreak are the user's; **plague outbreak,
  magical accident and explosion were added by Claude** (the user's list ended with "etc."). Remove or
  change them freely.
- **3 more entries per list added by Claude (user, 2026-11-16):** locations bathhouse, city gate, docks;
  crime types poisoning, extortion, grave robbing; crime locations place of worship, waterfront, sewers or
  cellars; disasters famine, earthquake, great storm; marginalized groups the sick, unlicensed spellcasters,
  street orphans; witnesses a child, a drunkard, a rival criminal; inaction reasons the watch is
  overstretched, someone else was blamed, the victim kept silent (no `effect`).


## Urban fights (`fight_difficulty/`, `foe/`)

The user's tables (2026-11-14, from `excel/urbanFightDiff.xlsx`). A fight step rolls its difficulty,
**1d8 + ⌊T/2⌋** (+ the challenge's bonus); **a result above 11 uses the 11 row**. The rows must cover 1–11
exactly once (checked at load). Logic: `src/rules/urbanFight.ts`.

`fight_difficulty/` entries:

| Field | Meaning |
|---|---|
| `key` | Unique id. |
| `min`, `max` | The difficulty results this row covers (`2`–`3` for "2-3"). |
| `foes` | `[{ "foe": <foe key>, "count": <number or dice> }]`. The count may use T: `"1d4+T"`. At least 1 appears. |

`foe/` entries (each becomes a monster in the fight):

| Field | Meaning |
|---|---|
| `key`, `name` | Id and displayed name (singular: "Thug"). |
| `hit_dice` | HD = HP. A number or a T expression: `"T+2"`, `"2T"` (the sheet's `2*T`). At least 1. |
| `armor_class` | AC. |
| `attack_bonus` | A number or a T expression (`"T+4"`). |
| `damage` | Dice, e.g. `"1d8+2"`. One attack per action. |
| `morale` | 2–13. |
| `skill_bonus` | Added to its checks and saves. |
| `movement` | Feet per round (`20`). |
| `description` | Optional text. |
| `icon` | Optional: an icon file name in `public/icons/monsters/` (as for monsters, e.g. `"rat"`). |
| `token` | Optional: a token PNG path under `public/assets/` (as for monsters, e.g. `"dcss_tiles/monster/animals/grey_rat.png"`); the default token otherwise. |
| `caster_class` | Optional: makes the foe a spellcaster using this class's (`class_name`) spell slot table and spell list. It casts at **the hero's level**, with one random spell of the matching level per slot. In the fight the DM ticks a spell when it is cast. The Sorcerer uses `"Magic User"`. |
