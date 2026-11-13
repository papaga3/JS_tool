# Weapons: `weapon/*.json`

Each entry is a weapon in the shop. It **inherits every field of its `type`** (see `types/`) and may override
any of them. Only set what makes the weapon different.

| Field | Required | Meaning |
|---|---|---|
| `key` | yes | Unique id. |
| `name` | yes | Shown to the player. |
| `type` | yes | A key from `types/melee/` or `types/ranged/`. An unknown type means the weapon is skipped, with a console warning. |
| any type field | no | Overrides the type's value, e.g. `"isThrowable": true, "throwRange": 60`. |

**No ammunition:** don't add arrows, bolts or sling bullets (house rule).

When you add a weapon, also add its icon `public/icons/weapons/<key>.svg` and a CREDITS row.
