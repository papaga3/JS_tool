# Item data

Game data the shop and sheet read. **JSON can't hold comments**, so each folder has a README like this one.

## Rules for every folder

- **Every `.json` file in a folder is loaded** (not subfolders). Add a file, such as
  `weapon/special_weapon.json`, and it appears in the game with no code change. The README files are ignored.
- Each file is a **JSON array** of entries, and every entry needs a unique **`key`** (snake_case, never
  shown to the player). A key used twice anywhere in the same folder stops the app with an error naming
  both files.
- `name` is what the player sees.
- **All costs are copper pieces (cp)**: 100 cp = 1 gp, 10 cp = 1 sp.
- **Weights are pounds (lb).** Coins weigh too: **every full 50 coins = 1 lb** (rounded down), whatever the coin.
- Files are read through `src/data/itemSource.ts` (the JSON source). The data may move to a database later
  without changing the rest of the app.

## Folders

| Folder | What |
|---|---|
| `weapon/` | Weapons sold in the shop. They inherit from a weapon type. |
| `weapon/types/melee/`, `weapon/types/ranged/` | Weapon types (prototypes). |
| `armor/` | Armor sold in the shop. It inherits from an armor type. |
| `armor/types/` | Armor types (prototypes). |
| `specialist/` | Hireable specialists (Hirelings tab). |
| `services/` | Services (Services tab). |
| `potion/` | Every BF potion (treasure); only `shop: true` ones are sold. Effects come from `Effect/effect.json`. |
| *(none)* | **Scrolls** have no folder: every Magic-User spell in `spells/` automatically has a matching scroll (see `spells/README.md`). |
| `food/` | Food for world-map travel (Food tab). 1 day in the wilderness uses 1 day of food. |
| `gear_and_commodity/` | Gear and commodities (Gear tab). Each item has a `type` with its own rules: `container`, `mount`, `navigation`, `ship`. |
| `currency.json` | Coin values (single file, see below). |

Traits live in `../traits/` and spells in `../spells/` (same loading rules).

## Prototypes ("types")

Weapons and armor name a `type`. They **inherit every field of that type** and may override any of them.
For example, a weapon that only sets `key`, `name` and `type` gets the type's damage, cost and weight.

## currency.json

`currencies`: `{ key, name, value_in_cp, display, input }`. `display` means the coin is shown in the purse,
and `input` means the player can enter it. Platinum is `false`/`false` on purpose, because the player's
money is never shown in pp.
