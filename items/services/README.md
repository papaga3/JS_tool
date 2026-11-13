# Services: `services/*.json`

Things the hero pays for (Shop → Services). **Buying only takes the money; the DM decides the effect.**

| Field | Meaning |
|---|---|
| `key`, `name` | Id and display name. |
| `type` | `"onetime"`: paid once, not recorded. `"continuous"`: paid **per day**. Buying pays the first day and keeps the service active (listed in the Gear box, stoppable). Its daily cost is added to the **maintenance fee**. |
| `cost` | Cost tiers in **cp**, as `[{ "tierName": cost, … }]`, e.g. `[{ "minor": 1000, "major": 5000 }]` for a cheaper minor and dearer major spell. Each tier is its own row in the shop. Underscores show as spaces (`per_day` → "per day"). For continuous services every tier is a daily cost. At least one tier is required. |
