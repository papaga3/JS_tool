# Gear and commodities: `gear_and_commodity/*.json`

Ordinary equipment (Shop → Gear and Other Commodities). Owned gear is listed in the Gear box under "Items",
and its weight counts toward capacity.

**Every item has a `type`, and each type has its own game rules.** The rules are code, in `GEAR_TYPES` in
`src/rules/gear.ts`, which is where a new type is added. An item whose `type` isn't defined there is skipped,
with a console warning.

## Fields (all types)

| Field | Required | Meaning |
|---|---|---|
| `key`, `name` | yes | Id and display name. |
| `type` | yes | A gear type, see below. |
| `cost` | yes | Cost in **cp**. |
| `weight` | no | Lb. Some types derive it; otherwise 0. Set it to override. |

## Types

### `container`

| Field | Required | Meaning |
|---|---|---|
| `hold` | yes | Lb it can carry (> 0). |

**Rule (house rule):** weight = **0.05 × hold**, and it adds **0.5 × hold** to carrying capacity while owned.
For example, a backpack (hold 40) weighs 2 lb and adds 20 lb. **Containers stack**: two backpacks add 40 lb.

Costs of the current containers are BF's, converted to cp. BF gives no capacity for a belt pouch, so
`hold: 5` is a house value.

### `mount`

Mounts, draft animals and what they pull (e.g. an ox wagon).

| Field | Required | Meaning |
|---|---|---|
| `capacity` | yes | Lb added to carrying capacity while owned (≥ 0). |
| `speed` | yes | Overworld travel speed in **%** (≥ 0). `100` means +100% (twice as fast). A **base** value, like armor AC. |

**Rule:** capacity **stacks** across mounts. **Speed doesn't stack: the slowest owned mount sets the pace**
(you have to escort your wagon). Other gear doesn't affect the base speed.
Mounts aren't carried, so they weigh 0 unless `weight` is set.

### `navigation`

Compasses, maps and the like.

| Field | Required | Meaning |
|---|---|---|
| `bonus_speed` | yes | **%** added on top of the mount speed (≥ 0), like a shield's bonus AC. **Stacks.** |

Weight is 0 unless `weight` is set.

## Travel speed (works like AC)

**Travel speed = speed + bonus speed**
- **speed** comes from the **slowest owned mount** (0 on foot). It's a replaced value, like armor AC.
- **bonus speed** is the **sum** of all navigation `bonus_speed`. It's added on top and stacks, like a
  shield's bonus AC.

For example, a riding horse (100) and an ox wagon (30), plus a compass (+30) and a map (+10), gives
30 + 40 = **+70%**. The sheet's Gear box shows "Travel speed: +N%" (the tooltip shows the breakdown).
