# Potions: `potion/*.json`

Every Basic Fantasy potion is here so it can turn up as **treasure** later. Only those with `"shop": true`
are sold (currently just Healing, 10 gp). **One potion = one drink** (no doses).

A potion has no mechanics of its own: it lists **effect keys** from `Effect/effect.json`. Drinking applies
those effects through the status system, so a spell can later apply the same effect.

| Field | Required | Meaning |
|---|---|---|
| `key`, `name` | yes | Id and display name. |
| `effects` | yes | Effect keys from `Effect/effect.json`, e.g. `["invisible"]`. An unknown key stops the app with an error. |
| `cost` | if `shop` | Cost in **cp**. Treasure-only potions may leave it out. |
| `shop` | no | `true` = sold in the shop. Default `false`. |
| `weight` | no | Lb. Default **0.1** (a vial; BF counts ten vials as 1 lb). |
| `duration` | no | How long lasting effects last, in **turns**, as dice. Default **`"1d6+6"`** (BF's rule). Rolled when drunk. |
| `cursed` | no | Cursed or a trap (delusion, poison). Shown as a warning. |

## What drinking does

- **Instant effects** (marked `"instant": true` in `effect.json`) happen once:
  - `healing` rolls its `heal` dice and reads the **total** through the Scarlet Heroes damage table
    (2–5 → 1 HP, 6–9 → 2 HP, 10+ → 4). The potion's 1d6+1 heals 1 or 2. HP never goes above max. Your
    current HP must be filled in.
  - Other instant effects (poison, longevity, treasure finding) are reported for the DM to resolve.
- **Saves:** effects with a drinker save (poison: constitution, delusion: wisdom; both DC 13, Hard) roll
  it automatically when drunk (**2d8** + ability mod + trait and specialist bonuses), and **a success resists
  that effect**. Control potions say "target saves DC 13";
  the DM rolls for the creature.
- **Lasting effects** become status effects (shown on the **Status** line, source "potion") with the rolled
  duration. They aren't counted down yet (there's no game clock), so end them with × on the status pill.
  They're **saved** with the game.
- **Stat effects show on the sheet:** invulnerability raises AC, heroism raises Attack Bonus (and shows
  temporary hit dice next to HP), and giant strength / growth add +5 to melee and thrown attacks and damage
  (Attack Bonus shows the melee figure; the weapons tray shows "deals …"). See `Effect/README.md`.

Descriptions are in our own words (not BF's text), so this data isn't bound by BF's share-alike licence.
