# CLAUDE.md

## Project goal

A web app that lets **one person play Basic Fantasy RPG (BFRPG) solo**, using the **solo rules from
Scarlet Heroes** (Kevin Crawford, Sine Nomine, 2014) and its free predecessor *Black Streams: Solo Heroes*.
The app replaces the Game Master: it rolls the dice, applies the rules, runs the oracle and generators,
and keeps the hero's state. The player makes choices and interprets the results.

## TODO (next sessions, in order; set by the user)

0. **Next session: urban adventure rules** — the user will provide them (antagonist, Victory Points,
   Clues, scene types, fights), and the **NPC system** they need (started: see App shell / NPCs). The adventure/city/heat framework is already built (see Adventures).
1. ~~Finish the shop~~ **Done**: every tab has data. Still pending: the retainer generator (the user will
   supply the algorithm), and more gear items as the user adds them. Pattern for new categories:
   user-authored JSON in its own `items/<category>/` folder (through `ItemSource`), a resolver in
   `src/rules/`, `queryItems` for search/filter/sort, an `xxxInfo()` builder, weight counting toward capacity,
   and a folder README.
2. **Next:** add icons for every category in one pass (see the icon plan below).
3. **Spells (in progress):** data, rules and UI are done for Clerics and Magic Users (see Spells below).
   Open: **learning from other spellcasters** (user: comes with the NPC system).
4. **Character creation (in progress):** the Create Character menu is done (see below). Races, starting
   spells and starting gear aren't part of it yet.

App shell (user decision, 2026-11-13): `AppShell.tsx` (in `App.tsx`, inside the providers) is a tab bar plus views.
- Two **map tabs**, one shown at a time: **World map** (blank for now) and the **location tab** (the current
  city or dungeon; the tab is labelled with its name). Location logic is pure in `src/rules/location.ts`
  (`currentLocation(state)`): a running dungeon adventure → the dungeon (`dungeon:<adventure id>`, Claude's
  choice); a running urban adventure → its city; otherwise the current city (`city:<id>`); null if none.
- The location tab shows the **NPC list on the left** (`NpcList.tsx`) and the (future) local map on the right.
- The **Character sheet tab toggles** a free-floating window (`FloatingWindow.tsx`) over the map: drag by the
  title bar, resize from the left/right/bottom edges and corners (pointer events), × hides it. It stays
  mounted while hidden (encumbrance sync and autosave keep running). Geometry is pure in
  `src/rules/windowRect.ts` (`clampRect` keeps the title bar reachable).
- Layout (map tab, sheet shown, sheet rect) is saved in slot `layout` (`src/storage/layoutSave.ts`).

NPCs (**system just started; rules to come from the user**): `src/rules/npc.ts`, `Npc = {id, name,
locationId, notes}`. Shared state `<NpcProvider>` / `useNpcs()` (`src/game/`), saved in slot `npcs`
(`src/storage/npcSave.ts`). For now the player adds NPCs by name to the current location, keeps notes and
removes them. A new character forgets all NPCs (like cities; Claude's default).

Status: **Character sheet form done** (`src/components/CharacterSheet.tsx`), with a layout based on the
community Scarlet Heroes sheet (polyhedralnonsense.com). Ability mods are auto-calculated by
`src/rules/abilityModifiers.ts`, and a toggle switches between the SH and BFRPG tables. The sheet autosaves (see Persistence).

Class data: `classes/ScarletHeroesClass.json` is **user-authored** (keyed by `class_name`). It is loaded via
`src/rules/classes.ts`. Confirmed with the user:
- max HP = initial_HP + HP_gain × **(level − 1)** + CON mod (0 if there is no CON score)
- attack bonus = floor(attack_bonus + attack_bonus_gain × **(level − 1)**)
- Gains start at level 2 (the book example of an L1 Cleric with Con 13 gives HP 7, AB +1).
- Max HP, Attack Bonus and Fray Die are calculated and stay blank when no class is selected.
- Trait points = 3, plus 3 if `special` includes `extra_trait_point` (Thief).
- **Spell slots** (`spell_slots`, from BFRPG's Magic-User table; **the Cleric uses the same table** (user
  decision, 2026-11-13), so a Cleric casts from level 1, unlike BF):
  row i = character level i+1 (20 rows), column j = spell level j+1 (6 spell levels). `[]` for non-casters.
  `spellSlots(cls, level)` in `classes.ts` returns 6 numbers, using the last row past level 20. The sheet
  shows them read-only (First–Sixth) in the Spells section; they're no longer stored on the character (old
  saves' `spellSlots` is ignored by `readSheet`).
- **Equipment limits:** a class's `armor` and `weapon` arrays are allow-lists of **item type keys**. An empty
  list means nothing; one containing `"*"` means everything; otherwise only the listed types. For example,
  Thief armor `["leather_armor"]` allows no shields, and Magic User armor `[]` allows no armor but weapons
  `["*"]` allow any weapon (**follow the file**, confirmed by the user). Implemented as
  `allowsItemType()` / `classRestriction()` in `classes.ts`.
  - **The shop enforces it.** Restricted items stay listed but are greyed out with "Can't use" (the reason
    is in the tooltip) and can't be bought. The buy handlers re-check as well.
  - With no class selected, nothing is restricted, and the shop shows a note saying so.
  - **Class change:** worn armor the new class can't use is taken off and moves to **Inventory** (it is
    still owned and still weighs). The Gear box shows armor in two sections: **Worn** (Take off) and
    **Inventory** (Wear, or "Can't use" with a reason). Wearing restricted armor is blocked. Switching back
    does not re-wear anything automatically. `OwnedArmor` stores `type`/`typeName` for this check.
- **Max weapon damage** (`max_weapon_damage`; "none" means no cap): a class can use the weapon, but its damage
  is capped. If the weapon's **highest possible roll** exceeds the cap's, the cap's dice are used instead (a
  Magic User's 1d8 sword deals 1d4, and a 1d6+1 weapon under a 1d6 cap deals 1d6). Implemented as
  `capWeaponDamage()` in `src/rules/damage.ts` (with `parseDice` / `diceMax`).
  - **Display only, never stored.** The tray row keeps the weapon's own damage, with a red "deals 1d4" note
    under it. The shop shows ~~1d8~~ 1d4. Combat code must apply `capWeaponDamage` when rolling.
- **Level is derived from XP.** `experience_curve.json` (user-authored, at the repo root) is an array where
  `arr[i]` = the cumulative XP needed to reach level i. Index 0 is unused.
  - **The max level comes from `flags.json` `max_level`** (user-authored, at the repo root; currently 10).
  - Levels past the end of the curve need **+11 XP per level** (`XP_PER_LEVEL_BEYOND_CURVE`): 11 = 65, 12 = 76,
    and so on. A `max_level` below the curve's length caps the level there.
  - The character stores only `xp` (a number). Level = the highest i where xp ≥ arr[i], clamped to 1..max.
  - Setting the level (by typing or with ▲/▼) sets XP to that level's requirement.
  - Logic is in `src/rules/experience.ts`.

Character creation (user decisions, 2026-11-13): the **Create character** button in the name banner opens
`CharacterCreator.tsx` (a `<dialog>` using the shop's frame). Rules are pure in `src/rules/characterCreation.ts`.
1. **Class:** the player picks one of the classes from the class JSON.
2. **Abilities:** roll **4d6, drop the lowest, six times** (same 3–18 range as 3d6, but low scores are rarer,
   because a solo hero needs slightly better stats). **If no roll reaches 16, the highest roll becomes 16**
   (user's answer; an existing 16 counts). The player arranges the results freely by **dragging a score onto another ability** (swaps
   the two; pointer events, so touch works too), with ▲/▼, "swap with…", or "Highest first". Each roll's dice are shown, and a raised roll is marked ★.
   - **Stat guidance:** each row says what the ability does in this app (`ABILITY_USES`). The class's key
     abilities get a "key" tag and a tip line, and a "Suggested for <class>" button arranges the highest
     rolls into them (`suggestedOrder`). They come from the class JSON's **`key_abilities`** (full names as in
     `rolls.json`, most important first; unknown names throw at load; read with `classKeyAbilities(cls)`).
     BF prime requisite first, the rest Claude's picks: Fighter Str/Con/Dex, Cleric Wis/Con/Str, Magic User
     Int/Dex/Con, Thief Dex/Con/Str. A test checks every class has some.
3. **Spells (spellbook casters only, i.e. Magic User; user decision 2026-11-13):** pick **2 + INT mod
   different 1st-level spells** from the class's list for the spellbook (`startingSpellCount`,
   `startingSpellChoices`). **At least 1** for very low INT (Claude's choice). *Read magic* is not given
   automatically; it is one of the choices. The step only appears for those classes; picks beyond the
   count (after moving INT down) are dropped, and Next is disabled until the count is met.
4. **Summary:** max HP uses the SH formula (`computeMaxHp` at level 1, CON mod from the sheet's SH/BF toggle),
   with attack bonus and Fray Die from the class. **Starting money is 3d6 × 10 gp.**
- Dice are rolled once per opening of the menu; going Back keeps them.
- **Create** replaces the whole character (`buildNewCharacter`: XP 0, current HP = max HP, everything else
  empty) and clears player-applied status effects. The modifier table toggle is kept.

Player and status effects (`src/game/player.ts`; definitions in `Effect/effect.json`, see `Effect/README.md`):
- **Effects STACK** (confirmed by the user). `statusEffects` is an array of instances
  `{id, key, name, source}`, and the same `key` may appear several times. `id` (from `crypto.randomUUID()`)
  identifies one instance. API: `addStatusEffect` (always adds an instance), `removeStatusEffect(id)` (removes
  one), `clearStatusEffect(key, source?)` (removes all, optionally from one source), `countStatusEffect`,
  and `groupStatusEffects` (for display as "Name ×N"). An array was chosen deliberately: stacking needs
  duplicate keys, and the counts are tiny. Combat code should build a per-turn lookup if it needs one.
- `Player` is the in-game object holding `statusEffects`. Definitions come from
  `Effect/effect.json` (user-authored; note the capital-E folder). Each has `key`, `name` and `effect` (the
  mechanics, currently `null`, so effects have no gameplay impact yet).
- `source` separates **rule-driven** effects (`'encumbrance'`) from player-applied ones (`'manual'`, `'potion'`,
  `'spell'`). Instances may carry `origin`, `duration: {amount, unit}` (unit: round/minute/turn/hour/day/year;
  replaced the old `turns`) and `casterLevel` (for effects that scale with the caster, e.g. bless).
- **The player is shared state (React Context).** `<PlayerProvider>` (`src/game/PlayerProvider.tsx`) wraps
  the app in `App.tsx`. Any component reads or changes it with
  `usePlayer()` (`src/game/PlayerContext.ts`), which returns `{ player, updatePlayer, addStatusEffect,
  removeStatusEffect, clearStatusEffect }`. The pure helpers in `player.ts` do the actual state changes.
- **encumbered** is active while carried weight is **strictly greater** than capacity (exactly at capacity is
  fine). `CharacterSheet` computes carried and capacity and pushes `syncEncumbrance(...)` into the shared
  player via `useEffect` whenever either changes. The rule owns exactly **one** instance (source
  `'encumbrance'`) and never touches encumbered instances applied by other sources. The helpers return the same object when nothing changes,
  so there are no render loops.
- Active effects are shown by `src/components/StatusEffects.tsx` (reads the context) as pills on the
  **Status** line under the name banner.

Shop (`src/components/ShopMenu.tsx`, a native `<dialog>`): opened by the **Shop** button in the Gear box.
- Tabs: Weapons, Armors, Potions, Hirelings, Services, Gear and Other Commodities. Weapons and Armors have
  data; the others show "No goods available yet."
- Buying a weapon deducts its `cost` (cp) from `moneyCp` and fills the first empty weapons-tray row, or appends
  one. It fills name, atk, dmg and weight. Buy buttons are disabled when the player can't afford the item.
- Capacity shows **remaining / total** lb, where remaining = capacity − total tray weight. It turns red when
  negative. Nothing blocks being over capacity.
- Weapon data is resolved in `src/rules/weapons.ts` (`SHOP_WEAPONS`, `resolveWeapon`).
- The Weapons tab has a **search** box (case-insensitive match on name or type name), a **type filter**
  (all weapon types, melee and ranged), and **sortable Weight and Cost headers** (asc → desc → off). The
  pure logic is `queryItems()` in `src/rules/shopQuery.ts`, shared by all tabs. Rows alternate light and
  dark, with a hover highlight.

Armor (`items/armor/types/*.json` and `items/armor/*.json` are user-authored; logic is in `src/rules/armor.ts`):
- Same prototype model as weapons. Type fields: `AC` (base AC while worn; 0 for shields), `bonus_AC`,
  `weight`, `cost` (cp) and `applyDexBonus`.
- `armors.json` holds the BF armors only: leather armor, chain mail, plate mail and shield. They override
  **cost and weight with BF's values**. The "basic X" entries (one per type, no overrides) were removed at
  the user's request. Scale and banded armor types therefore have no shop item yet.
- **AC = (worn body armor's AC, or 11 if none) + bonus AC (bonus_AC of worn pieces + other effects) + DEX
  mod.** DEX is added once, only if unarmored or the body armor has `applyDexBonus`. Shields never decide
  DEX. When armor blocks DEX, a negative DEX doesn't apply either. Implemented as `computeArmorClass()`.
- **Rule of thumb for new armor or armor types:** weight ≤ 30 lb → `applyDexBonus: true`, > 30 lb → false.
  Shields are always false (`dexBonusRuleOfThumb()`). A light plate of superior material may therefore apply DEX.
- Slots: `AC > 0` → **body**, `AC == 0` → **shield**. One worn piece per slot; wearing one takes off
  the other piece in that slot. Bought armor is worn automatically if its slot is free.
- The character stores `armors: OwnedArmor[]` (a stat snapshot plus `id` and `equipped`). **All owned armor
  weight counts against capacity, worn or not.** The sheet's Armor Class is now computed, with a tooltip
  breakdown. The Gear box lists owned armor in Worn and Inventory sections.
- The shop tabs share search, type filter and Weight/Cost sorting via `src/rules/shopQuery.ts`
  (`queryItems`). Each tab keeps its own query.
- ⚠ The `chain_armor` type is exactly 30 lb but has `applyDexBonus: false`, which contradicts the ≤ 30
  rule. This was flagged to the user and left as authored. No current item inherits it unchanged, because
  chain mail overrides the weight to 40.

Item info windows (`src/components/itemInfo/`):
- `<ItemInfoProvider>` (wraps the app in `App.tsx`) owns **one shared info window**. Components get the stable
  `bindItemInfo = useItemInfo()` and spread `{...bindItemInfo(info)}` on an item element.
  - **Hover:** after 250 ms it shows near the pointer and hides on leave.
  - **Right-click:** pins it like a context menu; outside click, Escape or scroll closes it. Escape doesn't
    also close the shop dialog.
  - **Keyboard focus:** also shows it.
  - Bound elements get the `has-item-info` class (`cursor: help`, the question-mark cursor).
- It is rendered as a `popover="manual"` (top layer), so it appears **above the shop's modal `<dialog>`**.
  It is re-shown on each open to stay on top.
- Content comes from pure builders in `src/rules/itemInfo.ts`: `weaponInfo(w, cls)` and
  `armorInfo(a, cls, worn?)` → `{title, subtitle, lines, notes}`. These include the class restriction and
  the damage cap.
- Used on shop rows (weapons and armors), armor in Worn and Inventory, and weapons-tray rows bought from the
  shop. The tray uses a small **ⓘ marker** (`WeaponInfoMark`) rather than the whole row, so the text boxes
  keep their native right-click menu. Tray rows store `itemKey` for this; hand-written rows have no marker.
- New item categories (potions, gear…) should add an `xxxInfo()` builder and bind the same way.

Hirelings (Shop → Hirelings tab):
- **Mercenaries are not used** (user decision).
- **Retainers:** a "Seek retainers" button opens `RetainerMenu.tsx` (a nested `<dialog>`), listing candidates
  from `generateRetainers()` in `src/rules/retainers.ts`. **That is a stub returning `[]`. The user will supply
  the generation algorithm**; extend `RetainerCandidate` to match. Hiring retainers isn't implemented yet.
  (Note: React bubbles `onClose` from a nested dialog, so the shop's `onClose` checks `e.target === e.currentTarget`.)
- **Specialists:** `items/specialist/*.json` (user-authored): `key`, `name`, `cost_per_day` (cp), `roll_bonus`, `roll_type` (roll keys from `rolls.json`), `special` (e.g.
  `[{"bonus_stat": {"capacity": 20}}]` for the porter). Logic is in `src/rules/specialists.ts`.
  - Hiring pays **the first day's wage**. Daily upkeep isn't charged (there is no game clock yet).
    The character stores `specialists: {id, key}[]`; the Gear box lists them (`HirelingList.tsx`) with Dismiss.
  - **Stat bonuses stack** (two porters = +40 lb capacity; included in capacity). **Roll bonuses don't**: only
    the single best hired specialist's bonus applies to a roll (`specialistRollModifier`). Chosen by Claude
    as a default (5e-style "help"); change if the user decides otherwise.
  - Stat labels are shared with traits via `describeStatBonus()` in `traits.ts`.

Gear (Shop → Gear and Other Commodities; `items/gear_and_commodity/*.json`; logic is in `src/rules/gear.ts`):
- **Every gear entry has a `type`, and each type has its own game rules (user decision).** The rules are code:
  `GEAR_TYPES` maps type key → `{name, rule (one-line summary shown in the shop and info window), resolve(entry)
  → {weight, capacityBonus, hold}}`. `resolve` validates the type's fields and throws on bad data. To add a
  kind of gear, add a type there and document it in the folder README. An unknown type → `resolveGear` returns
  null and the catalog skips it with a warning. Common fields: `key`, `name`, `type`, `cost` (cp), optional
  `weight`.
- **`container`**: requires `hold` (lb > 0). **weight = 0.05 × hold, capacity bonus = 0.5 × hold** (user
  decision). A backpack (hold 40) weighs 2 lb and adds 20 lb. An authored `weight` overrides the derived one.
  **Containers stack** (confirmed by the user).
- **`mount`** (`mount.json`): requires `capacity` (lb ≥ 0) and `speed` (**%** ≥ 0; 100 = +100% overworld
  travel speed). **Capacity stacks across mounts; speed doesn't: the slowest owned mount sets the pace**
  (user decision: "you have to escort your wagon").
- **`navigation`** (`navigation.json`): requires `bonus_speed` (% ≥ 0). Weight 0 unless set. Data: compass
  100 gp / 1 lb / +30, map 10 gp / 0 lb / +10.
- **Travel speed works like AC (user decision):** total = **speed** (slowest mount; 0 on foot; a replaced value
  like armor AC) + **bonus speed** (sum of navigation `bonus_speed`; stacks like shield bonus AC).
  `travelSpeed(owned)` → `{base, bonus, total}`. In `ResolvedGear`, `speed` is `number | null` (null = not a
  mount) and `bonusSpeed` is a number. Weight 0 unless set. The sheet shows "Travel
  speed: +N%" (total) in the Gear box, with a breakdown tooltip. There is no overland travel system yet to use it. Data (user-supplied):
  riding horse 75 gp / 40 / 100, draft horse 120 gp / 100 / 70, war horse 200 gp / 80 / 100, ox 25 gp /
  120 / 20, ox wagon 50 gp / 260 / 30. Draft and war horse costs are BF's.
- Current container data: backpack 40, large sack 40, small sack 20 (BF capacities and costs). Belt pouch `hold: 5`
  is **Claude's placeholder** (BF gives none), so confirm it with the user.
- Owned gear: `character.ownedGear: {id, key}[]`, listed in the Gear box under "Items" (× drops it). Its
  weight is added to carried weight, and its capacity bonus to capacity. (`character.gear` is still the
  free-text notes box.) The shop's Gear tab has a type filter and a Type column.

Potions (Shop → Potions; `items/potion/*.json`; logic is in `src/rules/potions.ts`; see `items/potion/README.md`):
- **All 27 BF potions are data so they can be found as treasure later; the shop sells only `shop: true`
  ones: currently just Healing, 10 gp** (user decision). **No doses** (user decision): one potion = one drink.
- Fields: `key`, `name`, `effects` (effect keys), `cost` (cp, needed if `shop`), `shop`, `weight` (default
  0.1 lb), `duration` (dice, turns, default `1d6+6`, BF's rule), `cursed`. `resolvePotion` throws on an
  unknown effect key, a shop potion without a cost, or bad dice.
- **Effects are routed through the status system** (user decision, so spells can share effects later):
  - A potion lists keys from `Effect/effect.json`.
  - Effect definitions have `description`, `instant` and `effect` (mechanics, typed in `src/rules/effects.ts`
    and documented in `Effect/README.md`).
  - `drinkPotion()` is pure and returns healing, statuses `{key, turns}`, notes and a log line.
  - The sheet removes the potion, sets HP and calls `addStatusEffect(key, 'potion', {origin, turns})`.
  - Instant non-heal effects (poison, longevity, treasure finding) are reported as notes for the DM.
- Status instances can now carry `origin` and `turns`. The duration is rolled but **not counted down** (there
  is no game clock). Status pills show origin and turns on hover and have × to end one instance, except
  rule-driven sources (`isRemovableSource`).
- **Healing rule (user decision): roll the dice and read the TOTAL through the SH damage table**
  (`rules/healing.ts`, `shDamagePoints`): 1d6+1 → 2–5 heals 1 HP, 6–7 heals 2 HP. HP is capped at max. A
  healing potion needs current HP filled in (otherwise nothing is used). Dice: `rollDice()` in `dice.ts`.
- Owned potions: `character.potions: {id, key}[]`, listed in the Gear box under "Potions" (Drink / ×), with
  the last roll's log line. Weight counts.
- **Stat mechanics (user decision: "reflect the bonus stat"):** `bonus_AC` (invulnerable +2), `attack`,
  `melee_attack` / `melee_damage` (melee AND thrown; giant strength and growth +5/+5), `temp_hit_dice`, and
  `by_class_level` overrides (heroism: Fighter L1–3 +3/3 HD, L4–5 +2/2, L6–7 +1/1, otherwise +1 attack).
  `activeEffectBonuses()` totals the active statuses. **The same stat doesn't stack; the highest counts**
  (Claude's choice; confirm if needed). The sheet applies them:
  - AC via `computeArmorClass(…, otherBonusAc)`.
  - Attack Bonus = class AB + `attack`, plus "(+N melee/thrown)".
  - Weapons tray "deals X" for melee shop weapons (green, or red when also capped).
  - "+N temp HD" next to HP.
- **Saves: all DC 13 (Hard)** (user: ordinary poison is Hard; control and cursed were moved from 15 to 13 by
  Claude to keep them equal to poison as the user first set them; confirm if needed). `save: {dc, who, roll?}`.
  - Control potions: `who: "target"` (described; the DM rolls).
  - Poison (`constitution_save`) and delusion (`wisdom_save`): `who: "drinker"`. These are rolled
    automatically in `drinkPotion` (**2d8** + mod + `hero.rollBonuses`: traits and the best specialist, passed
    by the sheet), and **success resists the effect**; the result is
    in `DrinkResult.saves` and the log. The CON/WIS choice is Claude's, so confirm if needed.
  - `rolls.json` now has six saves: `<stat>_save`.
- **Status effects are saved** (slot `player`, `src/storage/playerSave.ts`, version 2; v1 `turns` → a duration in turns) via the generic
  `usePersistence` hook (`src/storage/usePersistence.ts`; `useSheetPersistence` wraps it). Only `manual`, `potion` and
  `spell` sources are saved, because encumbrance is re-derived. Unknown effect keys are dropped on load, and
  the restored list is merged with the rule-driven instances already present.
- Descriptions are written in our own words (not BF text).

Services (Shop → Services; `items/services/*.json`, user-authored; logic is in `src/rules/services.ts`):
- Fields: `key`, `name`, `type` (`"onetime"` | `"continuous"`), `cost`: `[{tierName: cp, …}]`, e.g.
  `[{"minor": 1000, "major": 5000}]`. Tiers are flattened in order (`resolveService`, which throws on an
  unknown type, an empty cost or a bad cost). Each tier is a separate shop row (search, type filter, cost sort).
- **Buying only subtracts the money; the DM decides the effect** (user decision). One-time services aren't
  recorded. A **continuous** service is charged **per day**: buying pays the first day and adds
  `{id, key, tier}` to `character.services` (listed in the Gear box with a Stop button).
- **Maintenance fee** (a new stat, user decision) = the sum per day of active continuous services plus hired
  specialists' `cost_per_day` (`maintenanceFeeCp`). It is shown in the Gear box under Capacity. **Not
  deducted automatically yet** (there is no game clock).

Spells (`spells/*.json`, loaded through `ItemSource`; logic in `src/rules/spells.ts`; see `spells/README.md`):
- **All 105 BF spells** as data (48 Cleric, 69 Magic-User, 12 on both lists with their own level on each).
  `levels: {<spell_list key>: level}` uses the class JSON's `spell_list` keys. Descriptions are in our own words.
- **Spells apply status effects like potions (user decision), and a spell that does what a potion does reuses
  the potion's effect key** (clairvoyance, flying, invisible, levitating, mind_reading, polymorphed, hasted,
  cold/fire_resistance, healing, poison). Effect descriptions were rewritten to say what they do, not "as
  the X spell". 61 spell effects were added to `Effect/effect.json`.
- The shared core is `applyEffects()` (`src/rules/applyEffects.ts`), used by both `drinkPotion` and
  `castSpell`. On the caster: HP, statuses (source `'spell'`, rolled duration, caster level) and cures
  (`removes`). On others: everything is described for the DM (healing is still rolled).
- `target`: `self` | `any` (the player chooses) | `others`. `duration`: a keyword or
  `{unit, base?, per_level?, every_levels?}` (at least 1). `reverse`: the reversed form (inherits range,
  target and duration). `save`: the targets' BF save category plus `negates`/`half`/`partial` (described, not rolled).
- New effect mechanics: `heal_per_level`, `heal_all_but`, `removes`, `by_caster_level`, and **penalties**
  (negative stats). Same stat: the best bonus plus the worst penalty (neither stacks).
- Damage spells (fireball, magic missile…) are described only. Rolling their damage per die through the SH
  table belongs with the combat code.
- Claude's judgment calls, listed in `spells/README.md`: "Remove Quest"/"Remove Geas" names, charm spells use
  `charmed` (not merged with the control potions, which give the drinker a gaze), growth of animals ≠ growth.
- `spellInfo(spell, cls)` in `itemInfo.ts` feeds the info windows (reverse-form lines are labelled "Reversed: …"):
  on spell names in the known list / spellbook and prepared slots, an ⓘ (`SpellInfoMark`) next to a slot's
  dropdown while preparing, and scrolls (`scrollInfo`, which adds whether it can be learned).
- **Preparing and casting** (`src/rules/spellPrep.ts`, UI `SpellPanel.tsx`; user decisions 2026-11-13):
  - Class field **`spells_known`**: `"all"` (Cleric: knows every spell on its list up to the highest spell
    level it has slots for, shown under "Spells known"), `"spellbook"` (Magic User: only spells in
    `character.spellbook`), `"none"`.
  - Each slot holds one spell; the same spell may fill several slots. Stored as `character.spellPrep =
    {slots: {key, used}[][], preparing}` (old free-text `spells` dropped). `slotsByLevel` sizes it to today's slots.
  - **Preparations change only on a new day:** the **New day** button readies every cast spell (uncast ones
    stay prepared, as in BF) and opens preparing; "Done preparing" or the first cast locks it. A new
    character starts preparing. There is no game clock: the player presses New day.
  - **Cast** runs `castSpell` (as Drink does): HP, statuses (source `'spell'`, caster level), cures, and a log
    line; the slot is marked used. A failed cast (e.g. no current HP for healing) uses nothing.
  - **Reversible spells are prepared once; normal or reversed is picked when casting** (`castChoices`, which
    also offers "on self" / "on another" for `any`-target forms).
  - **Spell scrolls and the spellbook (user decisions, 2026-11-13):** `src/rules/scrolls.ts`, UI `ScrollList.tsx`
    (Gear box). **Every Magic-User spell has a scroll, derived from the spell data** (no item folder; Claude's
    choice so a new spell gets its scroll automatically). Scrolls are **rewards from quests/dungeons, not sold**;
    until treasure exists, "+ Found a scroll" adds one. A Magic User carrying a scroll may **pay 100 gp**
    (`flags.json` `learn_spell_cost`, cp) to copy it into `character.spellbook`; **the scroll is destroyed**.
    `learnScrollProblem` blocks: not a spellbook class, not on its list, already known, too little money, and
    (BFRPG Part 8) a spell level it can't cast yet. Scroll weight 0.1 lb counts (Claude's choice). Casting from
    a scroll, *read magic* and BF's scroll failure chances are **not implemented**.
    **Learning from another spellcaster: later, with the NPC system** (user).
  - **Casting "on another" only describes the effect for the player to resolve; nothing is rolled** (user
    confirmed, 2026-11-13). **Revisit when the combat system is built** (targets, damage, saves).

**Difficulty scale (user decision, used THROUGHOUT the app):** when the user says "a Simple check" etc., it
means this DC. `DIFFICULTIES` / `DIFFICULTY_LABELS` / `difficultyName(dc)` in `src/rules/rolls.ts`; roll logs
name it ("vs DC 13 (Hard)"). Use these names in data and docs instead of raw numbers where possible.

| Simple | Average | Hard | Extreme | Heroic |
|---|---|---|---|---|
| 9 | 11 | 13 | 15 | 17 |

- Ordinary poison is **Hard (13)**. The scale is built for 2d8 (range 2–16, average 9). The old 5e table
  (`DIFFICULTY_CLASSES`) was removed.

Rolls (5e-style rule, user decision, **but checks roll 2d8**): `src/rules/rolls.json` lists roll types
`{key, name, stat, attack?, dice?}`. **All skill rolls and saves roll 2d8** (user decisions: "all saves are
2d8", "skill rolls also 2d8", "most checks are 2d8"): `dice` defaults to `DEFAULT_CHECK_DICE` = `"2d8"` for
non-attack rolls and `"1d20"` for attack rolls (`resolveRollType`). Set `dice` only for an exception. Attack
rolls must stay 1d20 (load throws otherwise). DCs come from the difficulty scale above.
`stat` is a full ability name (`strength`…). It holds the 18 5e skills plus `melee_attack_roll` (STR) and
`range_attack_roll` (DEX), which have `attack: true`. Logic is in `src/rules/rolls.ts` (dice in `dice.ts`,
injectable RNG):
- total = dice (2d8 for checks, d20 for attacks) + ability mod + attack bonus (attack rolls only) + other modifiers
  (traits, specialists, …). `RollResult.throws` holds each throw's faces; `natural` is the kept total.
  Success when total ≥ DC (or AC).
- **The ability mod always uses the Scarlet Heroes table** (user decision), not 5e's formula and not the
  sheet's SH/BF toggle (`rollStatModifier`). A missing score counts as +0.
- **Weapon attacks** (`src/rules/attack.ts`): weapon types (and weapons, as overrides) have
  `attack_roll_stat`, a list of stats (e.g. light/small weapons `["strength", "dexterity"]`; rarely 3, such
  as a cursed rapier adding charisma). **The stat with the highest modifier is used**; ties go to the one
  listed first (`bestAttackStat`). Unarmed uses strength. If a list is missing or empty it falls back to
  melee → strength, ranged → dexterity; unknown stat names throw at load.
  `weaponAttackModifiers()` gives best stat + class attack bonus + weapon `atk`, using `range_attack_roll` for
  ranged or thrown attacks and otherwise `melee_attack_roll`. Uses the weapon's `atk + enchantment`.
- **Enchantment** (user decision) adds to **both attack and damage**: `weaponAttackBonus(w)` = atk + enchantment,
  and damage = `weaponDamage(dice, enchantment, cap)` in `damage.ts`. **The class damage cap applies to the
  weapon's dice first, then the enchantment is added** so **the enchantment survives the cap** (an MU's +1 sword
  deals 1d4+1; confirmed by the user). Shop, tray and info window show the enchanted values. A tray row stores the
  enchanted damage (e.g. "1d8+1") and atk.
- Advantage/disadvantage: roll the dice twice, keep the higher/lower total; both cancel.
- Attack rolls: natural 20 always hits (critical), natural 1 always misses. Ability checks have no auto results.
- `describeRoll()` gives an audit log line. There is **no rolling UI yet**.

Persistence (`src/storage/`): **all save/load goes through the `SaveStore` interface** (`store.ts`): async
`load/save/remove/list` by slot name, values as JSON. **Never touch `localStorage` directly elsewhere.**
- `saveStore` in `store.ts` is the single swap point. Today it is `createWebStorageStore()` (localStorage, keys
  prefixed `solo-heroes:`), falling back to `createMemoryStore()` where localStorage doesn't exist (tests).
  The future SQLite backend only needs to implement `SaveStore`.
- Only **save data** goes through `SaveStore`. Items **and traits** have their own wrapper (`ItemSource`, see Item
  data folders) and still read local JSON for now. **Only traits were added to it (user decision):** classes,
  effects, rolls, currency, the XP curve and flags stay as direct JSON imports.
- The sheet (`{character, modSystem}`) is saved in slot `sheet` as `{version, savedAt, data}` (`sheetSave.ts`).
  `readSheet` merges a save over the defaults by shape: fields added since the save get their defaults, and
  mistyped fields are dropped. A save from a newer `version` is ignored. (The player's status effects are
  saved separately in slot `player`; see Potions.) **Bump `SHEET_SAVE_VERSION` and
  convert in `readSheet` when a field is renamed or changes meaning.**
- `useSheetPersistence` restores on mount, then autosaves 400 ms after the last change. It never saves before
  loading finishes, so the empty initial sheet can't overwrite a save. A failed save shows a red notice
  under the name banner.
- There is no "new character" or reset button, and no export to a file, yet.

Tests: **Vitest** (`yarn test`). Tests live next to the rules as `src/rules/*.test.ts`.

Weapon icons: `public/icons/weapons/<weapon key>.svg` (served at `/icons/weapons/<key>.svg`), one per
weapon in `weapons.json`. They come from game-icons.net and are licensed **CC BY 3.0**, which means
**attribution is required**. Per-icon credits are in `public/icons/weapons/CREDITS.md`, and the app must
surface them (e.g. a credits page) before release. The icons are white on a black square (512×512 viewBox).
When adding a weapon, add its icon and a CREDITS row too. They are not shown in the UI yet.

**Icon source and plan (user decision):** use **https://game-icons.net** (GitHub: `game-icons/icons`,
CC BY 3.0) as the icon source for all items. **Don't wire icons into the UI yet.** Once the shop is finished
(armors, potions, hirelings, services, gear), add icons for every category in one pass, covering the shop
and the sheet. Use the same convention: `public/icons/<category>/<item key>.svg` plus a `CREDITS.md` per
folder. Pick icons from a rendered contact sheet, not by name, because names can mislead.

**Game rule: no ammunition.** Arrows, quarrels and sling bullets are not tracked, because the user considers
it too much micromanagement. Don't add ammo items or ammo counts.

Basic Fantasy weapons in `weapons.json` were mapped onto the user's type prototypes by damage die:
1d10 → two_handed, 1d8 → one_handed, 1d6 → light_weapon, 1d4 → small_weapon; bows, crossbows and slings go
to their ranged types. They **inherit type stats** (cost, weight and so on are not BF's). They only override
what makes a weapon distinct:
- thrown ranges: hand axe and silver dagger, 30'
- the silver dagger: cost 25 gp, `special: ["silver"]`
- lighter ranged variants: shortbow 1d6 / 150' / **17 gp**, light crossbow 1d6 / 180' / **33 gp**. The
  costs are the type cost scaled by BF's light-to-heavy cost ratio (25/60 and 30/50), so lighter
  versions are cheaper.
BF weapons already present under an equivalent name (battle axe, great axe, dagger, shortsword,
longsword → sword, two-handed sword → greatsword, pole arm, spear, warhammer, club) were not duplicated.

**Item data folders (user decision):** each category has its own folder, and **every `.json` file in it is
loaded**, so a new file like `items/weapon/special_weapon.json` shows up in the shop with no code change.
```
items/weapon/*.json                weapons            items/armor/*.json        armors
items/weapon/types/melee/*.json    melee types        items/armor/types/*.json  armor types
items/weapon/types/ranged/*.json   ranged types       items/specialist/*.json   specialists
items/currency.json                (single file, unchanged)
items/services/*.json              services (note: plural folder name, as the user created it)
items/gear_and_commodity/*.json    gear and commodities
items/potion/*.json                potions (all BF potions; `shop: true` ones are sold)
traits/*.json                      traits (not items, but loaded through the same ItemSource)
spells/*.json                      spells (same; see spells/README.md)
```
- **Each data folder has a `README.md` documenting its fields** (JSON has no comments, and a comment
  entry would break the loader, which only reads `*.json`). **Update the README when a field changes or a
  folder is added.** The overview is in `items/README.md`.
- **Items go through a wrapper too (user decision), like saves:** `ItemSource` (`src/data/itemSource.ts`,
  async `load()` → `RawItemData`, i.e. unresolved entries per category). Today it is
  `createJsonItemSource()`, which reads the folders above with lazy `import.meta.glob(..., { import:
  'default' })` (options must be an inline literal; each JSON file is its own chunk). **`itemSource` is the
  single swap point for a future database**, which only has to return the same `RawItemData`.
- **Startup:** `main.tsx` awaits `loadItemCatalog()` (`src/data/itemCatalog.ts`) before rendering `<App>`,
  showing "Loading game data…" or an error. `buildItemCatalog` resolves type inheritance, indexes by key,
  skips (and warns about) entries with an unknown type, and throws if a weapon type is both melee and
  ranged. The result is stored in `catalogRegistry.ts`.
- **Access is synchronous after startup, via accessors only:** `allWeapons()`, `allWeaponTypes()`,
  `findWeapon()`, `allArmors()`, `allArmorTypes()`, `findArmor()`, `allSpecialists()`, `findSpecialist()`,
  `allTraits()`, `findTrait()`, `allServices()`, `findService()`, `allGear()`, `findGear()`, `allSpells()`, `findSpell()`.
  **Never read the catalog at module top level** (it isn't loaded yet at import time); compute derived lists
  inside components (`useMemo`) or functions. `resolveWeapon`/`resolveArmor` take the type index as an
  optional 2nd argument (defaulting to the catalog's).
- Tests: `src/test/setup.ts` (Vitest `setupFiles` in `vite.config.ts`) loads the real JSON catalog first.
- Merge rules: `mergeDataFiles()` in `src/rules/dataFiles.ts`. Files are merged in path order.
  Each must be a JSON array of entries with a `key`; **a duplicate key anywhere in the folder throws**,
  naming both files. A key can't be both a melee and a ranged weapon type.
- Data is bundled at build time and indexed once: use `findWeapon` / `findArmor` / `findSpecialist` /
  `findRoll` (Map lookups via `indexByKey`), never `Array.find` over item lists. The shop search caches each
  item's lowercased text (`shopQuery.ts`). Derived shop lists (e.g. `SPECIALIST_ITEMS`) are built at
  module level, not per render. Shop tables are **paginated, 30 items per page** (`SHOP_PAGE_SIZE`, `paginate()` in
  `shopQuery.ts`), inside the scrolling panel. Each tab keeps its own page, a new search/filter/sort resets
  it to 1, out-of-range pages are clamped, and changing page scrolls the panel to the top. Prev/Next appear only
  when there is more than one page.

Weapons (user-authored data in `items/weapon/`):
- `types/melee/*.json` and `types/ranged/*.json` hold weapon **types**, which act as prototypes or
  parent classes: two_handed, one_handed, light_weapon, small_weapon, unarmed, sling, bow, crossbow.
  Their fields are cost (in cp), damage, weight (lb), isLight, isThrowable, throwRange (melee) and range (ranged).
  All types also have `atk` (bonus attack, default 0), `enchantment` (number, default 0) and `special`
  (string[] of special abilities).
- Weapon entries (`items/weapon/*.json`) have `key`, `name` and `type` (a type key). They **inherit every field of their type
  and may override any of them**, e.g. javelin is light_weapon with isThrowable true and throwRange 60.
  Resolve a weapon as `{ ...typeFieldsExceptKeyAndName, ...weaponFieldsExceptType }`.

Carrying capacity (Gear box) = 60 + 20 × STR mod + trait bonus + specialist bonus (porters) + container
bonus, in lb. Carried = weapons tray + all owned armor + owned gear + coins.
- **Coin weight (user decision): 50 coins = 1 lb, any coin.** Money is stored as one cp total, so the coin
  count is the displayed breakdown (fewest gp/sp/cp coins): 4811 cp = 48 gp 1 sp 1 cp = 50 coins = 1 lb.
  **Rounded down to whole lb** for simple math (user decision): 49 coins = 0 lb, 99 = 1 lb, 100 = 2 lb. See `coinCount` / `coinWeightLb` in `money.ts`. A missing STR score counts as mod 0,
and the mod follows the SH/BF toggle. The code is in `src/rules/encumbrance.ts`. It is shown only: nothing is
weighed yet.

Traits: `traits/*.json` is **user-authored**, loaded through the `ItemSource` catalog (`allTraits()` / `findTrait()`),
checked and normalized at load by `resolveTrait` (throws on an unknown class or roll key, a bad cap or a
non-numeric stat). See `traits/README.md`.
- **Two kinds (user decision), set by `class`:** `"generic"` (any class; e.g. hard laborer) or a class name
  (a **background** trait only that class may take; `cleric_trait.json`). The class name is matched ignoring
  case/spaces/underscores and stored as the exact `class_name`. With no class selected nothing is restricted.
  On a class change, other-class background traits stay taken but **give nothing** and are flagged red
  (like armor the class can't use); the add menu offers only allowed traits, grouped Background / Generic.
- Bonus entries in `per_level_bonus` / `one_time_bonus`: `{stat: number}` (e.g. `{"capacity": 20}`),
  `{"roll_bonus": {bonus_value, roll_type: [rolls.json keys]}}`, `{"max_weapon_damage": "1d8"}`, and
  `{"money": {dice, cp_per_point, reason}}` (one-time only).
- **One-time money (user decision; historian = 1d4 × 10 gp, "sold an antique item"; generic noble = 1d6 × 10 gp,
  same scaling, reason text "family money" is Claude's):** rolled and added to
  the purse **when the trait is first added** on the sheet (`traitMoneyGrants`, rolled in the sheet's
  `changeTraits` handler, outside the state updater). **Paid once per character:** `character.paidTraitMoney`
  (trait keys) remembers it, so remove + re-add pays nothing. The roll's log line shows under the trait list.
- Background trait files: `cleric_trait.json`, `fighter_trait.json`, `magic_user_trait.json`,
  `thief_trait.json` (user-specified
  rolls; "+1 per level" unless a number is given).
  A background trait generally gives 2 roll bonus points per level (guideline, not enforced).
- **Roll bonuses stack across traits** (Claude's default; unlike specialists, where only the best counts).
  `traitRollModifiers(taken, rollKey, className)` gives one modifier per trait for the roll log;
  `totalTraitRollBonus` sums. The sheet's Attack Bonus shows melee/thrown/ranged variants
  (`attackBonusVariants` in `attack.ts`): `melee_attack_roll` is melee only; thrown uses `range_attack_roll`.
- **`max_weapon_damage` raises the class cap, never lowers it** (templar: Cleric 1d6 → 1d8; "none" beats
  any dice). `classWithTraits(cls, taken)` returns the class with the cap applied; the sheet passes it
  (`heroClass`) to the shop, info windows and the weapons tray. Other class stats still use the raw class.
- Per-level bonuses are multiplied by the trait's level. One-time bonuses apply once at level ≥ 1.
- Buying a trait or raising its level costs 1 trait point.
- The trait level cap is **per character** (`maxTraitLevel`). It defaults to `MAX_TRAIT_LEVEL` = 3, because
  some abilities raise it. It is currently adjusted by hand on the sheet and can't drop below 3 or below a
  trait's current level. Later, abilities should raise it automatically.
- The character stores `takenTraits: {key, level}[]`, shown as remaining / total trait points.
  The remaining count can go negative if the class changes after points are spent; it is flagged, never auto-removed.
- Logic is in `src/rules/traits.ts`; the UI is in `src/components/TraitList.tsx`.
- New bonus stats need a label in `STAT_LABELS` (otherwise they render generically) and code that reads
  `totalTraitBonus(..., '<stat>')`.

**Naming: always "cost", never "price"** (user decision) in data fields, code, UI labels and docs:
`cost`, `cost_per_day` (specialists), service `cost` tiers.

Money: **every cost or wage in the data is in cp unless the user says otherwise.** Stored on the character as `moneyCp`, a whole number of **copper pieces**. Conversion rates live in
`items/currency.json` (pp 1000, gp 100, sp 10, cp 1). Each coin has `display` and `input` flags:
- pp exists (for late-game quest rewards) but has `display: false` and `input: false`. **Never show the
  player's money in pp.**
- The purse is shown and edited as gp / sp / cp. Add and remove both take a gp/sp/cp combination.
- Logic is in `src/rules/money.ts`; the UI is in `src/components/MoneyField.tsx`.

User-supplied SH ability modifier table: 3 → −3, 4–5 → −2, 6–8 → −1, 9–12 → 0, 13–15 → +1, 16–17 → +2, 18 → +3.
This is **identical to BFRPG's table**, so the toggle currently changes nothing visible (the user has been told).

## Tech stack (as scaffolded)

- Vite 8, React 19, TypeScript ~6.0, ESLint 10. Package manager: **yarn** (`yarn.lock`).
- Scripts: `yarn dev`, `yarn build` (`tsc -b && vite build`), `yarn lint`, `yarn preview`.
- tsconfig is strict about unused locals/params, `verbatimModuleSyntax` (use `import type`), and
  `erasableSyntaxOnly` (**no `enum`s, no parameter properties, no namespaces**: use union types and `as const` objects).
- Layout: `src/rules/` (pure rules logic), `src/character/` (character model and defaults), `src/components/`.
  Tests: Vitest, `yarn test`.

## Reference material in the repo

- `docs/reference/bfrpg/`: the full BFRPG 4th Edition (Release 142) Core Rules as markdown, plus
  `monsterdata.json` (293 official monster stat blocks). See `docs/reference/bfrpg/SOURCE.md`.
  **Read these before implementing any BFRPG rule.** Don't rely on memory, because B/X variants differ subtly.
- Known conversion glitch: in `05_PART_5_THE_ENCOUNTER.md`, the "Clerics vs. Undead" table's
  "Hit Dice" row is shifted one column left. The correct mapping is Skeleton = 1 HD, Zombie = 2 HD,
  Ghoul = 3 HD, and so on up to Ghost = 9+ HD.

### Licensing (matters for what we may ship)

- BFRPG text and data are **CC BY-SA 4.0**. We may embed them in the app, but we must give attribution and
  share-alike any derived *text or data* files.
- Scarlet Heroes and Black Streams are **commercial and copyrighted**, not open content. Implementing the
  *mechanics* is fine. **Do not paste the book's table text, oracle wording or prose into the app or the repo.**
  For SH content tables (plots, events, adjectives, and so on), build a data-driven table engine and either
  write original entries or let the user enter their own from their copy.

## Solo engine: Scarlet Heroes now, Mythic maybe later

- **The solo rules are Scarlet Heroes** (user decision): oracle, damage table, Fray Die, Defy Death, and the
  urban, wilderness and dungeon procedures below.
- **Mythic may be added later** (user note, 2026-11-13). The user owns the physical Mythic book. Nothing is
  planned yet, but design the "virtual GM" parts (oracle, random events, scene and plot generators) as
  **swappable modules behind small interfaces**, not hard-wired to SH, so a Mythic oracle and chaos factor
  could sit beside or replace SH's. The combat conversion (damage table, Fray Die) is SH-specific and stays.
- Mythic is commercial and copyrighted, like SH: implement mechanics only, and never paste its tables or
  text. Ask the user for Mythic details from the book; don't guess.

## Long-term: other game systems (e.g. Vampire: The Masquerade 5e)

- **If this project succeeds, the user wants to support more complex systems, such as VtM V5** (user note,
  2026-11-13). The user owns many VtM V5 sourcebooks. **Not started; don't build it now.**
- VtM V5 is fundamentally different: d10 dice pools (Attribute + Skill), successes at 6+, criticals on pairs
  of 10s, Hunger dice (messy criticals, bestial failures), Willpower rerolls, superficial/aggravated damage
  tracks, Disciplines and Blood Potency. Little of the BFRPG/SH rules code will carry over.
- **Cheap habits now that keep that door open** (no speculative abstraction layers):
  - Keep rules pure and data-driven (`src/rules/`, JSON behind `ItemSource`/`SaveStore`).
  - Keep dice generic (`src/rules/dice.ts`, injectable RNG) and let every roll produce an auditable log.
  - Keep "virtual GM" tools swappable (see above).
  - Don't spread BFRPG-specific assumptions into the storage, data-loading or UI shell code.
  - Version saves (`SHEET_SAVE_VERSION`) so a future system field can be added.
- VtM is copyrighted (Paradox / World of Darkness). Its fan-content policy (the "Dark Pack" program) has
  conditions; **check the current terms before shipping anything VtM**. As with SH and Mythic: mechanics
  only, no pasted book text, and ask the user for book details.

## The user owns the physical Scarlet Heroes book (and Mythic)

Several SH details could not be verified online (marked **[ASK USER]** below). **Do not invent these
numbers.** Ask the user, who will look them up in the book. When they answer, record the answer in this
file, replacing the [ASK USER] marker.

---

## BFRPG rules summary (source: `docs/reference/bfrpg/`)

### Character creation
- Roll 3d6 per ability, in order: STR, INT, WIS, DEX, CON, CHA. The GM may allow swapping scores.
- Ability modifier: 3 → −3; 4–5 → −2; 6–8 → −1; 9–12 → 0; 13–15 → +1; 16–17 → +2; 18 → +3.
  - STR: melee to-hit and damage (a hit always does at least 1 damage). DEX: missile to-hit, AC and initiative.
    CON: added to each hit die (minimum 1 per die). INT: extra languages. WIS: some saves vs magic.
    CHA: reaction rolls and retainers.
- Starting money is 3d6 × 10 gp. Starting HP is the class hit die + CON modifier (minimum 1).
- **Races**
  - **Dwarf**: classes Cleric, Fighter or Thief. CON ≥ 9, CHA ≤ 17. No Large weapons.
    Darkvision 60'. Detects stonework features on 1–2 on d6. Saves +4 (+3 vs Dragon Breath).
  - **Elf**: any class, or the combinations Fighter/Magic-User or Magic-User/Thief. INT ≥ 9, CON ≤ 17.
    Hit die is at most d6. Darkvision 60'. Finds secret doors on 1–2 on d6. Immune to ghoul paralysis.
    Surprise range reduced by 1. Saves +1 Paralysis, +2 Wands and Spells.
  - **Halfling**: Cleric, Fighter or Thief. DEX ≥ 9, STR ≤ 17. Hit die is at most d6. No Large weapons,
    and Medium weapons are two-handed. +1 with missiles. +2 AC vs larger-than-man-sized attackers.
    +1 initiative. Hides: 10% chance of being detected outdoors, 30% indoors. Saves like a Dwarf.
  - **Human**: any single class. +10% XP.
- **Classes** (prime requisite must be ≥ 9):
  - **Cleric** (WIS): d6 hit die. Any armor. Blunt weapons only. Spells from level 2. Turns undead.
  - **Fighter** (STR): d8 hit die. Any armor and weapons.
  - **Magic-User** (INT): d4 hit die. No armor. Dagger and staff only. Starts with *read magic* plus one 1st-level spell.
  - **Thief** (DEX): d4 hit die. Leather armor only. Any weapon. Thief skills (percentile table).
    Sneak Attack gets +4 to hit and double damage.
- XP tables, spell slots and hit dice per level are in `02_PART_2_PLAYER_CHARACTERS.md`. After level 9,
  characters gain fixed HP per level with no CON modifier.

### Combat (BFRPG native)
- **AC is ascending.** Unarmored is 11, leather 13, chain 15, plate 17, and a shield adds +1.
- To hit: d20 + attack bonus (AB) + STR mod (melee) or DEX mod (missile) ≥ target AC. A natural 1 always misses.
  A natural 20 always hits, unless the target is immune.
- Attack bonus table (`05_…`): Fighter +1 at level 1 up to +10. Cleric and Thief share a slower progression.
  Magic-User is slowest. **Monster AB is indexed by HD.**
- Surprise: d6, surprised on 1–2 (an ambusher surprises on 1–4). Initiative: d6 + DEX mod per combatant,
  highest acts first.
- Reaction: 2d6 + CHA mod. ≤2 immediate attack, 3–7 unfavorable, 8–11 favorable, 12+ very favorable.
- Morale: 2d6 ≤ morale score means the monster stands. Check at first contact and at half strength.
  Morale 12 never breaks.
- Saves: d20 ≥ a target number from the class/level table. The five categories are Death Ray/Poison,
  Magic Wands, Paralysis/Petrify, Dragon Breath and Spells. Monsters "save as" a class and level
  (the `saveas` field in the monster data).
- Healing: 1 HP per day of rest, +1 more with full bed rest.
- At 0 HP the character is dead. Optional rules exist (save vs death, negative HP; see `08_…`).
- Time: a round is 10 seconds and a turn is 10 minutes. Wandering monster check: 1 on d6, every 3 turns.
- Monster XP comes from the HD table plus a bonus per asterisk (`04_…`). A character can advance at most
  one level per adventure.

### Useful GM tables (for generators)
- Dungeon wandering monster tables by dungeon level (d12): `08_…`.
- Wilderness and city encounter tables: `08_…`.
- Room stocking (d%): 01–16 empty, 17–20 unguarded treasure, 21–60 monster, 61–84 monster with treasure,
  85–88 special, 89–96 trap, 97–00 trap with treasure.
- Treasure types and magic items: `07_…`.

### Monster data (`monsterdata.json`)
Fields: `name`, `armorclass` (string, sometimes with notes), `hitdice` (string such as `"4"`, `"1-1"`, `"3+2"` or
`"2**"`), `hitdiceroll` `[n, die, mod]`, `attackbonus`, `noattacks`, `damage` (free text such as `"2d6 bite"`),
`movement`, `noappearing` and `noapproll`/`noapprolllair` `[n, die, mod]`, `saveas`, `morale` (sometimes text),
`treasure`, `xp`, `description[]`, `specialbonus`. Free-text fields need parsing that tolerates odd formats.

---

## Scarlet Heroes / Solo Heroes overlay (the solo engine)

Black Streams: Solo Heroes is explicitly designed to run **unmodified classic B/X-style characters and
modules with a single PC**. That is exactly our case, so BFRPG characters keep their BFRPG sheets,
including ascending AC, the BFRPG attack bonus and BFRPG saves. *(SH's own rules use descending AC with
"d20 + AB + target AC ≥ 20". We do **not** need that, because the book's conversion advice is to keep the
host system's modifiers for attacks, checks and saves and convert only damage.)*

### Rule 1: the damage table (central mechanic)
Read **each damage die individually**:

| Die result | Damage |
|---|---|
| 1 | 0 |
| 2–5 | 1 |
| 6–9 | 2 |
| 10+ | 4 |

- Any flat damage bonus (STR, magic weapon) is added to **one die of the player's choice** before the lookup.
- Multi-die rolls (for example 2d6) are looked up per die and summed.
- Fixed or flat damage written in a module (traps, scripted effects): 1 point of damage per 4 listed,
  and less than 4 does nothing. *(Solo Heroes rule.)*

### Rule 2: who loses HP versus HD
- **Hero hits a monster:** the converted damage removes **Hit Dice**. A monster's "HP" equals its HD
  (1 HD = 1 point, and 1 point kills a 1 HD orc). Monsters below 1 HD (for example "1-1") also die to 1 point.
  **[ASK USER]** How should +/- HD (such as 3+2) and asterisks be treated?
- **Monster hits the hero:** damage is rolled **normally** (full dice) against the hero's normal HP.
- **Overflow / cleave:** leftover damage carries over to further enemies, provided the attack could have hit
  their AC and they are in reach. Fray damage needs no attack roll. (In SH, a thief's ambush/sneak attack
  damage does **not** overflow.)
- **Henchmen and NPC allies** are treated as monsters, so damage to them removes HD.

### The Fray Die
- Rolled **every round** automatically. It needs no attack roll and can be rolled even if the hero spent
  the round doing something else. It is converted through the damage table.
- It can only target enemies whose **HD ≤ the hero's level**. Damage may be spread or overflow across
  eligible foes.
- Size: **Fighter d8; Cleric and Thief d6; Magic-User d4.**
  - **Elf Fighter/Magic-User and Magic-User/Thief:** **[ASK USER]**. The Solo Heroes guideline is
    "non-strictly-martial → d6, spellcasters → d4". Pick one with the user.
- Magic-User exception (Scarlet Heroes): an MU's Fray Die may hit **any** enemy, regardless of HD.
- Optional: the GM may grant extra Fray Die rolls for advantages such as high ground or stealth, instead of
  attack bonuses.

### Rule 3: healing
- Healing dice (potions, *cure light wounds*) are **also converted through the damage table**, **using the
  roll's total** (answered by the user: a potion of healing rolls 1d6+1; 2–5 heals 1 HP, 6–7 heals 2 HP).
- After each encounter, 5 minutes of bandaging and rest restores up to **2 HP**, but never above the HP the
  hero had when that encounter began.

### Rule 4: Defy Death
- Use it whenever something would kill the hero outright, such as a failed save-or-die, a fatal fall or a
  trap. It can also be required to bypass an obstacle the lone hero cannot otherwise overcome.
- Roll **1d4 per hero level**, convert the result through the damage table, and subtract it from HP.
  If the hero survives, they escape the threat. If this would drop them to 0 or less, they are left at
  **1 HP** and the escape fails.
- **Each later Defy Death in the same adventure steps the die up**: d4 → d6 → d8 → d10 → d12 (maximum).

### Rule 5: XP and other options
- **XP rule (user decision, 2026-11-13): the hero gains 1 XP after each completed adventure** (urban,
  dungeon or wilderness), the SH rule. `experience_curve.json` is already on that scale (level 2 = 2 XP …
  level 10 = 54 XP). The Solo Heroes 25%-of-BF-XP rule is **not** used.
- Optional "Enduring Protagonist": the hero starts at max HP. Reaching 0 HP means captured, left for dead
  and so on, rather than auto-death.
- Optional: the hero always wins initiative, except in special narrative cases.
- Optional (for converting rich-HP systems): cap HP gained per level (10 for martial classes, 4 for others).
  This is not needed for BFRPG.
- "One pair of hands": puzzles that need two simultaneous actors should be adapted.

### Adventures (user rules, 2026-11-13)
- Three types: **urban** (towns/cities), **dungeon**, **wilderness**. Each completed adventure gives **1 XP**.
- **Threat level T** (every adventure has one). When creating an adventure, offer the player **two values**
  and let them pick:
  1. T = the hero's level;
  2. T = level + (1d4 − 1d4) (roll 2d4, subtract the second die from the first: −3 … +3), **minimum 1**.
  Roll option 2 once per "new adventure" screen (no rerolling).
- **T in formulas means the threat level.** Allowed forms: a **dice count** (`Td4` at T 4 = 4d4, e.g. trap
  damage), a **term** (`T + 6`, e.g. a monster stat that scales with T) and a **modifier** (`1d6 + T`).
  **A whole-number multiple `2T` is allowed** (user) anywhere T is: `2T + 1`, `1d6 + 2T`, and `2Td4` as a
  count (2T as a count is Claude's extension). **T is never a die size** (`1dT` is rejected).
- Pure logic: `src/rules/threat.ts`: `rollThreatOptions`, `clampThreat`, `parseThreatExpr` (one dice term
  plus flat terms), `resolveThreatDice` ("1d6+T" → "1d6+4"), `threatValue` ("T+6" → 10, null if dice),
  `rollThreatDice`.
- **Creating an adventure** (user): the player chooses the **type** (urban / dungeon / wilderness) and one
  of the two **threat** options. UI: **Adventure** line under Status (`AdventureBar.tsx`) → "New adventure"
  opens `NewAdventureMenu.tsx` (creator-style `<dialog>`; the random threat is rolled once per opening).
  - Model: `src/rules/adventure.ts` (`ADVENTURE_TYPES`, `ADVENTURE_TYPE_INFO`, `createAdventure`,
    `ADVENTURE_XP_REWARD` = 1, `xpAfterAdventure`). An adventure stores `{id, type, threat, threatChoice,
    heroLevel, startedAt, cityId?}` (`cityId`: urban only, the city it takes place in).
  - Shared state: `<AdventureProvider>` / `useAdventure()` (`src/game/`), saved in slot `adventure`
    (`src/storage/adventureSave.ts`, **version 2**; v1's single `city` is converted). **One adventure at a time.**
  - **Claude's defaults, confirm with the user:** "Complete (+1 XP)" and "Abandon" (no XP, asks first) are
    manual buttons until each type has its own end conditions; creating a new character forgets the
    running adventure and all cities (no XP). Nothing type-specific is played yet.
  - State transitions are pure in `adventure.ts`: `AdventureState = {current, cities, currentCityId,
    mustLeave, lastLog}`, `currentCity`, `findCity`, `startProblem`, `beginAdventure`, `changeHeat`,
    `finishAdventure(state, {completed, destination?})` (the provider pre-draws the random number so a
    StrictMode re-run can't reroll).
- **Cities and heat (user rules, 2026-11-13; logic in `src/rules/city.ts`):**
  - **Cities are persistent** (user: for the future world map, generated by wilderness adventures):
    `cities: City[]` with `City = {id, name, heat, baseHeat}`, plus `currentCityId` (where the hero is) and
    `mustLeave` (applies to the current city). A name matching a known city (case/space-insensitive,
    `sameCityName`) reuses that city and its heat.
  - Urban adventures take place in the **current city**. The first one asks for its name and **base heat**
    (user: "they can start higher"; `CityFields.tsx`, default 0).
  - Heat starts at the base heat and is changed **by hand** (the DM's call when the hero's actions make the
    locals wary): a **heat meter** with − / + on the City line, shown **during an urban adventure** (10
    segments plus the number; the tooltip and "N% leave" give P(1d10 < heat)). Never below 0, no upper cap.
    Other known cities are listed under "Other cities (N)" with their heat.
  - **After an urban adventure, roll 1d10: below the heat → the hero must leave** (`rollHeatCheck`; logged
    under the Adventure line). Urban adventures are then disabled (greyed out in the menu with the reason)
    **until a completed wilderness adventure reaches another city**. Completing a wilderness adventure opens
    `CompleteWildernessMenu.tsx`: "Back in <city>", "In a city you know" (pick one) or "In a new city"
    (name + base heat). Arriving at the city that threw you out is not "another city".
  - **Heat decay (user):** after an adventure finishes, **every city where it did not take place loses 1
    heat** (all cities after a dungeon or wilderness adventure; all but the urban adventure's own city
    otherwise). Logged as "Heat cools elsewhere: …". **Confirmed by the user (2026-11-13):** decay
    stops at the city's **base heat** (`decayCityHeat`); abandoned adventures also cause decay; the
    destination of a wilderness journey cools too (it applies before arriving; a brand-new city starts at
    its base heat); the city that threw the hero out can be returned to only after reaching another city.
  - **Confirmed by the user:** the check is rolled **only after urban adventures** ("what happens in the
    wilderness stays in the wilderness"); abandoned urban adventures roll too (confirmed). **Only a
    completed wilderness adventure** can reach another city; an abandoned one can't.

### SH solo GM tools (the "virtual GM" — **mostly [ASK USER]**)
Known shape, from reviews:
- **Oracle**: yes/no answers with qualified results (*No / No, but / Yes, but / Yes*), weighted by
  likelihood. **[ASK USER]** What are the dice and ranges?
- General tables: distance (indoor and outdoor), weather, quick NPCs, universal adjectives, motivations,
  reactions. SH's reaction table is **2d8 with 13 entries**. Complication tables cover "but" results.
- **Adventure Tags**: each tag lists enemies, friends, complications, things and places. Pairs of tags
  are combined.
- **Urban adventure (investigation)**: hero and antagonist race to **10 Victory Points**. The antagonist
  has a Threat level. Scene types:
  - *Investigation*: success gives a Clue (and VP).
  - *Conflict*: success removes an enemy VP.
  - *Action*: costs 1 Clue, and success gives 2 VP.
  - The hero can always start an Investigation or Conflict scene.
  - At the end of a scene, the antagonist may gain VP (a d10 compared with the number of scenes so far;
    **[ASK USER]** for the exact rule).
  - On some scene results a Fight occurs. *Fight Difficulty* is rolled on a table (one adaptation used
    "1d8 + ½ Threat"). **[ASK USER]** for the plot table, scene tables, Fight Difficulty table and
    VP/Clue rules.
  - Checks use 2d8 + attribute + trait against a difficulty of 9–17. **Answered by the user:** the app's
    checks and saves are 2d8 vs the difficulty scale (Simple 9 … Heroic 17); see Rolls above.
- **Wilderness**: move into a hex, optionally generate the terrain, then roll for encounters, events and
  features. The threshold rises each hex without a result. **[ASK USER]** for the tables and thresholds.
- **Dungeon**: generate the *next interesting location* in a direction (not room by room), with checks for
  goals, alarms and retreat, and inhabitants from Vermin up to Boss. Dungeon difficulty is
  "PC level + 1d4 − 1d4". **[ASK USER]** for the tables. As a fallback, combine BFRPG room stocking and
  wandering monster tables with the oracle.

---

## Design guidance for implementation (when we start)

- Keep **rules logic pure and UI-free** (for example `src/rules/`): a dice module with an injectable RNG
  for tests, damage table conversion, fray resolution, combat round resolution, saves, Defy Death and
  XP. Every roll should produce a log entry (formula, raw dice, converted result) so the player can audit it.
- Keep **data as typed modules or JSON**: BFRPG class tables, saves, AB, XP and monsters (from
  `monsterdata.json`). Keep SH-derived tables user-editable or user-supplied (see Licensing).
- Persist the hero and the adventure state in `localStorage` (no backend is planned).
  - **Future idea (user, 2026-11-13): use in-browser SQLite once the scope grows.** Not now. The
    triggers are large or queryable saves (a long adventure log, many characters, "all encounters in
    hex X") or a desktop build. Preferred option: the official `@sqlite.org/sqlite-wasm` build, run in a
    Web Worker with **OPFS** storage (the `opfs-sahpool` VFS needs no COOP/COEP headers). It costs about
    1 MB of WASM and its API is async. With a Tauri/Electron build, use native SQLite with a real `.db` file
    instead. Save/load already goes through `SaveStore` (see Persistence), so this is a new
    adapter plus a change to `saveStore`.
- Add a test runner (Vitest fits Vite) before writing rules code. Rules have exact numbers and must be
  unit-tested.

## Sources used during research
- BFRPG 4e markdown: github.com/fifthhex/open-trpg-ja · bestiary: github.com/Solomoriah/BFRPG-Bestiary
- Solo Heroes write-up: writeups.letsyouandhimfight.com/gradenko2000/black-streams-solo-heroes/
- SH write-ups and reviews: writeups.letsyouandhimfight.com/angrymog/scarlet-heroes/, dieheart.net/whitehack-heroes-solo/,
  solo.technoskald.me/thoughts-on-scarlet-heroes, seedofworlds.blogspot.com (2025-05 review), ashadler.com
