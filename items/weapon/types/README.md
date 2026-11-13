# Weapon types: `types/melee/*.json` and `types/ranged/*.json`

Prototypes that weapons inherit from. **The folder decides melee or ranged.** A key may not be in both.

## Fields (both)

| Field | Meaning |
|---|---|
| `key`, `name` | Id, and the type's display name (shown as the weapon's "Type"). |
| `cost` | Cost in **cp**. |
| `damage` | Dice, e.g. `"1d8"`, `"1d6+1"`. Capped by the class's `max_weapon_damage`; the enchantment is added after the cap. |
| `atk` | Bonus to attack rolls. |
| `weight` | Pounds. |
| `enchantment` | Magic bonus: adds to **both attack and damage**. |
| `special` | List of special abilities, e.g. `["silver"]`. |
| `attack_roll_stat` | Stats the attack may use, e.g. `["strength", "dexterity"]`. **The one with the highest modifier is used.** If left out, melee uses strength and ranged uses dexterity. Allowed: strength, dexterity, constitution, intelligence, wisdom, charisma. |

## Melee only

| Field | Meaning |
|---|---|
| `isLight` | Light weapon. |
| `isThrowable` | Can be thrown. |
| `throwRange` | Throw range in feet (0 if not throwable). |

## Ranged only

| Field | Meaning |
|---|---|
| `range` | Range in feet. |

Class `weapon` lists in `classes/` refer to these **type keys**.
