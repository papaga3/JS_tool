# Armor: `armor/*.json`

Each entry is an armor piece in the shop. It **inherits every field of its `type`** (see `types/`) and may
override any of them.

| Field | Required | Meaning |
|---|---|---|
| `key` | yes | Unique id. |
| `name` | yes | Shown to the player. |
| `type` | yes | A key from `types/`. An unknown type means the armor is skipped, with a console warning. |
| any type field | no | Overrides the type's value (the BF armors override `cost` and `weight`). |
