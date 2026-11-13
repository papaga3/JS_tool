# Specialists: `specialist/*.json`

Non-combat NPCs hired by the day (Shop → Hirelings). Hiring pays the first day's wage. The wage is part of
the hero's **maintenance fee**.

| Field | Meaning |
|---|---|
| `key`, `name` | Id and display name. |
| `cost_per_day` | Daily wage in **cp**. |
| `roll_bonus` | Bonus added to the rolls listed in `roll_type`. |
| `roll_type` | Roll keys from `src/rules/rolls.json`, e.g. `["survival_roll", "perception_roll"]`. An unknown key logs a warning. |
| `special` | Extra effects. Currently stat bonuses: `[{ "bonus_stat": { "capacity": 20 } }]` (the porter: +20 lb). |

Stacking: **stat bonuses stack** (two porters give +40 lb). **Roll bonuses don't**: only the best specialist
for a roll counts.
