# Armor types: `types/*.json`

Prototypes that armor inherits from. Class `armor` lists in `classes/` refer to these **type keys**.

| Field | Meaning |
|---|---|
| `key`, `name` | Id, and the type's display name. |
| `AC` | Base Armor Class while worn. **`AC > 0` means body armor; `AC: 0` means a shield** (it only adds `bonus_AC`). |
| `bonus_AC` | Added on top of the base AC (shields, magic). |
| `weight` | Pounds. Owned armor always counts toward capacity, worn or not. |
| `cost` | Cost in **cp**. |
| `applyDexBonus` | Whether the DEX modifier applies while worn. **Rule of thumb: weight ≤ 30 lb → `true`, heavier → `false`. Shields are always `false`.** |

AC = (worn body armor's `AC`, or 11 unarmored) + all `bonus_AC` + DEX mod (if allowed).
