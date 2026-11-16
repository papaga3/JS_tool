# Dungeons: `dungeon/*/*.json`

Our own lists for dungeon adventures (design: DESIGN_NOTES "Dungeon adventures"; loaded by
`src/data/dungeonData.ts`, checked by `resolveDungeonData` in `src/rules/dungeonData.ts`). Each folder loads
**every `.json` file** in it; each file is a JSON array; every entry needs a unique `key` within its folder.
All entries are original (the Scarlet Heroes tables are only kept privately in `ref/sh/`). Lists are rolled with
a die the size of the list, so entries can be added or removed freely.

| Folder | Entry | Fields |
|---|---|---|
| `category/` | Dungeon category | `key`, `name`, `d10` (`[low, high]`, the five ranges cover 1–10), `floor`, `wall` (tile paths under `public/assets/`, used on the room battle map). |
| `type/` | Dungeon type (flavor) | `key`, `category`, `name`, `stairs`: which way extra levels go: `up` (towers), `down` (caves, crypts) or `either` (50/50 each time). |
| `room/` | Room type | `key`, `category`, `name`, `decor`: list of `{sprite, terrain, count}`; `sprite` a PNG under `public/assets/`; `terrain` what it is on the battle map (`none`, `water`, `wall`, `difficult`, `partial_cover`, `heavy_cover`); `count` a number or dice ("1d3"). |
| `size/` | Size row (d12) | `key`, `d12` (1–12, each once), `parts` (wings: number or dice), `locations` (per wing: dice, e.g. "1d10+5"), `small` (true: always one denizen type). |
| `role/` | Generic stats of a role, used when a denizen role has no BFRPG monster | `key` (`basic`, `minion`, `beast`, `elite`, `mage`, `boss`), `name`, `hit_dice` and `attack_bonus` (numbers or T: "T", "T+3"), `armor_class` (ours: 20 − SH AC), `damage`, `attacks` (per round), `morale`, `skill_bonus`, `movement` (feet), `caster_class` (the mage), `token`, `avg_hd` (optional, denizen roles: each new dungeon picks a BFRPG monster of HD `avg_hd` ± 1 for the role, terrain monsters first; without it the generic stats are used). |
| `feature/nature/` | Feature nature | `key`, `name`, `kind` (`creature` rolls a motivation, `object` a quality), `group` (which `specific` entries fit), `spawn` (`npc`: made with the NPC generator; `terrain_monster`: a monster of the hex's terrain). |
| `feature/quality/`, `feature/motivation/` | Second roll | `key`, `text`, `mechanic?`. |
| `feature/specific/` | Specific detail | `key`, `group`, `text`, `mechanic?`. |
| `special_ability/` | Monster special ability | `key`, `name`, `text`, `mechanic`. |

## Mechanics

`mechanic` is `{type, …}`; entries without one are flavor. Features: `boss_surprise`, `hazard`,
`collapse {locations}`, `random_spell`, `save_or_die`, `map_clue {check?}`, `lair {roles}`,
`blocks_exit {turns?, noisy?}`, `valuable {value_cp, worthless_chance?, heavy?}`, `snare {turns}`,
`secret_door {check, new_room?}`, `hunt_boss {chance_per_room}`, `sabotage {locations}`, `reroll_wounded`,
`extra_treasure_check`, `weak_floor {damage}`, `new_place`, `magic_scroll {chance}`. Special abilities:
`damage_step`, `extra_attacks {per_hd}`, `poison_first_hit`, `spell {class}`, `dies_hard`, `reroll_magic_saves`,
`ambush_perception`, `disease {days}`, `morale {value}`, `ruin_gear`, `lingering {damage}`, `ac {amount}`,
`fray_penalty {amount}`, `frenzy`, `gilded {value_cp}`, `teleport`, `warded`, `enslave`. Dice may use T
(`Td6*10000`). Money is cp.

## Denizens

The denizen table (basic type with minion, elite, boss, mage and civilian roles) is the user's private
transcription `ref/sh/dungeon_denizens.json` when present, else our own list
`src/data/dungeon/denizens_placeholder.json` (20 original types, 2026-11-16): `{denizens: [{key, name, roles: {basic, minion, elite, boss, mage,
civilian: {name, monster?}}}]}`. The role monsters of a new dungeon are picked by `avg_hd` (see `role/`);
`monster` (a BFRPG key) only matters for dungeons saved before 2026-11-16.
