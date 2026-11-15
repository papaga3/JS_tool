# Where monsters live (spawn data)

Every `*.json` file in this folder is loaded at startup (through `ItemSource`) and merged into the monsters of
`monsters/*.json` by key (`src/data/itemCatalog.ts`, `withSpawns`). Each entry needs a `key` (a duplicate throws)
that **must be a monster's key** (an unknown key throws). A monster's own `terrains` / `encounter_level` /
`frequency` (in its `monsters/*.json` entry) win over the ones here.

## `bfrpg_spawn.json`: the BFRPG bestiary (235 monsters)

**Generated, don't edit by hand:** `python scripts/convert_bfrpg_monsters.py` writes it together with
`monsters/bfrpg_monsters.json`.

- **Open Game Content, Open Game License 1.0a.** Derived from Wizardawn's Basic Fantasy data file
  (© 2006–2026 Wizardawn Entertainment; `docs/reference/wizardawn/`). It is kept **apart from
  `bfrpg_monsters.json` (CC BY-SA 4.0)** so the two licences don't mix. The licence, the designation of Open
  Game Content and the Section 15 notices ship with the app: `public/licenses/OGL-1.0a.txt` (linked from the
  Credits window). **A change to what is Open Game Content must be reflected there.**

## Fields

| Field | Required | What |
|---|---|---|
| `key` | yes | The monster's key. |
| `terrains` | no | Terrain keys from `terrain/*.json` where it lives. |
| `encounter_level` | no | The level it is met at (whole number ≥ 0). |
| `frequency` | no | How often it turns up among monsters of its level: higher = more often (whole number ≥ 1). |
