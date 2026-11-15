# Terrain types

Every `*.json` file in this folder is loaded at startup (through `ItemSource`) and merged into one list of
terrain types. Each entry needs a unique `key` (a duplicate throws). Rules: `src/rules/terrains.ts`
(`resolveTerrain`, `allTerrains()`, `findTerrain()`).

One list for the whole game (user, 2026-11-14): the battle map uses it now; the world map and dungeon crawl
will reuse it later. Monsters name the terrains they live in (`terrains` in `monsters/*.json`).

The wilderness list and its two-letter codes follow Wizardawn's BFRPG data file; `city` is our own (urban
fights). Descriptions and battle map recipes are our own. **The terrain names and codes taken from Wizardawn are
Open Game Content (OGL 1.0a)**: the licence, designation and notices ship in `public/licenses/OGL-1.0a.txt`
(see `docs/reference/wizardawn/SOURCE.md`); update that file if you add Open Game Content.

## Fields

| Field | Required | What |
|---|---|---|
| `key` | yes | Unique id (snake_case). Monsters' `terrains` use it. |
| `name` | yes | Shown to the player. |
| `code` | no | Wizardawn's terrain code (two capital letters, e.g. `"PF"`), or `null`. The monster converter maps the codes in Wizardawn's file to keys through this field: **a code it meets must exist here**. |
| `climate` | yes | `"any"`, `"temperate"`, `"cold"` or `"tropical"`. |
| `setting` | yes | `"urban"`, `"underground"`, `"wilderness"` or `"water"`. |
| `description` | yes | One line, in your own words. |
| `battle_map` | yes | How the battle map generator lays it out (below). |

### `battle_map`

| Field | Required | What |
|---|---|---|
| `layout` | yes | `"dungeon"` (a room with stone walls all round), `"street"` (buildings along the top and bottom, cut by alleys) or `"outdoor"` (open ground). |
| `features` | no | Blobs of each square terrain **per 100 squares**: `wall` (boulders, cliffs, wall blocks; up to 2×2), `heavy_cover` (trees, pillars: −4; single squares), `partial_cover` (bushes, crates: −2; up to 2×2), `difficult` (rubble, mud, snow: double cost; up to 3×3). They land on floor squares only. |
| `pond_chance` | no | 0–1: chance of one pond (outdoor), pool (dungeon) or two-square canal across the street (street). Default 0. |
| `water_patches` | no | Small water patches (up to 3×3) per 100 squares, e.g. swamps. Default 0. |
| `water_heavy` | no | `true`: the map is always **more than 70% water** (lakes, sea), as when a swim-only monster fights. Default `false`. |

## Example

```json
{
  "key": "forest",
  "name": "Forest",
  "code": "PF",
  "climate": "temperate",
  "setting": "wilderness",
  "description": "Woods of the temperate lands: trunks, thickets and fallen logs.",
  "battle_map": { "layout": "outdoor", "features": { "heavy_cover": 7, "partial_cover": 5.5, "difficult": 3.3, "wall": 0.5 }, "pond_chance": 0.3 }
}
```
