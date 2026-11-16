# Design notes (full decision log)

The detailed record of every user decision and implementation note. `CLAUDE.md` is the short summary;
look things up here by grepping a feature name (e.g. "Plot 7", "Fray Die", "Sorcerer", "readSheet").
**Record new user decisions here**, and add a one-line summary to `CLAUDE.md` only if every task needs it.

---


## Project goal

A web app that lets **one person play Basic Fantasy RPG (BFRPG) solo**, using the **solo rules from
Scarlet Heroes** (Kevin Crawford, Sine Nomine, 2014) and its free predecessor *Black Streams: Solo Heroes*.
The app replaces the Game Master: it rolls the dice, applies the rules, runs the oracle and generators,
and keeps the hero's state. The player makes choices and interprets the results.

## TODO (next sessions, in order; set by the user)

0. **Combat (first version built, 2026-11-14; see Combat).** Urban fight difficulty → foes: done. **Battle map: built
   (2026-11-14; see Battle map).** Open: spells in combat, special skills, retainers/allies.
   (0 HP and Defy Death: done.)
1. ~~Finish the shop~~ **Done**: every tab has data. Still pending: the retainer generator (the user will
   supply the algorithm), and more gear items as the user adds them. Pattern for new categories:
   user-authored JSON in its own `items/<category>/` folder (through `ItemSource`), a resolver in
   `src/rules/`, `queryItems` for search/filter/sort, an `xxxInfo()` builder, weight counting toward capacity,
   and a folder README.
2. ~~Icons for every category~~ **Done** (items, spells, monsters; see Item icons). Credits tab: done.
3. **Spells (in progress):** data, rules and UI are done for Clerics and Magic Users (see Spells below).
   Open: **learning from other spellcasters**: designed as the settlement "spell master" (Wilderness
   adventures), not built.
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

NPCs (**generated with UNE**, user decision 2026-11-13): the user's purchased PDF *UNE: The Universal NPC
Emulator* (rev., Conjecture Games, © Zach Best) is in `ref/` (gitignored). **UNE is copyrighted like SH/Mythic.**
- **Word tables:** the user chose a **private transcription** at `ref/une/une.json` (gitignored, loaded at
  startup if present by `src/data/uneTables.ts`, `uneTables()` / `uneTablesOrigin()`). Otherwise the committed
  **original tables** `src/data/une/placeholder.json` are used (full size, our own words; written by Claude at
  the user's request 2026-11-16, replacing the 20-entry placeholder), and the NPC list says so. Format:
  `src/data/une/README.md`. ⚠ **A build made on the user's machine bundles the private tables. A public
  release must be built without `ref/une/`.** Dice ranges (Tables 3 and 6) are mechanics, in code.
- Pure rules: `src/rules/une.ts` (`resolveUneTables`, `generateProfile`, `rollMotivations` with the
  same-column noun reroll, `rollPowerLevel`, `rollMood`, `rollBearing`/`rollFocus`/`rollDiscussion`,
  `generateRivals`, `assignRivalRole`, `setRivalPairRelationship`, sentence builders).
  - **R-level = 3 + (threat T − hero level at adventure start), clamped 1–5** (user); Standard (3) without an adventure.
  - **Table 6's neutral row skips 61–70: a roll there is rerolled** (user).
  - Rivals: power fixed by role (leader slightly stronger, second comparable, lackey slightly weaker, from
    UNE's text); pair relationships default neutral, chosen by the player, mood rolled, **reciprocated**.
- Model `src/rules/npc.ts`: `Npc = {id, name, locationId, notes, profile, relationship (toward the hero),
  lastMood, lastDiscussion, rival: {groupId, role, bearing}, relations: {npcId, relationship, mood}[]}`;
  `npcFromProfile`, `npcsFromRivals`. Removing an NPC drops relations to it.
- **Every NPC has a job title (user, 2026-11-13).** Data `npc/job/*.json` (`{key, name}`, items convention,
  `npc/README.md`; Claude added merchant, guard, priest, innkeeper, healer, scholar, thief to the user's list).
  Loaded eagerly by `src/data/npcData.ts` (`allJobs()`); rules `src/rules/jobs.ts` (`rollJob`, `jobName`).
  `Npc.job` is a key (unknown keys still show). A random job is rolled whenever an NPC is created (generator,
  rivals, add by name) and can be changed or rerolled (`JobSelect`, 🎲). NPCs saved before jobs have none.
- Shared state `<NpcProvider>` / `useNpcs()` (`src/game/`), saved in slot `npcs` (`npcSave.ts`, **version 2**;
  v1 name-only NPCs get defaults). A new character forgets all NPCs (Claude's default).
- UI: `NpcList` (Generate NPC → `NpcGeneratorMenu`, Rivals → `RivalsMenu`, add by name), `NpcDetail`
  (description, relationship toward you + **Mood** roll, demeanor (random or chosen) + **Talk** roll, rival
  ties, notes, remove). Rolls happen in handlers, never in state updaters (StrictMode).

Status: **Character sheet form done** (`src/components/CharacterSheet.tsx`), with a layout based on the
community Scarlet Heroes sheet (polyhedralnonsense.com). Ability mods are auto-calculated by
`src/rules/abilityModifiers.ts`, and a toggle switches between the SH and BFRPG tables. The sheet autosaves (see Persistence).

Class data: `classes/classes.json` is **user-authored** (keyed by `class_name`). It is loaded via
`src/rules/classes.ts`. Confirmed with the user:
- max HP = initial_HP + HP_gain × **(level − 1)** + CON mod (0 if there is no CON score)
- attack bonus = floor(attack_bonus + attack_bonus_gain × **(level − 1)**)
- Gains start at level 2 (the book example of an L1 Cleric with Con 13 gives HP 7, AB +1).
- Max HP, Attack Bonus and Fray Die are calculated and stay blank when no class is selected.
- Trait points = 3, plus 3 if `special` includes `extra_trait_point` (Thief), **plus 1 per level past 1**
  (user, 2026-11-15; `computeTraitPoints(cls, level)`). See "Stat points" under Traits.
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
  empty). **A new character is a new game (user, 2026-11-14):** `useGameSession().newGame()`
  (`src/game/GameSessionProvider.tsx`, inside the Player/Adventure/Npc providers) clears player-applied status
  effects, the adventure (plot, scenes, Defy Death count), every city and every NPC, then bumps **`gameId`**.
  Views with local game state are keyed on it (`key={gameId}`: the location view, the dice roller, the sheet's
  `<form>` and so its sub-panels' logs), so logs, fights, open menus and dice history are dropped. **Kept (UI
  preferences):** the window layout and the SH/BF modifier table toggle. Create asks to confirm when a hero
  exists (name or class set; Claude's safeguard). **Any new saved game state must be reset in `newGame()`.**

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
  **Healing is "reverse damage" (user, 2026-11-16): every healing roll goes through the same table**, including
  the "all but 1d4" of full healing (*heal*): the HP left unhealed is the table value (1 → 0, 2–4 → 1). Checked
  2026-11-16: potions, spells, first aid, regeneration all use `shDamagePoints`; the after-fight quick heal (flat
  2 HP, no dice) and rests (full HP) roll nothing.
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
    character starts preparing. There is no game clock: the player presses New day. **(2026-11-15: the
    wilderness design adds a global day clock; New day will advance it by one day.)**
  - **Cast** runs `castSpell` (as Drink does): HP, statuses (source `'spell'`, caster level), cures, and a log
    line; the slot is marked used. A failed cast (e.g. no current HP for healing) uses nothing.
  - **Reversible spells are prepared once; normal or reversed is picked when casting** (`castChoices`, which
    also offers "on self" / "on another" for `any`-target forms).
  - **Spell scrolls and the spellbook (user decisions, 2026-11-13):** `src/rules/scrolls.ts`, UI `ScrollList.tsx`
    (Gear box). **Every Magic-User spell has a scroll, derived from the spell data** (no item folder; Claude's
    choice so a new spell gets its scroll automatically). Scrolls are **rewards from quests/dungeons, not sold**;
    until treasure exists, "+ Found a scroll" adds one. A Magic User carrying a scroll may **pay 100 gp**
    (`flags.json` `learn_spell_cost`, cp) to copy it into `character.spellbook`; **the scroll is destroyed**.
    **⚠ Superseded in part (2026-11-15):** towns and metropolises now sell the scrolls of "sellable" spells, and
    a spell master teaches Magic Users for free (see "Settlements" under Wilderness adventures).
    `learnScrollProblem` blocks: not a spellbook class, not on its list, already known, too little money, and
    (BFRPG Part 8) a spell level it can't cast yet. Scroll weight 0.1 lb counts (Claude's choice). Casting from
    a scroll, *read magic* and BF's scroll failure chances are **not implemented**.
    **Learning from another spellcaster: later, with the NPC system** (user). **Designed 2026-11-15 as "Search
    for a spell master"** in towns and metropolises (see Settlements).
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
`stat` is a full ability name (`strength`…). It holds **six plain ability checks** (`<stat>_check`, "strength check"; user, 2026-11-14: offered as "Abilities" quick rolls in the dice roller and as "Ability checks" in a challenge's check picker), the 18 5e skills plus `melee_attack_roll` (STR) and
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
- `describeRoll()` gives an audit log line.
- **Dice roller (user, 2026-11-14):** a **Dice** tab-bar button toggles a floating window (`DiceRoller.tsx`; open
  state and rect saved in the `layout` slot as `diceOpen`/`diceRect`, default at the right, `sideRect`).
  - **Free roll:** type `1d4 + 2`, `d20`, `2d6 + 1d4 - 1`… → every die, then every bonus, = total (`3 + 2 = 5`).
    Pure in `src/rules/diceRoller.ts` (`parseDiceExpression`, `rollDiceExpression`; max 100 dice, 1000 sides).
  - **Quick checks:** one button per skill and save in `rolls.json` (attacks excluded): 2d8 + the hero's
    modifiers (`HeroActions.rollModifiers`: SH ability mod, traits, best specialist), optional difficulty
    (none or the scale) and advantage/disadvantage. Shown the same way (`checkBreakdown`: `3 + 6 + 1 = 10`),
    with success/failure and the full `describeRoll` line. History: last 30, not saved.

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

**Item icons (done 2026-11-14, user: "populate items with icons from game-icons"):** every shop item has an icon
from **https://game-icons.net** (GitHub `game-icons/icons`), licensed **CC BY 3.0**, so **attribution is
required**: per-icon credits in `public/icons/<category>/CREDITS.md`, shown in the app's **Credits** window (with
the BFRPG credit).
- Files: `public/icons/<category>/<item key>.svg` (white on a black square, 512×512, unmodified), categories
  `weapons`, `armors`, `potions`, `gear`, `services`, `specialists`, and `scrolls/scroll.svg` (one icon for every
  spell scroll). `src/rules/icons.ts` (`IconCategory`, `itemIconUrl`, `SCROLL_ICON_KEY`).
- UI: `<ItemIcon category itemKey size? fallback?>` (`ItemIcon.tsx`, decorative `alt=""`, hides itself if the
  file is missing). Shown in every shop tab's name cell, the sheet's armor / gear / potion / scroll / specialist /
  service lists, the weapons-tray marker (the icon replaces ⓘ), and the info window's title (`ItemInfo.icon`,
  set by every `xxxInfo()` builder except spells).
- **Icons are always optional (user, 2026-11-14):** a new item, spell, monster etc. needs no icon; a missing file just
  shows nothing (the tray falls back to ⓘ). If you add one, add its CREDITS row too (a test checks each CREDITS.md
  matches its folder), and an `icon` a monster/foe names must exist (test).
- **Spells (2026-11-14):** `public/icons/spells/<spell key>.svg`, all 105 (spell panel, known list, prepare marker,
  creator, enemy spells in combat, `spellInfo`).
- **Monsters (2026-11-14):** icons are **shared**, so files are named after the game-icons icon
  (`public/icons/monsters/<icon>.svg`, 135 files) and a monster names one in its optional **`icon`** field
  (`Monster.icon`, `MonsterInstance.icon`; validated as a slug). The BFRPG monsters get theirs from
  `scripts/monster_icons.py` (regex on key → icon, used by the converter; all 293 have one). Urban foes have `icon`
  in `urban/foe/foes.json`. Shown in the combat window (search results, groups, enemy table).
- **Monster tokens (user, 2026-11-14): every monster and foe has a PNG token** (a portrait, like a mini): optional
  field **`token`**, a PNG path under `public/assets/` (`isTokenPath`); **without one, `DEFAULT_MONSTER_TOKEN`
  (`dcss_tiles/misc/unseen_monster.png`, a plain silhouette)** is used (`Monster.token`/`MonsterInstance.token` are
  never empty). BFRPG monsters get theirs from `scripts/monster_tokens.py` (regex on key → a DCSS tile, used by the
  converter; all 293 have one); urban foes in `foes.json`. `<MonsterToken token size?>` (pixelated scaling, falls back
  to the default if the file is missing) **replaces the small icon in the combat window**. **Monster sheet:** hovering
  or right-clicking a monster's name there opens `monsterInfo(m)` (stat block, specials, shortened description, the
  token at 64 px; `ItemInfo.token`). The tiles come from the DCSS pack, **approved** (see Licensing).
- **Hero tokens (user, 2026-11-15): each class has a token** for the battle map: optional `token` in
  `classes/classes.json` (validated with `isTokenPath`, helpers in `src/rules/tokens.ts`); without a
  class or token, `DEFAULT_HERO_TOKEN` (`dcss_tiles/monster/human_new.png`). Claude's picks (DCSS):
  Fighter `unique/terence_new`, Cleric `unique/edmund_new` (flail), Magic User `unique/kirke_new` (staff; the
  urban Sorcerer already uses `wizard.png`), Thief `unique/sonja_new`. Carried as `HeroCombatant.token`
  (missing in older saved fights → default). The map draws every token as a PNG (hero: blue frame; enemies: red);
  enemies in fights saved without a token take their monster's from the catalog.
- **Credits tab (user, 2026-11-14):** a **Credits** button pinned to the **bottom right** (`.credits-tab`, fixed)
  opens `CreditsWindow.tsx` (modal dialog): BFRPG (CC BY-SA 4.0, incl. the converted bestiary), Scarlet Heroes / UNE
  (mechanics only, not affiliated; wording is Claude's), and every icon by category with its author and link.
  **The icon list is read at runtime from `public/icons/*/CREDITS.md`** (`parseCreditsTable`, `creditsByAuthor`
  in `src/rules/credits.ts`), so the CREDITS files are the single source; a test checks each one lists exactly its
  folder's SVGs.
- Picked from rendered contact sheets, not by name. Potions are all bottles: themed where one fits (heart →
  healing, skull → poison, snowflake → cold resistance, flame → fire resistance, bolt → speed, vapors → gaseous
  form, shadow → invisibility, madness → delusion, "drink me" → diminution, snake jar → animal control, skull jar →
  undead control), distinct bottles otherwise. Other notable picks: plague doctor (physician), lips (harlot),
  wooden crate (porter), take-my-money (bribe).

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
monsters/*.json                    monsters, Scarlet Heroes format (same; see monsters/README.md)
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
  `allTraits()`, `findTrait()`, `allServices()`, `findService()`, `allGear()`, `findGear()`, `allSpells()`, `findSpell()`,
  `allMonsters()`, `findMonster()`.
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
  - **3 more per class (user, 2026-11-15; names and rolls Claude's, skill rolls, each +2 on one roll or +1 on
    two, no roll set repeating one already in that class):** Cleric: pilgrim (survival, religion), exorcist
    (arcana, intimidation), confessor (+2 insight). Fighter: gladiator (performance, intimidation), sailor
    (athletics, acrobatics), cavalry rider (+2 animal handling). Magic User: alchemist (arcana, nature), court
    wizard (insight, persuasion), archivist (+2 investigation). Thief: smuggler (stealth, deception), fence
    (insight, persuasion), cat burglar (+2 athletics).
- **Roll bonuses stack across traits** (Claude's default; unlike specialists, where only the best counts).
  `traitRollModifiers(taken, rollKey, className)` gives one modifier per trait for the roll log;
  `totalTraitRollBonus` sums. The sheet's Attack Bonus shows melee/thrown/ranged variants
  (`attackBonusVariants` in `attack.ts`): `melee_attack_roll` is melee only; thrown uses `range_attack_roll`.
- **`max_weapon_damage` raises the class cap, never lowers it** (templar: Cleric 1d6 → 1d8; "none" beats
  any dice). `classWithTraits(cls, taken)` returns the class with the cap applied; the sheet passes it
  (`heroClass`) to the shop, info windows and the weapons tray. Other class stats still use the raw class.
- Per-level bonuses are multiplied by the trait's level. One-time bonuses apply once at level ≥ 1.
- Buying a trait or raising its level costs 1 trait point.
- **Stat points (user, 2026-11-15; nerfed 2026-11-16):** a trait point can be traded for **1 stat point**
  (was 2; `STAT_POINTS_PER_TRAIT_POINT`), **only for heroes of level 3+** (user, 2026-11-16;
  `MIN_LEVEL_TO_TRADE`; trading back stays allowed at any level) ("+1 stat point" next to Stat Points in the Traits box; × trades back while both are unspent). Ability scores are no
  longer typed on the sheet: they come from character creation, and **only a stat point raises one**
  (▲ beside the score, 1 point = +1). Claude's defaults: a raise can't go above 18 (the modifier tables end
  there); ▼ undoes a stat-point raise only (refunds the point). The character stores `statPointTraits`
  (trait points traded) and `statIncreases` (points per ability, already included in `scores`, so
  everything else keeps reading `scores`). Logic: `src/rules/statPoints.ts`.
- **One +2/level generic trait per save and ability check (user, 2026-11-15):** only traits giving +2 per
  level to that one roll count (Strong body / Strong mind's +1s don't). Already covered: Fleet footed (DEX
  save), Toxic resistance (CON save). Added (names Claude's): Immovable (STR save), Clear headed (INT
  save), Iron will (WIS save), Self-assured (CHA save), Brawny / Nimble / Hardy / Quick study / Sensible /
  Charming (STR / DEX / CON / INT / WIS / CHA check). "Check" was read as the six `*_check` rolls, not the
  skill rolls.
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

- **`game asset/` (gitignored, user decision 2026-11-14):** Forgotten Adventures packs (tokens, battlemaps,
  builder assets, textures), unzipped there. **Copyrighted, for the user's local personal use only:
  never commit, copy into `public/`, bundle or import them.** Art the app ships must be open-licensed
  (like the game-icons.net icons) and credited in the Credits window.
- **Open art packs in `public/assets/<key>/` (user decision 2026-11-14):** only packs from verified public
  sources (license stated on the source page; CC0 so far: Dungeon Crawl Stone Soup tiles, Kenney Tiny Town /
  Roguelike Characters / Scribble Dungeons, pixel32 world hex). Each folder keeps its license file. The
  manifest `public/assets/packs.json` (`{key, name, author, source, license, licenseUrl, status}`, rules in
  `src/rules/assetPacks.ts`) marks each pack **`temp` (usable now, must not ship) or `approved`. Only the user sets
  `"approved"`, after checking the license by hand.** `yarn check-assets` fails while any pack is temp (run it
  before a public release). A test checks the manifest matches the folders. Links for the user's review:
  `asset_link.txt` (repo root, gitignored). A new pack: add the folder, its license file, a manifest entry
  (`temp`) and its links in `asset_link.txt`. **All 5 current packs: `approved` by the user (2026-11-16).**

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
- UNE (NPC generation) is handled the same way; see NPCs above.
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
  **Answered by the user (2026-11-14): HP = the hit dice number plus its modifier, minimum 1** (3+2 → 5 HP,
  1-1 → 1). Asterisks are ignored for HP (`hitDiceToHp`).
- **Monster hits the hero:** ~~rolled normally~~ **the user's rule (2026-11-14): monster damage also goes through
  the damage table** (a roll of 10 deals 4), like the hero's. See Combat.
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

### Rule 4: Defy Death (user rules, 2026-11-14; built: `src/rules/defyDeath.ts`, `DefyDeathButton.tsx`)
- **The hero can always choose to Defy Death**, e.g. to bypass a check (or a fight, or any danger).
- Roll **one die per hero level (xd4)**; **each die** goes through the damage table (a d4 deals 0–1 per die),
  and the sum is taken from HP. **Survive (HP > 0) → success. Otherwise it fails and HP is set to 1.**
- **Each Defy Death raises the die: d4 → d6 → d8 → d10 → d12 (max).** The count (`AdventureState.defyDeathCount`,
  saved) **resets when the current adventure is completed or abandoned** (`finishAdventure`; also on a new
  character) **and when an adventure starts** (`beginAdventure`). **Defy Death is only possible during an
  adventure** (user: `canDefyDeath`; the buttons are disabled otherwise and the Danger line is hidden).
- Buttons (Claude's placement): on a challenge's **check** step (success → the check is passed; failure → as a
  failed check, i.e. a fight for infiltrate/tail), on a **fight** step (success → the fight is won; failure →
  the lost-fight rules), and a general **Danger: Defy Death** on the Adventure line (only logs the result).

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
- **The hero starts each adventure rested** (user, 2026-11-15): starting one does what "New day" / rest does
  (HP to max, cast spells readied), through `HeroActions.rest()` in `AdventureBar`'s start handler; the bar
  shows "Setting out rested. …". It is not a rest between scenes (no opponent VP).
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
  - **A successful urban adventure also gives a G(x) treasure, x = hero level, G1–G10** (user, 2026-11-15;
    `urbanTreasureReward`, clamped to G1–G10; level = the hero's level when Complete is pressed, before the
    +1 XP: Claude's reading, confirmed by the user). The G treasure is rolled and given to the hero; the end log shows what it was (see "Treasure").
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

### Wilderness adventures and the world map (user design, 2026-11-15; **being built**)
**Build status (2026-11-15):**
- **Built — phase 1:** terrain `world` data (`terrain/terrains.json`, dry terrains, families, weights,
  speed, forage, event group, colour, pixel32 sprite), hex maths (`hex.ts`), climate zones (`climate.ts`),
  world generation and state (`world.ts`), save slot `world` (`worldSave.ts`), `WorldProvider` /
  `useWorld`, the canvas map (`WorldMapView.tsx`, DM reveal tool), the map size in `flags.json`.
- **Built — phase 2:** clock and seasons, routes (A*), food per day, hunger, waiting (`travel.ts`); food items
  (`items/food/`, `food.ts`, Food shop tab, `character.food`); forage / hunt / fish (`livingOffLand.ts`);
  ship gear type and BFRPG vessels (`ship.json`, `ships.ts`); `JourneyPanel.tsx`; Kau as the start city
  and the start-town field in the creator; New day moves the clock.
- **Built — phase 3 (hex checks, events, encounters, features):** `hexChecks.ts` (encounter / event /
  feature thresholds / traveller), `events.ts` + `src/data/wildernessEvents.ts` (private `ref/sh/` tables
  or the original placeholder `src/data/wilderness/events_placeholder.json`), `wildEncounter.ts` (HD ≤ T + 3,
  1d2 distance, approach phase, 1d8 treasure), `features.ts` + `wilderness/` data (sub-types, fitting flavor,
  settlement names and moods, inn quality), `featureActions.ts` (ruin / natural d20 tables), the sick and snow
  blind effects (`Effect/effect.json`, new mechanics `checks`, `ranged_attack`, `travel_speed`,
  `no_foraging`, statuses with `untilDay`). UI: `JourneyPanel.tsx`, `WildEvent.tsx`, `WildEncounter.tsx`,
  `FeatureHere.tsx`; `CombatWindow` takes preset groups, a start distance and surprise.
- **Built — phase 4 (places):** shops by place (`shopStock.ts`; the sheet's Shop button is gone: the shop
  opens from the hex, rendered through a portal), Scrolls and Sell tabs, sellable spells
  (`scrolls.ts` `pickSellableSpells`, stored on the world), the spell master, road inns, trade posts,
  dungeons (end the wilderness adventure +1 XP, start a dungeon adventure at T = hero level for now), cities
  for villages and up (`registerCity`), urban adventures only in the current city's hex, wilderness
  completion = where the hero stands (`CompleteWildernessMenu` removed), thresholds reset per adventure.
- **Built — phase 5 (ships):** `shipState.ts` (hull − hardness, half speed / sinking, field and full repair,
  hold), ship state on the owned ship's gear entry, passage caravel hull on the world, `ShipPanel.tsx`
  (repairs, hold transfers aboard or docked), sinking (athletics; nearest land, or wake up in the start town /
  end the campaign).
- **Claude's placeholders to confirm:** scroll cost in shops (`flags.json` `scroll_cost_per_level`, 100 gp per
  level); explore "lookout" reveals 25 hexes; inn rest in hamlets and villages at the cheap price; feature map
  markers for ruin / natural / structure / dungeon are a letter on a disc (pixel32 has no fitting sprite);
  "End the campaign" sets HP 0 and asks for a new character; field repair uses 8 work hours a day.
- **Start town: Kau.** The game always starts in **Kau**, a **metropolis** (**base heat 0**), marked on the world
  map with a suitable icon. **The player can rename it when starting a new game** (a name field in the
  new-game flow, default "Kau"). Since the starting city always exists, the first urban adventure no longer
  asks for a city name and base heat (Claude's reading; `CityFields.tsx` stays for "In a new city").
- **Hero on the map:** shown by **their token** (`heroTokenUrl`, `src/rules/tokens.ts`).
- **Feature icons:** (superseded by "Sprite priority" below: `pixel32_world_hex` first) every map feature (town, site, lair, …) uses an icon from **game-icons.net** (as the item
  icons do); each icon gets its row in its folder's `CREDITS.md`.
- **Food (new item type, sold in the shop):** weight **3 lb**, cost **2 sp (= 20 cp)**. **1 day on the world
  map uses 1 food.** **No food is needed in a town** (user): days spent in a city use none. Out of food: **1d6 hunger damage per day** the hero stays in the wilderness.
- **Living off the land** (in a wilderness hex, the hero's choice):
  - **Forage:** a **nature roll** (`nature_roll`) vs a **difficulty set by the terrain** → success: **+1 food**.
  - **Hunt:** an **investigation roll** (`investigation_roll`) **and** a **weapon check** with the weapon
    that has the highest bonus; both must succeed → **+3 food**.
- **Hunger damage goes through the SH damage table** (user: all damage does unless stated otherwise).
- **Forage difficulty by terrain** (user accepted Claude's proposal; scale Simple → Heroic, **capped at
  Extreme**): temperate plains (PP) and forest (PF) **Average**; hills (PH), swamp (PS) and jungle (TF, TH, TS)
  **Hard**; desert (PD), mountains (PM, TM) and every snowy terrain (CF, CH, CM, CP) **Extreme**.
- **Water hexes (freshwater FW, sea SW) can only be crossed when the hero has a ship** (user): either
  - **owns a ship item**: the 10 vessels of BFRPG's *Water Transportation* table (`docs/reference/bfrpg/02_…`,
    Vehicles: canoe, caravel, carrack, small/large galley, longship, raft/barge, riverboat, rowboat,
    sailboat), added as **gear** (`items/gear_and_commodity/`, CC BY-SA data; costs converted gp → cp), or
  - has an **active `ship_passage` service** (already a continuous, per-day service in `items/services/`).
  - **No crew needed** (user): the table's crew column is ignored.
  - **Small boats are freshwater only** (user): canoe, raft/barge, rowboat, riverboat. The others (sailboat,
    caravel, carrack, galleys, longship) can sail any water.
  - **Ships weigh 0** (user): no encumbrance, like mounts.
- **Fishing** (user): on a water hex the hero can fish: the **higher of a nature roll or an animal handling
  roll** vs **Average on freshwater (FW), Hard at sea (SW)** → success: **+2 food**. Fishing **shares the
  once-a-day limit** with foraging and hunting: one food attempt per day of any kind (user). Store the difficulty name on each terrain in `terrain/terrains.json`.
- **Hunt uses the same difficulty as foraging** in that terrain, for both of its rolls (user answered "same
  as hunting", read as "the same difficulty for both"; user confirmed).
- **The hunt's weapon check is an attack** (user: "you attack an animal"): 1d20 + attack bonus with the
  owned weapon that has the highest bonus, like a combat attack, against a **fixed AC 11** (user).
- **Foraging/hunting is free, once per day** (no time or food cost; a failure can be tried again the next
  day). **One attempt per day in total: forage or hunt, not both** (user).
- **Food has its own shop tab** (user: ease of access): a new `items/food/` data folder with its README, through
  `ItemSource`, following the shop pattern in the TODO.
- **Travel (user, 2026-11-15):** base pace **1 hex = 1 day**. Every speed is a **percentage**:
  **speed % = travel speed (mount + navigation bonus, `travelSpeed`) + terrain modifier** (negative), and
  **hexes per day = 1 + speed % / 100**. User's example: riding horse (+100) in mountains (−33) → 67 % →
  **1.67 hexes per day**. Terrain only slows travel down.
  - **Moving:** the player **clicks a destination hex**; the app finds the path with the **fewest days**
    (A* or similar, cost per hex = 1 / hexes-per-day), shows how many days it takes, then **moves the hero
    along that path**.
  - **Passing through:** ~~1d6, on a 6 a feature~~ **replaced** by the feature threshold (see "Entering a hex").
  - **Food check:** if the hero's food won't last the journey, **warn** them. If they go anyway, they move
    along the path **until the food runs out and stop at that hex**, then choose: **stay there to find food**
    (forage / hunt / fish) **or continue and face hunger** (1d6 per day, SH damage table).
  - **Resting in the wilderness** (user, 2026-11-16): outside a town the hero can **rest: 1 full day and
    1 extra food (2 food in all)**; it is a full rest (HP to max, spells readied: `HeroActions.rest()`). The
    button needs 2 food (Claude's choice: no resting while starving). `WILD_REST_DAYS` / `WILD_REST_FOOD` in
    `travel.ts`, button in `JourneyPanel`.
  - **Terrain modifiers** (user accepted Claude's proposal): plains 0; forest, hills, desert **−17**;
    mountains, jungle, swamp and every snowy terrain **−33** (store on each terrain in `terrain/terrains.json`).
  - **Minimum pace: 0.25 hexes per day** (user).
  - **Food over partial days** (user chose Claude's proposal): a **running day clock** in the wilderness;
    **1 food each time it passes a whole day** (a 2.4-day trip then a 0.8-day trip uses 3 food, not 4).
  - **Ship passage gives +100 %** speed on water (user).
  - **Owned ships' speed from BFRPG miles/day, 18 miles = 1 day on foot** (user confirmed): speed % =
    (miles/day ÷ 18 − 1) × 100 (sailboat 36 → +100 %, rowboat 24 → +33 %). Claude's defaults (unchallenged):
    the terrain of the hex **being entered** sets its cost; terrain modifiers don't apply on water.
- **World map generation (user, 2026-11-15):**
  - Hexes use **cube coordinates (i, j, k)** (i + j + k = 0). The hero spawns at **(0, 0, 0), in the middle
    of the world map**, which is where Kau is.
  - **Default size 350 × 350 hexes**, changeable by the DM (Claude: a setting in `flags.json`, e.g.
    `world_map_size`). Hexes outside the map are never generated.
  - **Terrain is generated within 15 hexes of the hero** (hex distance ≤ 15), **radiating outward** from the
    hero (ring by ring). On spawn the 15-hex radius around (0, 0, 0) is generated; **every move keeps the
    15-hex radius around the hero generated**. Already generated hexes never change.
  - **The hero can only pick a known (generated) hex as a destination**, so paths only cross known hexes.
  - **DM function:** `generateTerrain(center (i, j, k), radius r)` generates every hex within r of the
    center, same rules, so the DM can reveal parts of the map far from the hero.
  - **The map is a rectangle of 350 rows × 350 columns** (user), centered on the origin.
  - **Terrain generation rule (user, 2026-11-15):** a hex tends to share its neighbours' terrain.
    - **From a source hex, roll 1d8:**
      - **1–6:** up to that many adjacent hexes get the source's terrain (a 4 → at most 4 adjacent hexes).
      - **7–8:** the new terrain has a **20 % chance** of being the terrain of the **largest contiguous terrain
        region near this hex**. Otherwise it is rolled on the zone's climate table.
    - **Climate biases:**
      - Tropical: **20 % jungle** (a slight bias).
      - Temperate: a slight bias towards **plains**.
      - Cold: the 4 snowy terrains (snowy forest, hills, mountains, plains).
      - Dry: a bias towards **desert**, plus **dry plains** (same as plains), **hills**, **scrub** (works as
        light forest) and **mountains**.
    - **Climate tables** (Claude's proposal, **accepted by the user**; 90 % land, 10 % water; store the weights
      per terrain in `terrains.json`, e.g. `weights: {tropical: 18}`). `plains` is shared by tropical (savanna)
      and temperate.

      | d100 | Tropical | Temperate | Cold | Dry |
      |---|---|---|---|---|
      | land | jungle 20, plains 18, jungle hills 18, jungle swamp 18, jungle mountains 16 | plains 22, forest 20, hills 18, mountains 16, swamp 14 | snowy plains 25, snowy forest 25, snowy hills 20, snowy mountains 20 | desert 26, dry plains 18, scrub 18, dry hills 16, dry mountains 12 |
      | water | freshwater 5, sea 5 | freshwater 5, sea 5 | freshwater 5, sea 5 | freshwater 5, sea 5 |
    - Details (Claude's reading, user confirmed):
      - Generation goes ring by ring outward from the hero. Every already generated hex next to the new ring
        is a source, in random order.
      - A source's 1–6 result picks that many of its **not yet generated** adjacent hexes at random.
      - A 7–8 result, and any hex no source claimed, gets a fresh terrain.
      - "Near" means within 3 hexes, counting only generated hexes; ties are broken at random.
    - **Dry-zone terrains (user approved Claude's proposal):** new terrains, each set up like its counterpart:

      | Terrain | Speed | Forage | Battle map like | Monsters |
      |---|---|---|---|---|
      | desert (moved to dry) | −17 | Extreme | as now | as now |
      | dry plains | 0 | Hard | plains, sandy colours | desert's |
      | scrub | −17 | Hard | sparse forest | desert's |
      | dry hills | −17 | Hard | hills | desert's |
      | dry mountains | −33 | Extreme | mountains | desert's |
- **Zone borders: terrain converts to the new zone's equivalent** (user chose option B, 2026-11-15). Each
  terrain gets a `family` in `terrains.json`; spreading (and the 7–8 "largest nearby region" result) into a hex
  of another zone uses that zone's member of the family; no member → roll fresh on the zone's table. Water
  is the same everywhere.

  | Family | Tropical | Temperate | Cold | Dry |
  |---|---|---|---|---|
  | plains | plains | plains | snowy plains | dry plains |
  | forest | jungle | forest | snowy forest | scrub |
  | hills | jungle hills | hills | snowy hills | dry hills |
  | mountains | jungle mountains | mountains | snowy mountains | dry mountains |
  | swamp | jungle swamp | swamp | — | — |
  | desert | — | — | — | desert |
- **Hex display (user, 2026-11-15):** each hex shows icons **stacked bottom to top: terrain icon → feature
  icon → token** (the hero's token on top). Every terrain gets an icon (`icon` in `terrains.json`, credited in
  that folder's `CREDITS.md`).
  - **Terrain icons come from the `pixel32_world_hex` pack** (user; `public/assets/`, CC0, approved by
    the user 2026-11-16). The pack is two sprite sheets (`f32.png`, `f32-xt.png`): implementation needs a
    sprite map (terrain → sheet + rectangle). It has boreal / temperate / rain forest, snow, tundra, hills,
    grassland, plains, desert, marsh, wetland, mountains (green, snowy, sandy), water, settlement / town /
    city. Gaps (jungle hills / mountains, scrub) get the nearest sprite until the user decides.
  - **Sprite priority (user, 2026-11-15): use `pixel32_world_hex` sprites first** for every map icon (terrain,
    Kau and other cities via its settlement / town / city sprites, features where a sprite fits); fall back to
    game-icons.net only when the pack has nothing suitable (this replaces "each feature uses a game-icons.net
    icon" as the default). Terrain gaps use the nearest sprite: jungle hills → green hills, jungle mountains
    → green mountains, scrub → grassland; the hex colour tells them apart.
  - **Each hex is also filled with a colour by terrain** (user): `color` in `terrains.json`.
  - **One feature per hex at most** (user).
- **Kau's hex is always a plains terrain: that is the only requirement** (user). It is the plains terrain of whatever climate it is in (user): plains (temperate or tropical),
  snowy plains (cold) or dry plains (dry). It spreads as that terrain.
- **Terrain list changes this needs:** move `desert` from temperate to **dry**; add **dry plains**, **dry hills**,
  **scrub** and **dry mountains** (see the dry-zone table).
- **Entering a hex (user, 2026-11-15):** **every hex the hero enters** (passed through or destination) rolls
  all three checks:
  - **Random encounter:** roll **1d6; on a 1 a random encounter occurs.** Monsters come from the **Wizardawn
    data**: those whose `terrains` include the hex's terrain, with **HD ≤ T + 3** (user, 2026-11-15: the T + 3
    cap applies to **every wilderness encounter**; was HD ≤ T) (Claude: weighted by
    `frequency`). **How many: roll the monster's `number_appearing`.**
  - **Event threshold** (starts at **1**): roll **1d8**; **≤ threshold → an event happens and the threshold
    resets to 1**; above → nothing, threshold +1.
  - **Feature threshold** (starts at **1**, same mechanic, **replaces the old "1d6, 6 = feature" for hexes
    passed through**): roll **1d8**; **≤ threshold → a new feature in this hex** and the threshold
    resets to 1, as for events (user confirmed); above → no feature, threshold +1. A hex holds at most one feature.
  - **An encounter or event stops the journey in that hex** (user); the hero deals with it and can then
    continue. **A new feature shows a popup asking whether to stop there or keep going** (user).
  - **The hero can stop at any time**, at any hex of the path, without reaching the destination (user).
  - **Traveller (user):** a **5 %** chance of meeting a traveller on the road (rolled per hex entered, with the
    other checks; user confirmed). A **charisma check, 9 + ⌊T/2⌋**; success → the traveller reveals a nearby
    settlement: **a settlement feature appears on an empty hex (no feature) within 6 hexes** of the current
    hex: a known land hex; nothing if none is free (user confirmed).
  - **Wilderness encounter distance (user):** roll **1d2**: 1 → **2d6 × 50'**, 2 → **2d6 × 10'** (replaces the
    battle map's 2d6 × 10' for wilderness fights).
    - **Approach phase (user chose Claude's option A)** for distances over 120' (the largest preset): the fight
      starts without a map at the rolled distance. Each round the hero may **close in**, **hold and use ranged
      attacks** (if in range), or **try to slip away** (a stealth check, 9 + ⌊T/2⌋; success ends the encounter).
      Monsters close in at their movement speed. **At 120' or less the battle map opens** with both sides at
      that distance (preset chosen as usual).
  - **Wilderness monster treasure (user):** after the monsters are defeated roll **1d8: on a 1 the hero gets
    their listed hoard**, otherwise no treasure. **Not for the ruin / structure "encounter + H2/H5" results**: their
    hoard is guaranteed (user confirmed).
  - **Both thresholds reset to 1 at the start of each wilderness adventure** (user).
  - **Events (user, 2026-11-15; source: SH's wilderness events page, photos in gitignored `ref/pics/`):**
    - **Two types, equal chance: weather events and terrain events.**
    - **Weather events depend on the season.** 3 seasons, **20 in-game days each**, cycling **wet → dry →
      cold**. Each season has a **d12** table.
    - **Terrain events** use a **d12** table per terrain group: deserts/arid, forest/jungle, plains,
      hills/mountains, seas/lakes, swamp.
    - Effect kinds in the tables (mechanics only):
      - damage (T dice, through the SH damage table) and hull damage;
      - losing food, water, a mount or pack beast, or a non-magic item;
      - can't move (today / N days), next move random or back, N random moves;
      - a forage check (sometimes with a penalty) or suffer thirst/cold;
      - a save or be helpless/stuck/sick for N days;
      - an Encounter, sometimes ambushing or friendly;
      - crew morale, cargo loss, a tunnel to a dungeon, no effect.
    - SH lets the hero use magic or skills to evade or negate a setback where it applies. The usual
      difficulty is based on **half the threat, rounded down** (see open questions).
    - **⚠ Licensing:** the table wording is SH's. Never commit it. Plan: a private transcription in gitignored
      `ref/` plus a committed placeholder with original entries (the UNE pattern). Each entry gets a structured
      effect code.
    - **Event difficulty = 9 + ⌊T/2⌋** (user). **Evading (user accepted Claude's proposal):** the player
      picks a check and rolls it against that difficulty, and success cancels the event (one try per event).
    - **Water isn't tracked** (user chose option c):
      - "out of water / forage or suffer thirst" → a forage roll (with the entry's penalty, e.g. −2) or
        **1d6 thirst damage**;
      - "lose half your water" → **1d4 damage**;
      - all damage goes through the SH damage table.
    - **Lose a mount or pack beast:** remove one owned mount (random). **No effect if the hero has none**
      (user).
    - **Lose or break a non-magic item:** a **random** owned non-magic item, and it **breaks now** (removed)
      (user).
    - **Saves ("save or helpless / stuck / sick"):** **the DM decides** which save (user); **the difficulty defaults to 9 + ⌊T/2⌋** (user).
      **Helpless and stuck mean the hero can't move** for the rolled days. **Sick for N days** (user): **−50 %
      move speed** and **−2 to every roll (attacks, checks, saves) except damage rolls**: a status effect from
      `Effect/`. The −50 % is **added to speed % like every other speed modifier** (user): riding horse 100 − 50 =
      50 % → 1.5 hexes/day; the 0.25 hexes/day minimum still applies.
    - **Can't move for N days** (user): the days pass in place, using food. The normal once-a-day
      forage/hunt/fish rule applies.
    - **Random move** (user): the hero moves to a **random neighbouring hex** (which runs the hex checks
      again, Claude). The journey then continues: to the next hex of the path if it is adjacent, otherwise along
      the shortest path to that next path hex. Claude's reading: a **"back" move** returns to the previous hex,
      and the journey resumes the same way.
    - **Blind (snow blind, 1 day)** (user): no foraging, hunting or fishing, and a temporary **−2 to melee and
      −4 to ranged attacks** (a status effect from `Effect/`).
    - **Ships (user):** ships take **hull damage**. BFRPG vehicle Hardness/HP (`05_…`, Attacking a Vehicle). **Ship passage counts as a caravel** (uses its stats). Hull rule: see "Hull damage" below.
      - **When the ship sinks:** the hero makes an **athletics save** (DC: the event difficulty, Claude).
        **Failure → the adventure ends**, and the player chooses to **respawn in Kau** or **end the campaign**.
        **Success → the hero reaches the nearest land hex**.
    - **Encounters from events use the normal random encounter** (user): terrain, HD ≤ T + 3, number appearing.
    - **The tunnel to a dungeon places a dungeon feature on the hex** (user).
    - **The season clock is global** (user): it runs in every adventure (urban and dungeon too). **Seasons apply
      everywhere** (the tropics can get snow: magic). Claude's default: a new game starts on day 1 of the wet
      season.
    - **Terrain → event group** (user approved Claude's mapping):
      - deserts/arid: desert, dry plains, scrub;
      - forest/jungle: forest, jungle, snowy forest;
      - plains: plains, snowy plains;
      - hills/mountains: every hills and mountains terrain;
      - seas/lakes: freshwater, sea;
      - swamp: swamp, jungle swamp.
    - **Transcription** (user approved): private, at `ref/sh/wilderness_events.json` (gitignored). Each entry has
      the book's text plus a structured `effects` list. A committed placeholder with original entries is still
      to be written.
    - **Encounter variants (user, 2026-11-15):**
      - **Ambush:** the monsters act first (an exception to "the hero always acts first").
      - **Friendly:** no fight. The hero makes a **charisma check** (9 + ⌊T/2⌋); success → **+Td4 food**.
      - **"Encounter if you move":** a **stealth check** (9 + ⌊T/2⌋); failure → fight, success → nothing.
    - **"Rest N days or lose a mount":** the player chooses. No effect if the hero has no mount (user).
    - **Becalmed and cracked mast are "can't move" days** (user).
    - **"Check or hull damage" (rocks):** **athletics by default; the DM can pick another check** (user).
    - **"Lost for 1d4 days" = 1d4 random moves** (user).
    - **Crew events have no effect** (user). **Cargo event: −5 % of the ship's max cargo** (user).
    - **Ships (data, user):** each ship item gets BFRPG's **cargo** (tons), **Hardness** and **HP**, and its
      **own token on the world map**: it replaces the hero's token while the hero is aboard (pixel32 sprite first).
    - **Hull damage (user):** **raw dice, not the SH table, minus the ship's Hardness** (10 damage vs Hardness 8
      → 2 hull damage). **BFRPG sinking rule:** damage ≥ HP → half speed; 2 × HP → the ship sinks.
    - **Ship inventory (user):** each owned ship has **its own inventory**, with capacity = its BFRPG cargo
      (1 ton = 2,000 lb, Claude). **While aboard, the hero can move items between the ship's inventory and their
      own** (a mobile stash). Ship weight stays 0 for the hero.
    - **Ship passage is a new caravel each time** (user): undamaged at the start of every passage.
    - **Repairs:** BFRPG (`05_…`, Repairing a Vehicle): 1d4 hull HP per crew member per hour of work; field
      repairs reach at most 90 % of max HP; a full repair needs a drydock and a shipwright, cost left to the GM.
      - **Crew for repairs (user): a ship counts as having 20 % of its listed crew** (caravel 10 → 2). Claude:
        rounded up, minimum 1 (canoe, rowboat, sailboat, raft → 1; carrack 4; small galley 18; large galley 32;
        longship 14; riverboat 2).
      - **Field repair** (Claude, from BFRPG): spends days in place (food is used as usual). Per day: crew × 8
        hours × 1d4 hull HP, up to **90 %** of max HP.
      - **Full repair (user): 1,500 cp per hull HP, 20 HP per day** (each 20 HP takes a day). It restores the ship
        to full. **The ship can't be used meanwhile**, but **the hero can still move items to and from it while in
        that city**. **Only in a coastal city** (user; Claude: a city hex next to a water hex).
    - **Ship passage has no stash** (user): the hero carries only their own inventory.
    - **Placeholder events:** Claude writes original entries for the committed placeholder (user), at
      implementation time; same structure and effect codes as the private file.
      **Rewritten 2026-11-16 (user):** 108 new original event names; each table keeps the private table's set
      of mechanics, shuffled to other d12 slots within the same table (so hull damage stays at sea, thirst in
      dry lands). Built by a one-off script; no book wording.
- **Features (user, 2026-11-15):** **5 types: ruin, natural, structure, settlement, dungeon** (dungeon is its own
  feature in SH; the hills event "tunnel to a dungeon" places one).
  - **Clicking a hex that has a feature pops up a menu** with the interactions the player can have with it:
    **investigate, go into dungeon, explore, shop** (which of these each feature offers: open).
  - **The Shop button moves off the character sheet** (`CharacterSheet.tsx`, `cs-shop-button`). **What the hero
    can buy depends on the hex they are in**: the shop is reached through the hex/feature menu. (Claude: the
    sheet's buy handlers move behind `HeroActions`, as `pay` already does.)
  - **Type roll: the 5 types have equal weight, 20 % each** (user).
  - **Ruins (user, 2026-11-15):** have sub-types (**city, fortress, hideout, temple**, etc.). **A ruin can be
    investigated.** Investigating gives one of:
    1. **Traps:** a **dexterity save** (9 + ⌊T/2⌋, Claude); failure → **Td6 damage**.
    2. **Flavor text**, no effect (e.g. corpses of the inhabitants, empty for ages, filthy animal leavings).
       **The most likely result.** Text: original entries (Claude/user).
    3. **Encounter + H2 treasure.**
    4. **Encounter + H5 treasure.** For 3 and 4: **pick a monster that can carry that treasure**. **The
       hard-coded H2 / H5 replaces the monster's own treasure.**
    5. **2 Encounters.**
    6. **C1 treasure** (the **second most likely** result).
    7. **C4 treasure.**
    - The C and H tables: built (see "Treasure").
    - **Weights (user accepted Claude's d20 table):** 1–7 flavor (35 %), 8–11 C1 (20 %), 12–14 traps (15 %),
      15–16 encounter + H2 (10 %), 17–18 two encounters (10 %), 19 encounter + H5 (5 %), 20 C4 (5 %).
    - **Encounter + hoard:** the monster's HD cap is **T + 3**, as for every wilderness encounter (user). If no eligible monster can carry H2 / H5 (existing hoard rule: H(HD−3)…H(HD), HD
      1–5 at most H3), **the hoard drops to the best treasure an eligible monster can carry** (user).
    - **Two encounters = two fights in a row** (user).
    - **Sub-types have equal weight** (user). Listed so far: city, fortress, hideout, temple ("etc.").
    - **Two kinds of flavor text (user, 2026-11-15):**
      - **Exterior flavor:** every ruin gets it when found: what it looks like from outside (the feature-details
        columns below).
      - **Content flavor:** the "flavor only" result of investigating (d20 1–7), and of exploring a natural
        feature: what is inside. The user's examples: corpses, a small animal, no sign of use, junk items, empty
        for ages, filthy animal leavings. Claude's original lines (data, extendable):
        - Corpses of the last inhabitants, long since dried to leather.
        - A fox bolts from a nest of rags and dry leaves.
        - Dust lies undisturbed on every surface; no one has been here in years.
        - Broken pots, bent nails and a cracked mirror: nothing worth carrying.
        - Old campfire ashes and a snapped spear: someone sheltered here, then left in a hurry.
        - Bones of a pack mule, picked clean, still in a rotted harness.
        - Scratched tally marks cover one wall, hundreds of them.
        - A cold hearth holds the remains of burned books.
        - Rainwater pools in a cracked basin; frogs scatter at your step.
        - Rats' droppings and gnawed leather everywhere.
        - A rusted cooking pot, a three-legged stool and a moth-eaten blanket.
        - Bats stir in the rafters, then settle again.
    - **A ruin can be investigated once only** (user); it doesn't guarantee treasure or an encounter (the
      roll decides). Afterwards the ruin stays on the map, marked investigated.
    - **Ruin sub-types (equal weight; city, fortress, hideout, temple from the user, the rest Claude's):** city,
      fortress, hideout, temple, tomb, mine, manor, monastery, watchtower, village, observatory, arena.
      Mostly flavor (user).
- **Once per feature, uses up the whole day** (user): applies to **investigating a ruin, exploring a natural
  feature, and some structures** (which ones: with the structure design).
- **Natural features (in design, 2026-11-15):** interaction **Explore**. **Sub-types (user approved, equal
  weight):** hot spring, waterfall, ancient tree, cave, sinkhole, giant's bones, crystal outcrop, tar pit,
  geyser, giant mushroom grove, lake island, lone peak, **natural mineral deposit** (user). **Exterior flavor
  columns: appearance, sound or smell, traces** (user approved). **Explore table (d20, user approved)**
  table: 1–6 content flavor, 7–9 +Td4 food, 10–11 rest (HP to max), 12–13 lookout (reveal terrain within a
  larger radius), 14–15 hazard (save 9 + ⌊T/2⌋ or Td6 damage), 16–18 lair encounter, 19 a random potion,
  20 C1 treasure. **Mineral deposit: result 19 gives 1d3 costly gems instead of a potion** (user; gem values
  come with the treasure system).
  - **Hazard** (Claude's rule, **approved by the user**): a danger of the place itself, fitting the
    sub-type (tar pit, geyser blast, collapse, slippery falls, spores, razor crystals, fumes, falling rocks); a
    save (default per sub-type, DM may change) vs 9 + ⌊T/2⌋, or Td6 damage (SH table).
- **Treasure is a separate piece of work** (user, 2026-11-15): it is complicated and **will be handed to
  another agent**. Wilderness design only **references** treasure (codes C1, C4, H2, H5, "1d3 costly gems");
  it doesn't define treasure tables or values.
- **Structures (user, 2026-11-15):** sub-types (equal weight, Claude): bridge, shrine, watchtower,
  waystation, standing stones, lighthouse, mill, fort (Claude's list, approved) **+ estate, monument,
  cemetery, plantation, active mine** (user). Exterior flavor: the feature-details columns.
  **Special structures:**
  - **Road inn:** the hero can **rest** there for **2 sp (cheap inn)** or **1 gp (fancy inn)**. Cheap or fancy is
    random, **weighted by distance to the nearest city**: P(cheap) = 30 % + 5 % per hex from the nearest city,
    max 95 % (Claude's formula, user approved). **An inn rest is a full rest (HP to max, spells readied) and
    includes food (no food used that day).** **The inn sells food, and only food** (user).
  - **Trade post:** the hero can **buy and sell**; its stock works **like a small settlement's**. **Selling
    price = 0.6 × (1 + 0.1 × CHA mod) of the item's cost, minimum 0.4** (user's rule; the 0.1 per point is
    Claude's fix, user approved: CHA −2 → 0.48, 0 → 0.6, +2 → 0.72).
  - **Exploring (once, whole day; user approved):** **fort, watchtower, estate, cemetery, lighthouse, mill,
    monument, active mine** use the **ruin d20 table**, but with **"active" content flavor**: these places are
    lived in and working, not ruined (user). **Encounters stay**: they are monsters attacking the structure
    (user). **Shrine, standing stones, bridge, waystation, plantation:**
    flavor only for now (a small special effect each can come later).
  - **Active content flavor** (Claude's original lines, data):
    - A guard dozes on a stool, a half-eaten loaf in his lap.
    - Fresh straw on the floor and a fire crackling in the hearth.
    - Workers haul baskets past you without a second glance.
    - A steward checks a ledger and frowns at the numbers.
    - Laundry hangs between two windows; somewhere a baby cries.
    - The smell of bread and wood smoke drifts from the kitchens.
    - A dog barks once, then wags its tail at you.
    - Fresh flowers lie on a well-tended grave.
    - Picks ring on stone deep below; a lantern bobs up the shaft.
    - The mill wheel turns steadily; flour dusts every surface.
    - A keeper polishes the great lamp's brass mirror.
    - Recent repairs: new timbers, fresh mortar, a door still smelling of pine.
- **Settlements (user, 2026-11-15):**
  - **Sizes:** hamlet **45 %**, village **35 %**, town **15 %**, metropolis **5 %**. **Kau is a metropolis.**
  - **Shops:**
    - hamlet: food only, inn rest (cheap);
    - village: small-settlement stock (food, common gear, weapons/armor up to a cost limit, riding/draft
      horses; no potions, spells or services: Claude's list, user approved), inn rest, selling at the
      trade-post rate (the trade post uses this stock);
    - town: the full shop, but **spell scrolls only up to level 3**;
    - metropolis: the full shop with **the full spell list**.
  - **Selling potions and magic items: only in a town or metropolis** (user). Villages and trade posts buy
    other items only. **The same selling rate everywhere** (user): 0.6 × (1 + 0.1 × CHA mod), min 0.4.
  - **Search for a spell master** (town and metropolis): a **charisma check, DC 12 + spell level**; success →
    the hero learns the spell. **Town: spells up to level 3 only; metropolis: any level.** **Once per season**
    (cooldown). **The cooldown is per hero: one attempt per season** (a failed check uses it). **Free** (no
    `learn_spell_cost`). **Magic Users only.** **The scroll rule applies: no spell of a level the hero can't
    cast yet.** **Any Magic-User spell can be learned this way** (sellable or not).
  - **Sellable spells (user, 2026-11-15; replaces "scrolls are never sold"):** **when a new character is
    created, 20 % of the spells of each level are marked sellable** (Claude: rounded up, at least 1 per level;
    saved, reset in `newGame()`). **Only sellable spells' scrolls appear in shops** (town: up to level 3;
    metropolis: all levels). Scrolls are still found as treasure.
  - **Villages, towns and metropolises can host urban adventures** (they join the city list).
  - **Ship passage and full ship repairs: coastal towns and metropolises only.**
  - **Flavor columns:** who lives there, what they live by, mood toward strangers, a notable sight (Claude's,
    user approved). **Mood sets the base heat** (user): **welcoming → default (0), wary → 2, hostile → 3**.
- **Dungeon features (user):** **entering a dungeon ends the current wilderness adventure and starts a
  dungeon adventure** at that hex. The wilderness adventure ends **completed (+1 XP)** (user). **Dungeon
  threat has its own mechanics: decided when the dungeon adventure is designed** (user). (Claude: "Go into
  dungeon" is its only interaction.)
- **Flavor text must fit the feature** (user, 2026-11-15): each flavor line (exterior and content) can carry
  **tags** (sub-types such as `temple`, `mine`, `cave`, or feature types); a feature only draws lines whose
  tags match it or that are untagged (generic). E.g. no "picks ring deep below" at a lighthouse.
- **Feature details (flavor; structure from SH's feature-details page, photo in gitignored `ref/pics/`,
  entries are Claude's original lists, user-approved approach):** when a feature is created, roll one entry per
  column and show them in its description. Four **d12** columns (builder, reason to build, great past event,
  current state) and four **d10** columns (walls, towers, wall adornments, other features). Stored as data so
  the user can edit them. **Never copy the book's entries.**

  | # | Builder (d12) | Reason to build (d12) | Great past event (d12) | Current state (d12) |
  |---|---|---|---|---|
  | 1 | A forgotten empire | Watch over a mountain pass | Drowned by a great flood | Half sunk in a marsh |
  | 2 | Giants | A hero's tomb | Cursed by a dying sorcerer | Choked by thornvines |
  | 3 | Hill clans | Mine and smelter | Besieged and starved | Collapsed into rubble |
  | 4 | A dragon cult | Reading the stars | Abandoned when the ore ran out | A beast's lair |
  | 5 | Sea raiders | Collecting tolls | Struck by a falling star | Home to squatters |
  | 6 | Gnomes | A monastery | Swallowed by a sinkhole | Echoing and haunted |
  | 7 | An orc warlord | Games and bloodsport | Betrayed from within | Picked clean by looters |
  | 8 | Wandering monks | A granary | Emptied by famine | Strangely intact |
  | 9 | A merchant guild | A wizard's laboratory | Burned by a dragon | Lower levels flooded |
  | 10 | A necromancer's servants | A shrine to a river spirit | A summoning gone wrong | Buried in drifting sand |
  | 11 | A fey court | A border garrison | The trade road moved away | Rimed with frost all year |
  | 12 | Unknown hands | A royal hunting lodge | A sudden killing frost | Slowly sinking into the earth |

  | # | Walls (d10) | Towers (d10) | Wall adornments (d10) | Other features (d10) |
  |---|---|---|---|---|
  | 1 | Black basalt blocks | Squat and broad | Faded heraldic shields | A collapsed well |
  | 2 | Wattle and daub | Leaning badly | Carved animal heads | An underground cistern |
  | 3 | Bone-studded mortar | A hollow spire | A mosaic of the night sky | An overgrown courtyard garden |
  | 4 | Weathered sandstone | A stepped ziggurat | Rows of tiny alcoves | Stairs that lead nowhere |
  | 5 | Green-glazed tiles | Onion-domed | Scorched sigils | A bell with no clapper |
  | 6 | Packed turf | Split by lightning | Painted hunting scenes | A sealed iron door |
  | 7 | Timber with iron bands | Ringed with battlements | Columns carved like ivy | A dry moat |
  | 8 | Rubble and lime | Spiral-ridged | Chains set into the stone | Kennels and stables |
  | 9 | A carved cliff face | Twin towers joined by a bridge | Inscriptions chiselled away | A hidden escape tunnel |
  | 10 | Crystal-veined granite | Only a stump remains | Copper inlays gone green | A rooftop gone wild |
  - **Used by ruins and structures** (user). **Dungeons get their own flavor set** (may reuse some of these);
    **natural features and settlements get their own lists** (user; to design).
  - **Interactions work only on the hero's own hex**; clicking a far feature hex shows "Travel here" with the
    interactions greyed out (user confirmed).
- **Climate zones (user, 2026-11-15):** the map is divided into **4 climate zones: tropical ~30 %,
  temperate ~30 %, cold ~20 %, dry ~20 %** of the hexes. **A hex's terrain is drawn from its zone's climate**
  (water terrains can appear in any zone). The user left the dividing algorithm to Claude:
  - **Claude's algorithm** (pure, seeded, no terrain needed): two smooth noise fields over the whole
    rectangle, both computed from a **world seed** stored in the save:
    - **temperature** = latitude (north cold → south hot) + low-frequency noise, so zone borders wiggle
      instead of being straight bands;
    - **moisture** = independent low-frequency noise, so dry areas form a few large regions.
  - **Percentile cuts give the exact shares:** rank every hex in the 350 × 350 map (122,500, cheap to do once
    at world creation): the **coldest 20 % → cold**; of the rest, the **driest hexes up to 20 % of the map →
    dry**; of the rest, the **warmest 30 % of the map → tropical**; the remaining **30 % → temperate**. The
    cut values are stored with the seed, so a hex's zone can be computed at any time, before its terrain
    exists (the 15-hex radius and the DM's `generateTerrain` use it).
  - **No reroll for Kau** (user): Kau (0, 0, 0) lands in whatever zone the seed gives it.
  - If the DM changes the map size, zones are computed for that size.
  - **Orientation confirmed** (user): cold north, tropical south.

- **Design complete (2026-11-15); implementation waits** until another agent finishes reworking trait points
  (user). **Still open:** the dungeon flavor set (with the dungeon
  design); treasure (separate agent); placeholder events (at implementation).

### Dungeon adventures (user design, 2026-11-15/16; **built 2026-11-16**)
**Build (2026-11-16).** Rules (pure, tested in `src/rules/dungeon.test.ts`): `dungeonData.ts` (data types and
checks), `dungeon.ts` (state, creation rolls, slot-grid layout, wings, levels, secret rooms, collapse, goal roll,
XP), `dungeonContents.ts` (room type and decor, contents rolls, encounter table and "N HD worth", roles, special
abilities, unique boss, treasure, hazards, features), `dungeonTurns.ts` (the expedition: turns, wandering checks,
explore / move / search / first aid / take / leave, hazards, encounters), `dungeonBattleMap.ts` (a room's battle
map). Data: `dungeon/` (README) and `src/data/dungeonData.ts` (private denizens or the placeholder). State:
`DungeonProvider` / `useDungeons()`, save slot `dungeons` (`src/storage/dungeonSave.ts`, version 1; reset in
`newGame()`); `Adventure.dungeonId`; world `Feature.complete`. UI: `DungeonView.tsx` in the location tab (named
"Dungeon"); `FeatureHere` "Go into the dungeon" creates or resumes the dungeon; the Adventure line sends the
player to the Dungeon tab to leave. Hero actions added: `spendSpell`, `canSpendSpell`, `addScroll`, `heal`.
Battle maps can carry art (`BattleMap.art`: floor, wall, decor sprites); `CombatWindow` takes a `presetMap`.
**Claude's choices made while building (confirm or change):**
- Dungeon treasure only comes from the room's treasure roll: spawned denizens carry nothing of their own; the
  "foes' own hoard" result (9–12) gives the encounter one hoard, the highest H its strongest member can carry.
- The basic-type role fills minion slots (an encounter naming minions picks basic or minion).
- The 5 % common-group special-ability roll gives 1d6−2 abilities, **at least 1**; the group's first kind of
  foe gets them.
- Special abilities change stats where they can at spawn (damage die step, extra attacks, +2 AC, morale 12,
  one spell, valuables, WIS/INT for the thrall); the others are listed on the monster for the DM (combat
  doesn't run them yet). Disguised / Unseen foes: a perception check (WIS) before the fight, a failure gives
  them the surprise round.
- Lethal hazards: Defy Death or perish (death sets HP 0 and ends the expedition; the full death scene is with
  the disease rule, not built). A lost fight ends the expedition (no XP).
- "Every role at least once": when the rooms left are fewer than the denizen types with roles never met, those
  roles turn up (one type per room; the last room takes all; with the unique boss they join its guard).
- Leaving by Teleport / Word of Recall moves the hero to the nearest known settlement on the world map.
- A dungeon is entered only from its world-map feature (the New adventure menu no longer starts dungeons).
- **Sources:** the user describes the procedure; the SH Quickstart (`ref/sh/ScarletHeroesQuickstart031614.pdf`)
  is **reference only** (user). Combine the two where possible, and ask before borrowing a Quickstart rule.
- **Where it is played:** in its own map tab, **"Dungeon"**, like the world map. It is a **plain square grid**
  for simplicity (user). (Built as the location tab, labelled "Dungeon"; NPCs there are kept per dungeon,
  `dungeon:<dungeon id>`.)
- **Step 1, on entering a dungeon, roll its type** (user): **d10 picks the category** (Cavern 1–2,
  Habitation 3–4, Fortress 5–6, Temple 7–8, Academy 9–10) and **d12 picks the type** in that column
  (12 per category). **Types are mainly flavor text** (user).
- **Step 2, roll its size** (user) from the same table, **with the exact formulas** (user): a d12 picks
  one of 12 size rows. Most rows give one formula for the number of locations (`1d6`, `2d6`, `3d6`,
  `1d10+5`, `1d10+10`, `1d12+10`, `1d20`, `2d12`, `2d20`, `1d100`). Two rows split the dungeon into
  **parts**: "2 parts of 3d6 locations each" and "1d6 parts of 1d20 locations each".
  - **Size is a separate d12 roll**, not the type's row (user). Each part's size is rolled on its own (Claude).
  - **A part is a different wing of the dungeon** (user).
  - **1 location is a valid small dungeon** (user): no minimum beyond what the dice give.
- **Data (licensing):** **keep SH's 5 categories, but use our own lists of dungeon types and rooms**
  (user, 2026-11-15). Ours: `dungeon/category/`, `dungeon/type/` (12 original types per category) and
  `dungeon/room/` (20 original rooms per category, with decor), documented in `dungeon/README.md`. The user's transcription of the book's table stays private in `ref/sh/dungeon_types.json`
  (gitignored), for reference only; the size formulas (dice expressions) come from it.
- **Rooms: when the hero first enters a room, say which room it is** (user): pick a room **from the
  dungeon's category** (a die the size of its list). Rooms may repeat (Claude).
- **Where the next room is** (user): **when the hero has dealt with a room's hazard and encounter, roll 1d10.**
  **1–8 = a compass direction, clockwise from NW: 1 NW, 2 N, 3 NE, 4 E, 5 SE, 6 S, 7 SW, 8 W** (north is up).
  **9–10 = the direction that keeps the dungeon most compact** (smallest spread on both x and y). (Claude:
  the free neighbour that gives the smallest bounding box, area first then width + height; ties at random.)
  - **If an explored room is already there: connect it to this room, then roll a new direction, or add
    stairs to another level** (user). **A fixed chance of stairs, otherwise reroll** (user): Claude's
    number, **1 in 6** (confirm). **Up or down depends on the dungeon type** (a tower goes up, a cave goes
    down, …): each type in `dungeon/dungeon_types.json` has `stairs: up | down | either` (Claude filled it
    in, user approved the scheme; `either` = 50/50 each time).
  - **The hero can choose to explore from an earlier room**, not only the newest one (user). (Claude: the
    hero must be in that room; the direction roll is made from it.)
  - **Generation stops when the rolled number of locations is reached** (user) (plus secret rooms).
  - **Each wing is its own level** (user).
  - **Extra levels made by stairs belong to their wing** (user). **When a wing's room quota is used up, a
    stairs to the next wing is created** (user) (Claude: in the wing's last room).
  - **A room is several squares (at most 4 × 4), joined by corridors** on the dungeon map (user). **Slot
    grid** (Claude's proposal, accepted by the user): one room per slot, so the direction roll and the
    compactness rule work on slots; each room is a random rectangle **2–4 × 2–4 squares (2 minimum, user)**
    inside its 4 × 4 slot, with a 1-square gap between slots for corridors (a 5-square pitch). Diagonal
    neighbours connect by a corridor that bends once.
  - **A dungeon-map square is 25' × 25'** (user), i.e. **5 × 5 battle-map squares** (5' each).
  - **A fight in a room uses a battle map generated from the room's shape** (user): the room scaled ×5
    (a 4 × 4 room → 20 × 20 battle squares), its corridor openings, walls outside.
  - **Rooms are furnished by their room type with sprites from `public/assets/`** (user), on the dungeon map
    and the battle map. Claude's proposal (**accepted by the user**; sprites picked per room when built;
    packs approved 2026-11-16): each entry in `dungeon/rooms.json` gets a `decor` list
    `{sprite, terrain, count}`; `sprite` is a path under `public/assets/` (mostly the DCSS tiles: altars,
    statues, fountains, chests, sarcophagi, traps, floors and walls), `terrain` is the battle-map terrain the
    object makes (`heavy_cover` for a statue, `partial_cover` for a table, `difficult` for rubble, `wall`,
    water, or none). Floor and wall tiles follow the dungeon category.
  - **The map stores levels**; the player switches the shown level with buttons, **like The Sims 4's floor
    buttons** (user).
- **Room contents** (user's book; private transcription `ref/sh/dungeon_room_content.json`). On first entry,
  **four separate d10 rolls, in order**: encounter, treasure, hazard, feature.
  - **Encounter: yes on 8–10.**
  - **Treasure: hidden on 8–9, visible on 10; +3 to the roll if there is an encounter.** Hidden treasure is
    found by searching (the extra turn).
  - **Hazard: yes on 10; +3 to the roll if there is treasure but no encounter.**
  - **Feature: yes on 9–10; +1 to the roll if there is no encounter, treasure or hazard.**
  - **Encounter found (3d6):** 3: a minion or civilian willing to help the hero. 4–5: an unusual foe from
    the bestiary's tables (Claude, confirm: **this is where the terrain monsters come in**, about 4 % of
    encounters).
    6–8: 1d4+T HD worth of minions or civilians, maybe one elite. 9–12: 2d4+T HD of minions and elites.
    13–15: 1d6+T HD of minions and elites, 50 % chance of T HD of guard beasts or allies. 16–17: 2d4 HD of
    minions plus 2T HD of elites, mages or bosses. 18: a boss of T+3 HD, 50 % chance of a guard of 3d6 HD of
    minions, elites and mages. Wandering encounters use this table too, without treasure.
  - **Treasure found (3d6):** 3: actually a hazard (roll it). 4–5: M1 in coins, furnishings or items. 6–8:
    no encounter treasure, M2 in room contents. 9–12: the encounter's own treasure (no encounter: M1).
    13–15: a tenth of the place's C trove. 16–17: a quarter of the dungeon's C trove; if there is no
    encounter, roll for one again. 18: a full C trove, which takes 1d6 turns to gather (wandering checks).
  - **Hazard found (d8), save or:** 1 entry trap, Td4; 2 environmental, Td4; 3 decrepit structure, Td6 and
    leave the room; 4 triggered, Td6 if there is an encounter; 5 dangerous object, Td6; 6 trapped
    container, Td6 if there is treasure; 7 trapped feature, Td6 if there is a feature; 8 lethal, save or
    die. Claude's proposal (confirm): save difficulty 9 + ⌊T/2⌋, as for special abilities.
  - **"N HD worth of foes"** (user): use each monster's **real HD** (its BFRPG stat block, else the generic
    role table). **Add whole monsters of the named roles while they fit, then fill the rest with generic
    minions of 1 HD**, so that Σ(monster HD) + number of 1-HD minions = N exactly. (Claude: the roles to
    add are picked at random among those the result names, and a monster that would overshoot N is not
    added.)
  - **Unusual foe (encounter 4–5) = a monster from the hex's terrain** (user), and it gets the special-ability
    rule (1 in 6 chance of 1d6−2 abilities) (user).
  - **Hazard saves** (user): difficulty **9 + ⌊T/2⌋**; the app suggests the ability (DEX for traps and
    collapsing structures, CON for environmental dangers, its pick for the rest) and **the player can change
    it**. **The hero can always Defy Death** against a failed hazard save, "save or die" included.
  - **Decrepit structure ("leave the room")** (user): the hero goes **back to the room they came from**; this
    room counts as **unexplored and must be explored again** (a turn), but **keeps its room type** (not
    rerolled). **It loses all its contents: it is a dead room now** (user): no encounter, treasure, hazard
    or feature when re-explored.
  - **C trove = C*T*** (user): the C table matching the dungeon's threat (Claude: capped at C9).
  - Treasure codes M1, M2 and C are rolled into loot when taken (see "Treasure").
  - **Features** (user's book; private transcription `ref/sh/dungeon_features.json`): **nature (d8)**:
    noncombatant inhabitant, architecture, unusual furnishing, prisoner/victim, dangerous intruder or beast,
    stolen object, artwork, information. Then **one more roll as needed: a quality (d20) for objects or a
    motivation (d10) for creatures**. Optional detail: **specific features (d4 group × d10)**: furnishings,
    architecture and environment, information, creatures. Many entries carry mechanics (a hidden
    secret door, a collapse, a free surprise on the boss, Td6 × 100 gp of value, snared for 1d4 turns…).
    - **Our own lists with the book's mechanics** (user): `dungeon/feature/` (8 natures, 20 qualities,
      10 motivations, 40 specific features; mechanics as `{type, …}`, see `dungeon/README.md`).
    - **Creature natures roll a motivation, the others a quality; the specific-feature group follows the
      nature** (Claude's proposal, accepted): furnishing / plunder → furnishings; architecture →
      architecture; art / knowledge → information; resident / captive / intruder → creatures.
    - **Non-combatant residents and captives are made with the existing NPC generator; the dangerous
      intruder is a monster from the hex's terrain** (user).
    - **A secret room (or a chasm's new place) adds 1 to the rolled size; a secret room can never have
      another secret room** (user; prevents endless chains). (Claude: the same goes for a chasm's new
      place, and in those rooms the secret-door / new-place results count as flavor.)
    - **Collapsed locations become impassable on the grid** (user). (Claude: anything in them is lost.)
- **Step 3, roll the denizens** (user): the **main kind of monster in the dungeon**, on a **d20 table that is
  quite thematic**. Each row has a **basic type** and five roles: **minion, elite, boss, mage, civilian**.
  - **Every denizen type brings all its roles** (user): the dungeon has at least one of each (minion, elite,
    boss, mage, civilian). Encounters name roles ("2d4 minions plus elites") and the app spawns the matching
    monster of the dungeon's denizen type. The basic type is the group's name.
  - The mage column "goes with Academy dungeons" is **only a remark** (user): mages appear in every dungeon.
  - Some entries are **SH-only monsters** (Shou, Tidespawn, hungry ghosts…) with no BFRPG stat block.
  - **Civilians are not combatants**; they can become **interactable NPCs** (user). (Claude: the UNE NPC system
    already stores NPCs per location, `dungeon:<adventure id>`.)
  - **Small dungeons (size rows 1, 2, 3, i.e. 1d6 / 2d6 / 3d6 locations) have one denizen type; larger ones
    need more** (user). **The number of denizen types grows with the size**; the user left the numbers to
    Claude:
    - size rows 1–3 (1d6 / 2d6 / 3d6): **always 1 type**;
    - other rows, by the total locations of all wings: **≤ 12 → 1 type, 13–24 → 2, 25+ → 3**;
    - a repeated d20 result is rerolled (the types are all different).
  - **Every role of every rolled denizen type appears at least once in the dungeon** (user): basic, minion,
    elite, boss, mage and civilian. How they are placed is decided with the encounter rules.
  - **Other monsters can appear by the current terrain** (the hex's terrain, `terrains.ts` / Wizardawn spawn
    data), **rarer than the denizens** (user). How rare: **open, decided with the encounter rules** (user).
  - **Monster stats** (user): **SH-only monsters are substituted with the corresponding BFRPG monster, or
    removed**, using the SH common-monster list as the reference. Mapping is done basic type by basic type.
    Note: our BFRPG data has **no human, dwarf or elf entries**; the urban foes (`urban/foe/foes.json`:
    rabble, thug, soldier, veteran, brute, sorcerer, tank, elite slayer; some scale with T) are the only human
    stat blocks so far.
  - **AC conversion (user, applies to every SH stat):** SH uses descending AC; **our AC = 20 − SH AC**
    (SH AC 5 → 15).
  - **Stats for unique or unstatted foes** (user's book, d6 table; AC already converted; T = threat):

    | Role | HD | AC | Atk | Dmg | MV | ML | Notes |
    |---|---|---|---|---|---|---|---|
    | Vermin | 1 | 13 | +1 | 1d4 | 30' | 7 | |
    | Minion | 1 | 13 | +1 | 1d6 | 30' | 8 | |
    | Beast | T | 14 | +T | 1d6 / 1d6 | 40' | 8 | two attacks |
    | Elite | T | 15 | +T | 1d10 | 30' | 10 | |
    | Mage | T | 13 | +1 | 1d6 | 30' | 8 | as Minion except HD; casts **1d4+1 spells** |
    | Boss | T+3 | 15 | +T+3 | 2d8 | 30' | 10 | as Elite except HD, Atk, Dmg |

    - **The basic type is a role too; with no stat block available it uses the Vermin stats** (user).
    - **Beast is its own category** (user), not a denizen column: encounters can add one ("the minion calls
      a beast to help" → a Beast joins the combat).
    - **A matching BFRPG stat block wins over this table** (user); the table is for foes we have no stats for.
    - **Skill bonus and mage spells: as in urban adventures** (user). Spells: `rollFoeSpells` with the
      caster class's slots at caster level = hero level (`urbanFight.ts`), not SH's "1d4+1 spells".
      Skill bonus by the closest urban foe (confirmed by the user): Vermin 0, Minion 1, Beast 1, Elite 2,
      Mage 2, Boss 3.
  - **Special abilities** (user): **only unique creatures or novel foes have them: 1 in 6 chance of 1d6−2
    abilities** from a d20 table. **A common enemy group also gets them on a rare 5 % chance, rolled once per
    group** (user). Private transcription: `ref/sh/special_abilities.json` (gitignored; 20 `{key, name,
    text}`). They go into the monster's existing `special` list. Conversions: "AC 2 points better" = +2 AC;
    "100 × T gp" = 10 000 × T cp.
    - **Unique creatures are their own category, tied to the campaign's narrative** (user): not "any foe
      without a BFRPG stat block". Not designed yet.
    - **Save difficulty for abilities = 9 + ⌊T/2⌋** (user; the urban challenge DC).
    - **Spell-like ability and Unholy: the monster has 1 random spell**, of a random level no higher than a
      caster of the hero's level can cast (user). **Spell-like draws from the Magic-User list, Unholy from
      the Cleric list** (user).
    - **Masquerade and invisibility: the hero rolls a perception check (WIS + best fitting trait, difficulty
      9 + ⌊T/2⌋); on a failure the monster ambushes** (one free combat round) (user).
    - **Spreads disease** (user): on a failed save the hero gets a **sick debuff with a 3d6-day deadline**.
      **When the days run out the hero dies and the campaign ends.** To cure it the hero must reach **at least
      a town** (town or metropolis) within the time and pay **200 gp (20 000 cp)**. It is a new status (not the
      wilderness `sick`, which wears off by itself) **with the same penalties as `sick`** until cured (user).
      **The *Cure Disease* spell (or its scroll) also cures it** (user). **Death by disease shows a death
      scene and prompts the player to create a new character** (user).
    - **Enslaving: on a failed mental save the hero loses a turn** (user). **WIS or INT is fixed per monster
      when it spawns** (user).
  - Private transcription: `ref/sh/dungeon_denizens.json` (gitignored; 20 rows `{type, minion, elite, boss,
    mage, civilian}`).
  - **Role monsters are picked by average HD, not from the list (user, 2026-11-16).** The list still gives the
    denizen types, their names and the role names (civilians, the generic-stat fallbacks). The average HD of the
    list's known BFRPG monsters per role became `avg_hd` in `dungeon/role/roles.json`: **basic 1.43, minion 1.5,
    elite 3.25, boss 5.33** (from the private list; mage 3.0 from one monster, civilian none). **When a dungeon
    is created, each denizen role with an `avg_hd` gets one BFRPG monster with HD avg_hd − 1 … avg_hd + 1**
    (whole HD; "1/2" counts as 1), **the hex's terrain monsters first**, else any monster, weighted by
    frequency, not repeating a monster within the denizen when another fits (`pickRoleMonsters` in
    `dungeon.ts`; stored as `DungeonState.roleMonsters`, logged at creation; the monster shows under its own
    name). So basic and minion are HD 1–2, elite 3–4, boss 5–6.
    - **Mage keeps the generic caster stats for now** (user, 2026-11-16): no `avg_hd`, because a picked
      BFRPG monster would lose the spellcasting. Add `avg_hd` to the mage row to change that.
    - Dungeons saved before this have no `roleMonsters` and keep the list's monster keys.
    - **Any monster may fill a role, animals included** (user, 2026-11-16: a pony or mule can be a minion; no
      filter).
- **Step 4, the dungeon's threat T** (user): roll **2d6 on the threat-adjustment table** (L = the hero's
  level; replaces "T = hero level for now" from the wilderness notes):

  | 2d6 | T |
  |---|---|
  | 2 | L + (1d4 − 1d4), min 1 (`rollThreatOptions`' random option) |
  | 3 | L − 1, min 1 (its dangers were overblown) |
  | 4 | L, but **after half the locations are explored T rises by 1d4** (a hidden power) |
  | 5 | L on the first expedition; **every later expedition is at T + 1d4** (they sent for help) |
  | 6–10 | L |
  | 11–12 | L + 1d4 + 2 (much worse than expected) |

  - **The dungeon's T is fixed when it is first entered** (user): it is stored on the dungeon and **does not
    follow the hero's level** later (entered at level 3 → T 3; back at level 10 → still T 3, or T 3 + 1d4
    on row 5).
  - Row 5: **the 1d4 is rolled once**, at the second expedition; **every later expedition uses that same
    T + 1d4** (user).
  - Row 4: "half the locations" counts **all wings together** (user). The rise is permanent (stored).
  - **T is visible to the player** (user).
- **Dungeons persist** (user): the hero can leave and come back, so the dungeon's information and layout
  (type, size, wings, denizens, T, map, what was explored) are kept, tied to its world-map hex.
  **Each expedition is its own adventure** (user); the Defy Death die resets.
- **Dungeon XP is by rooms explored, about 10 rooms = 1 XP** (user, 2026-11-16; replaces the flat +1 XP per
  completed adventure for dungeons). **A small dungeon (< 10 rooms) fully explored gives 1 XP; 19 rooms
  also give 1 XP** (user). Claude's reading (confirm): the dungeon counts its explored rooms across all
  expeditions; XP earned so far = ⌊explored ÷ 10⌋, or 1 if the dungeon is fully explored and that is 0.
  Each expedition awards the difference from what was already given. **Confirmed by the user:** explored
  rooms carry over between expeditions (7 rooms and leaving = 0 XP now, the 7 count next time).
  **XP is paid when the hero leaves the dungeon alive, however they leave** (walking out, teleport, word of
  recall) (user).
- **A fully explored dungeon is marked complete on the world map** (user).
- **Goal hook (built, user asked to leave it abstract):** `DungeonState.goal = {goal, roomId, absent}` with
  `goal: {kind: 'unique_boss'} | {kind: 'quest', id, label}`. A future quest system sets a `quest` goal; the
  goal roll then marks the room (`contents.goal`) instead of placing the unique boss.
- **Dungeon goals (user, side note; build later, with a quest system):** a dungeon can have a goal (kill
  the villain, find a MacGuffin). **On exploring each room, roll 1d20: on a 20 the goal is in that room.**
  **Once half the dungeon's rooms are explored, add a cumulative +1 for each room explored after the
  halfway point.** **Reaching the last room without finding it: roll 1d2; 1 = the goal isn't in this
  dungeon, 2 = it is in this last room.**
- **Unique boss (user, 2026-11-16):** each dungeon has **a chance of a unique creature, the dungeon's boss**:
  a **monster from the hex's terrain with HD from T+3 to T+5**, guarded by **3d6 HD worth of minions, elites
  and mages** (the "N HD worth" rule). It **always carries the maximum treasure type it can carry**.
  - **In a dungeon without a goal, the unique encounter is the goal**: the goal's d20 roll (with the
    halfway bonus and the last-room 1d2) is made **before** the room's contents; **on a hit the unique
    encounter replaces all the room's other contents**.
  - **Treasure: always present (100 %), the highest H it can carry** (user). (Claude: which H a monster can
    carry is set when the treasure tables are built; likely Hn with n by HD, capped at H11.)
  - **No terrain monster with HD T+3 … T+5 → a generic Boss** (the role table) **with the special-ability
    roll** (user).
  - **A dungeon with a goal has no unique boss** (user).
  - **Unique bosses get the special-ability roll** (1 in 6 chance of 1d6−2 abilities) (user).
  - **The chance is the goal roll itself** (user): every dungeon without a goal rolls for its unique boss
    room by room (d20, 20 hits, cumulative +1 per room after the halfway point, then the last-room 1d2).
    Large dungeons almost always end up with one; small ones often don't (the last-room 1d2 decides).
- **Exploration is played in turns of about 10 minutes** (user), tied to the world clock (Claude: the
  world's `day` is already fractional, so a turn adds 1/144 day). **In one turn the hero does one of:**
  1. **explore a new room**;
  2. **go back through at most 2 explored rooms**;
  3. **first aid: heals as a potion of healing** (the `healing` effect, 1d6+1 through the damage table),
     **once after each fight** (user).
  - **Exploring a room includes dealing with what is in it** (traps, encounters, features) in that same turn
    (user). **Searching a room for hidden treasure takes 1 more turn** (user).
  - **Traps and hazards trigger only once, when the room is first explored** (user).
  - **Leaving: the hero must backtrack to the entrance** (2 explored rooms per turn, with the usual
    wandering checks) (user), **or escape with a *Teleport* or *Word of Recall* spell or scroll to the nearest
    settlement**, if they have one (user).
  - **Moving by magic inside the dungeon: go at once to an explored room without spending the turn's
    action; it uses a spell slot (or the scroll)** (user):
    - ***Misty Step*: range 1 room; a new spell, Magic-User list only, level 2** (user; Claude's level and
      range, accepted). **Added** in `spells/extra_spells.json` (BFRPG has none; own description);
    - ***Dimension Door*: range 2 rooms** (user);
    - ***Teleport***: any explored room (Claude's suggestion, accepted), besides escaping to the nearest
      settlement (user).
- **End-of-turn check for wandering encounters** (user): **roll 1d6; on a 1 an encounter happens.** How often
  the check is made depends on the dungeon's **noisiness**: an active dungeon checks after every turn, a
  quieter one every 3 or even 6 turns.
  - **Noisiness = the number of turns between checks, 1–6 on a bell curve, mostly 2–4** (user). Claude's
    curve: **⌊2d6 ÷ 2⌋**, rolled once when the dungeon is created and kept: 1 → 8 %, 2 → 19 %, 3 → 31 %,
    4 → 25 %, 5 → 14 %, 6 → 3 % (2–4 = 75 %).
  - **Wandering encounters use the same encounter table as room encounters** (to be described), but **never
    give treasure** (user).

### Urban adventure plots (user rules, 2026-11-13; **built 2026-11-14**, scenes not yet)
- **Flow: draw plot → draw scenes → resolve scenes → update result.** Plots and scenes are **separate objects**.
  The plot is drawn **once**, at random (one of **8 main plots**), when an urban adventure is created, to set up
  the story. Scenes are drawn as many times as needed. **Victory Points are handled by scenes, not plots.**
- Two key NPC roles in urban adventures: **antagonist** and **target** (victim).
- **Scene types:** *Investigation* (the hero finds a Clue), *Conflict* (the hero fights the antagonist's
  minions), *Action* (needs a Clue from an investigation; a climactic action between the hero and the antagonist).
- **Drawing an actor (user):** the player chooses **one of the NPCs already in the zone, or a new random
  (UNE-generated) one**.
- **Plot 1, Assassination:** the antagonist wants to assassinate the target. First draw the antagonist OR the
  target (**random 50/50**, user). **The UI must state clearly whether that first character is the
  antagonist or the victim (target)** (user), e.g. a prominent role label on the draw screen and on the NPC
  afterwards, not just a log line. The other is drawn only after a **successful investigation scene**. Scenes
  revolve around identifying the assassins, protecting the target, and so on.
- **Plot 2, Theft:** the antagonist wants to steal items from the target. Same flow as plot 1 (random 50/50
  first draw with a clear antagonist/victim label; the other actor after a successful investigation), but the
  goal is stealing, not killing.
- **Plot 3, Kidnapping:** the antagonist has kidnapped the target. **The target is always drawn first** (no coin
  flip), **preferring characters the hero already knows** (more emotional stakes): the draw screen should
  put existing NPCs first / recommend them over a new random one. "Known" = **NPCs in the current city only**
  (user, for simplicity), **sorted by relationship to the hero**, closest first (loved → hated, the
  `RELATIONSHIPS` order). The antagonist's identity is revealed only
  after a successful investigation scene.
- **Plot 4, Disaster:** a disaster has struck a location. Draw a **location** (a simple noun, from
  `urban/location/*.json`), then a **disaster** (`urban/disaster/*.json`), then **three NPCs who must be saved**
  (each drawn as usual: an NPC in the zone or a new random one). **The third NPC can't be saved until the
  action scene has been concluded.** Data folders follow the items convention (`{key, name}` arrays, every
  file loaded, see `urban/README.md`); the user will add more entries. Claude added plague outbreak, magical
  accident and explosion to the user's disasters ("etc.").
  **No antagonist (user):** the action scene is mostly **against the disaster itself** (putting out the fire,
  holding up the roof…). Plots that fight someone behind a disaster come later (plot 7 or 8). So the action
  scene's "climactic action vs the antagonist" is per plot: scenes must not assume an antagonist exists.
- **Crimes (plots 5, 7, 8; user 2026-11-13):** these plots draw a **crime**: a **crime type**
  (`urban/crime_type/`) and a **crime location** (`urban/crime_location/`, kinds of place, separate from plot 4's
  locations). **For a crime that has already happened (plots 7, 8)** also a **witness** (`urban/witness/`), and
  **for plot 7** the **reason no action was taken** (`urban/inaction_reason/`). Reasons can carry an `effect`:
  *Culprit's status* → `antagonist_min_power: "comparable"` (the antagonist is at least equal to the hero);
  *No witnesses* → `no_witness: true` (the witness drawn is set to null). Draw order: crime type, location,
  witness, then reason, so the reason can clear the witness. Claude added smuggling and forgery to the crime
  types ("etc."). Formats in `urban/README.md`.
- **Plot 5, Scheme:** the antagonist is scheming a crime to harm the target; the story is about stopping it.
  First draw the antagonist OR the target (random 50/50 like plot 1, Claude's reading; clear
  antagonist/victim label). **After a successful investigation scene, draw the other actor AND the crime**
  (crime type + crime location only: it hasn't happened yet, so no witness or inaction reason).
- **Plot 6, Rising ambition:** the target wants to advance their career or business but faces sabotage from the
  antagonist; the goal is to **help the target achieve their goal**. **Draw the target first** (no coin flip);
  the antagonist after a successful investigation scene. (The target's job title gives the career context.)
- **Plot 7, Injustice:** the target suffers the consequences of a crime the antagonist committed. **Draw the
  target first** (no coin flip), **then the full crime at once**: type, location, witness and the reason no
  action was taken (the reason's `effect` applies: *No witnesses* clears the witness; *Culprit's status* makes
  the antagonist at least comparable in power when drawn). The antagonist's identity is uncovered only by a
  successful investigation scene. **Goal: uncover the antagonist and make them face justice.**
- **Plot 8, Persecution:** the target belongs to a **marginalized group** (`urban/marginalized_group/`; Claude
  added foreigners, demi-humans, former convicts to the user's list) and suffers from problems caused by the
  antagonist. Draw the target (+ group) and a crime **with a witness** (no inaction reason). Then draw the
  antagonist and **randomize whether they belong to the same group**:
  - **Same group:** the antagonist committed the crime against **another NPC (an "actor")**, and the whole
    group is being persecuted for it. Goal: make the antagonist face justice **and** help the group.
  - **Not the same group:** the crime was committed **against the target** (a hate crime). Goal: protect the
    group from further hate crimes, defuse tensions between the groups, and confront the antagonist.
  - **50/50** (user), rolled at the start (it decides the crime's victim and the goal); **the antagonist's
    identity stays hidden until a successful investigation** (user).
- **Implementation:**
  - Pure rules in `src/rules/plots.ts`: `resolveUrbanData`, `drawCrime`, `setupPlot`/`drawPlot` (uniform d8),
    `assignSlot`, `revealAfterInvestigation`, `dropMissingNpcs`, `plotGoal`/`plotSummary`, `PLOT_INFO` (plot
    names are Claude's working titles; kidnapping's and theft's goal wording is Claude's).
  - A `Plot` has **role slots** `{id, role: antagonist|target|rescue|actor, label, npcId, hidden, minPower,
    preferKnown, note}` plus the facts (`crime`, `crimeHidden`, `disaster`, `group`, `sameGroup`), `investigated`
    and a roll `log`. One NPC can't hold two slots. Removing an NPC reopens its slot.
  - Stored on the urban `Adventure` as `plot` (drawn in `NewAdventureMenu` when the adventure starts), read by
    `src/storage/plotSave.ts` inside the adventure save (no version bump: an optional field). Changed through
    `useAdventure().updatePlot(pureFn)`. Data: `src/data/urbanData.ts` (`urbanData()`, eager globs).
  - UI: `PlotPanel` (on the city map in the location tab, while the urban adventure runs in that city):
    summary, **goal**, facts, and each slot with a **colored role badge** (antagonist red, victim blue, to save
    green, crime victim purple); "Draw the …" opens `ActorDrawMenu` (city NPCs sorted by relationship, or
    "Generate a new NPC…" through `NpcGeneratorMenu` with a role banner and the slot's `minPower`). NPCs show
    their role badge in the list and a role banner on their panel. The adventure bar names the plot.
  - **A won Investigation scene does the reveals** (`resolveUrbanScene` calls `revealAfterInvestigation`);
    the temporary button is gone.

### Urban adventure scenes (user rules, 2026-11-14; challenges not yet)
- **Victory Point race to 10** between the hero and the opponent (the antagonist; "The disaster" in plot 4).
  - **Any won scene: hero +1 VP. Any lost scene: opponent +1 VP.**
  - **Investigation** win: also **+1 Clue**. **Conflict** win: also **opponent −1 VP** (never below 0).
    **Action** (needs ≥ 1 Clue) win: also **+1 bonus VP** (2 in all).
  - **After every Investigation or Action scene** (won or lost): roll **1d10**; **≤ the number of
    Investigation + Action scenes taken in this adventure (this one included)** → opponent +1 VP.
  - **Opponent at 10 → the opponent wins** (the adventure is lost). **Hero at 10 → the next scene is the
    final Action scene**: winning it wins the adventure; losing it follows the normal loss rule, and the
    hero must play the final scene again.
  - **Rest between scenes** (end the day: HP to max, spell slots readied as with New day): **opponent +1 VP**.
- **An Action scene spends its Clue when it starts** (user, 2026-11-14: a new Clue is always needed;
  `ACTION_SCENE_CLUE_COST`; calling the scene off refunds it). **The final Action scene needs no Clue** (confirmed).
- **Both sides at 10 → a showdown Action scene** (user): win → the hero wins, loss → the opponent wins.
  The showdown changes no VP (no Clue, no progress roll; resting is blocked until it's played). This happens
  whenever both reach 10, e.g. the progress roll after the hero's 10th VP, or failing the final scene.
  **VP are capped at 10** (Claude's choice, so a tie is exactly 10–10 and the grade below stays consistent).
  Winning the final scene changes no VP either.
- **Result grade (user), once a winner is known: hero VP − opponent VP.** ≥ 5 **Total victory**; 1–4
  **Partial victory**; 0 **Pyrrhic victory** for whoever won the showdown; −1 to −4 **Partial loss**; ≤ −5
  **Total loss**. **The DM (player) decides what it means**; the app only shows it (`victoryGrade`,
  `VICTORY_GRADE_INFO`, also logged).
- **Challenges (user, 2026-11-14; `src/rules/challenges.ts`):** every scene has one, a **check** or a
  **fight** (plus a few special steps below), and its result is the scene's result. **Each scene type has its
  own list** (`SCENE_CHALLENGES`), drawn uniformly when the scene starts (`drawChallenge`, logged). All three
  lists exist (Investigation, Conflict, Action); `manualChallenge` (player picks Check or Fight) remains for a
  scene type without a list.
  A challenge is a **sequence of steps** (`steps`, or a 1d2 table of sequences `d2Steps`); every step must be
  won (`advanceChallenge` moves on, e.g. the check after a fight); losing any step loses the challenge.
  - **DC = 9 + ⌊T/2⌋** (`challengeDc`), T = the adventure's threat.
  - **Check:** the player picks the skill or save (rolls.json, non-attack); 2d8 + SH ability mod + traits +
    best specialist (`rollCheckChallenge`; the sheet supplies the modifiers).
  - **Fight:** combat isn't built, so the player reports Won/Lost. **A lost fight is a lost scene** (normal
    loss rules) **plus a DEX save** (`dexterity_save`) vs the same DC (`rollFightLoss`): success → **flees**;
    failure → **1d2: left for dead (HP 1) or captured (HP = ⌊max HP / 2⌋, min 1)** (`fightLossHp`).
- **Investigation challenges (user, 2026-11-14; 1d10; wording is ours):**
  1. **Hunt up** an actor who can give a Clue: check.
  2. **Infiltrate** a location: check; **a failed check → a fight** (the fight decides).
  3. **Tail** an actor: check; failed check → fight.
  4. **Search** a location: 1d2: 1 fight, 2 success.
  5. **Stake out** an actor OR a location (random): check, and **the opponent gains 1 VP for the delay**
     (applied when the scene ends, win or lose; Claude's reading).
  6. **Ambush** an actor: fight.
  7. **Trick** an actor: 1d2: 1 fight, 2 success.
  8. **An allied actor helps**: 1d2: 1 fight (protect the ally), 2 check (help them).
  9. **Bribe** an actor: 1d2: 1 → **a Conflict scene is played at once; its result is this challenge's
     result** (the Investigation is `suspended` meanwhile; both scenes apply their normal VP effects; the
     nested scene can't be called off). 2 → **a cost**: pay it to succeed; can't pay (or refuse) → fail.
     **Cost = power rank (much weaker 1 … much stronger 5; unknown = comparable 3) × T × 10 gp**
     (`bribeCostCp`, Claude's formula, the user asked for one that scales with power).
  10. An actor with a Clue **finds** the hero: fight.
- **Conflict challenges (user, 2026-11-14; 1d10; wording is ours; "foe" = the antagonist):**
  1. Fight a **minion** of the antagonist: fight. (No actor or location: `subjects: []`.)
  2. **Intimidate** an associate of the antagonist: check.
  3. **Support** an actor working against the antagonist for their own reasons: 1d2: 1 fight, 2 check.
  4. **Sabotage or steal** something of the antagonist's: 1d2: 1 **fight, then check**; 2 check (the check
     always decides whether you destroy/steal it).
  5. **Ambushed** at a location: fight.
  6. **Discredit or frame** an actor (an ally of the antagonist): check.
  7. **Betrayal** by an actor: fight. (Draw menu recommends known NPCs: Claude's touch.)
  8. **Outmaneuver** a local official the antagonist bribed or suborned: check; **afterwards (win or lose)
     1d2: on 1 the city's heat +1** (`heatOnD2`, applied in `resolveUrbanScene`).
  9. **Do a friendly actor a favor**: 1d2: 1 **fight, then check**; 2 check. **Winning raises the actor's UNE
     power one step** (`powerUpOnSuccess`, `raisePowerLevel`; capped at much stronger; an NPC without a UNE
     profile can't be raised, and the log says so).
  10. **Eliminate an outsider** the antagonist brought in: fight. **Always a new NPC** (`newActorOnly`: the
      draw menu hides existing NPCs).
  - Actors can carry a role label (`actorLabel`: Ally, Rival of the foe, Ally of the foe, Betrayer, Friend,
    Outsider), shown on the badge and the draw menu. The Bribe's nested Conflict scene draws from this list too.
- **Urban fight difficulty (user, 2026-11-14): 1d8 + ⌊T/2⌋** (+ a challenge's `fightDifficultyBonus`).
  Rolled once per challenge, when its first fight comes up (`ensureFightDifficulty`, run by `updateScenes`
  after every scene change; logged; shown on the fight step).
  - **The difficulty picks the foes (user tables, 2026-11-14, `excel/urbanFightDiff.xlsx` → `urban/fight_difficulty/`
    and `urban/foe/`; `src/rules/urbanFight.ts`). Results above 11 use 11.** 1: 1d6 Vermin; 2–3: 1d4+T Rabble;
    4: 1d4+T Rabble + 1 Veteran; 5: 1d4+T Soldier; 6: 1d6+T Thug + 1 Veteran; 7: 1 Sorcerer + 1d6+T Vermin;
    8: 1 Brute + 1d4+T Thug; 9: 1 Tank + 1d4+T Thug; 10: 1 Swarm; 11: 1 Elite Slayer. Foe stats (HD, AC, attack
    bonus, damage, morale, skill, move) may use T (Brute HD T+2, Swarm HD 2T…). `foeMonster` turns a foe into a
    monster at T (one attack option `"1 attack +AB dmg"`); `generateUrbanFight` rolls the counts (min 1) and
    spawns them. The combat window's setup shows the row and a **Generate these foes** button (fight steps pass
    `threat`). **Urban foes carry no treasure** (user, 2026-11-16): the hero is rewarded with the G treasure
    of a completed urban adventure.
  - **The Sorcerer is a spellcaster (user, 2026-11-14): caster level = the hero's level, the spell slots of that
    level, and one random spell of the matching level per slot from the list.** Data: foe `caster_class`
    (`"Magic User"`: its slot table and `spell_list`; Claude's choice of list). `rollFoeSpells`, `spawnFoe`;
    `MonsterInstance` has `casterClass`, `casterLevel`, `spells: EnemySpell[]` (`{key, name, level, used}`; empty
    for others). The same spell can fill two slots. **The DM marks a spell cast** with a checkbox under the
    enemy's name in the fight (`setEnemySpellUsed`, logged, undoable; ⓘ info on hover). Casting doesn't spend the
    enemy's attack or apply any effect: the DM resolves it (spells in combat aren't automated).
- **Action challenges (user, 2026-11-14; 1d10; wording is ours):**
  1. **Convince an actor close to the antagonist to betray them**: check; failed check → fight.
  2. **Destroy a safe house or sanctum**: 1d2: 1 fight, then check; 2 check (the check decides).
  3. **Give the Clue** (the one spent on this scene) to an actor who makes the antagonist's deeds widely
     known and condemned: check.
  4. **Face the antagonist's best warriors**: fight, **fight difficulty +1**.
  5. **Plunder** a resource the antagonist needs: **the player chooses a check at DC +2 or a fight**
     (`choice` step, `chooseApproach`, `choiceCheckDcBonus`; stored as `checkDcBonus`).
  6. **Destroy information** the antagonist needs: check; failed check → fight.
  7. **Rally** an actor and their comrades: check.
  8. **Guide the target (victim) or another actor** out of the antagonist's reach: 1d2: 1 fight, then check;
     2 check. The plot's target is offered as a one-click actor (`suggestTarget`).
  9. **Bring in an outside authority** (always a new NPC): check.
  10. **Sabotage a tool** the antagonist needs: check.
  - **The escape scene doesn't draw: it is always a choice between a check at DC +2 or a fight** (user,
    2026-11-14; `ESCAPE_CHALLENGE`, `escapeChallenge()`). Final and showdown scenes draw from this list.
  - **Actors** are drawn like plot roles (`ActorDrawMenu`, now generic: `role` + `excludeIds`): an NPC in the
    city or a new UNE NPC; the steps stay hidden until the actor is drawn. **Locations** are random entries
    from `urban/location/`. All dice (1d10, subject, location, 1d2) are rolled when the scene starts.
  - Model: `ActiveScene.challenge: SceneChallenge = {key (null = player-picked), subject, actorId, location,
    d2, step, next, checkDcBonus, fightDifficulty}`; steps `check | fight | success | conflict | bribe | choice`. Old saves (`"check"`/`"fight"`) convert.
    UI: `ChallengeBox.tsx`. Pure: `setChallengeActor`, `checkFailedIntoFight`, `startNestedConflict` (scenes.ts).
  - **Captured** (`SceneState.captured`): the next scene must be an **escape Action scene: no Clue, normal
    Action VP rules** (user); winning frees the hero, losing keeps them captured (try again). Rest is blocked
    while captured. An escape scene can also be the final/showdown one. Fleeing during an escape scene's lost
    fight does not free the hero (Claude's reading; only winning the escape does).
- Pure rules: `src/rules/scenes.ts` (`SceneState = {heroVp, opponentVp, clues, active, history, rests,
  outcome, log}`, `startScene`, `cancelScene`, `resolveScene`, `restBetweenScenes`, `sceneStartProblem`,
  `mustPlayFinal`, `mustPlayShowdown`, `progressScenes`, `victoryGrade`). Stored on the urban `Adventure` as `scenes` (separate from `plot`;
  missing = none played; read by `src/storage/sceneSave.ts`, no version bump). `adventure.ts`:
  `adventureScenes`, `updateScenes`, `resolveUrbanScene`. Provider: `startScene`, `cancelScene`,
  `resolveScene` (pre-draws the d10), `restBetweenScenes`.
- UI: `ScenePanel.tsx` next to the plot card (`.adventure-board` in the city tab): **two VP meters (hero
  green, opponent red)**, Clues, scene buttons (disabled with the reason), Won / Lost / call off, Rest, log.
  The Adventure line's **Complete is disabled for urban adventures until the race is won**; a lost race shows
  **End (lost)** (no XP, heat check as usual).
- **The scenes reach the sheet through `HeroActionsContext`** (`<HeroActionsProvider>` in `App.tsx`):
  `CharacterSheet` registers `rest()`, `rollModifiers(rollKey)`, `applyFightLoss(outcome)`, `moneyCp()` and
  `pay(cp)` on every render
  (it owns the character state and stays mounted while hidden); callers use `useHeroActions().current()`.

### Monsters (user rules, 2026-11-14; combat system not built yet)
- **Scarlet Heroes stat block**, not BFRPG's: armor class, **hit dice = HP** (3+2 → 5, 1-1 → 1, min 1),
  movement, **skill bonus** (added to the monster's checks and saves, e.g. +1 on a throw/save), **number
  appearing** (a number or dice: roll 1d4 to see how many bears appear), **treasure** (an SH code), **morale**,
  and **attacks**.
- **Attacks are options, like skills:** `"2 claws +4 1d3/1d3"` = two claw attacks at +4, 1d3 each;
  `"1 bite +4 1d6"` = one bite; **one option can combine strikes** (user): `"2 kicks 2 claws + 10
  1d6/1d6/1d6/1d6"` = 4 attacks at +10, 1d6 each (damage per attack in strike order, or one roll for all;
  `MonsterAttack.groups`). **Each attack has its own attack roll and damage roll** (user; `rollAttackOption`:
  d20 + bonus vs AC, natural 20/1 as for the hero). **Weapon users** (user): `"weapon +x"`; **when spawned they
  get a random weapon from the weapon list** (`allWeapons()`, Claude's reading of "weapon type list") and
  attack with its damage and bonus (+ atk + enchantment); `spawnMonster` / `spawnGroup` (rolls number
  appearing, each gets its own weapon; no weapons → unarmed 1d2). **`special`** (user): a list of special
  skill names, rules later. **`description`** (user): required text, in the user's own words. **The monster picks one option per action unless stated otherwise**
  (`attack_mode: "all"` for those).
- **Treasure categories (user):** **G1–G10** NPC treasure, **C1–C9** ruin treasure, **H1–H11** monster hoard
  (most monsters), **M1–M4** pure money. **Built 2026-11-16** from the user's book: see "Treasure".
- **Monster treasure is rolled when a monster is created** (user, 2026-11-14; `rollMonsterTreasure`, in
  `spawnMonster`, per monster). HD = the hit dice **count** ("3+2" → 3; `hitDiceCount`).
  - **Chance:** HD 1–5: **20%**; higher HD, higher chance, up to 100%. Curve (Claude's): even steps from 20%
    at HD 5 to **100% at HD 11** (6: 33, 7: 47, 8: 60, 9: 73, 10: 87).
  - **Hoard:** uniform in **H(HD − 3)…H(HD)**, within H1–H11; **HD 1–5 at most H3** (the user's "low HD:
    H1 to H3", which with the formula gives HD 4 → H1–H3, HD 5 → H2–H3).
  - **Supreme monsters, HD 25+, are final bosses** (user): they always carry the **Endless** treasure: the
    hero gains **infinite wealth** (`SUPREME_HD`, `ENDLESS_TREASURE`, `isSupremeMonster`): costs are no longer
    charged (user, 2026-11-16; see "Treasure").
  - Data `treasure`: absent/`"auto"` → this algorithm (`"endless"` also accepted as a fixed code); `null`/`"none"` → none; a code → always that code
    (Claude's design, e.g. for NPCs with G-treasure). `Monster.treasure` is a `TreasureRule`.
- Data: `monsters/*.json` (user-entered from their copy; SH is copyrighted), loaded through `ItemSource` like
  items; format in `monsters/README.md` (the README's example has made-up numbers apart from the bear's
  attacks). Rules: `src/rules/monsters.ts` (`resolveMonster`, `hitDiceToHp`, `parseAttack`,
  `parseTreasureCode`, `allMonsters`/`findMonster`).
- **The BFRPG bestiary is converted (user, 2026-11-14): `monsters/bfrpg_monsters.json`, 293 monsters,
  generated by `scripts/convert_bfrpg_monsters.py`** (don't hand-edit; rerun the script). **CC BY-SA 4.0**:
  attribution in `monsters/README.md`, and **the app credits it** in the Credits window.
  Conversion choices (Claude's): skill bonus 0; BF treasure None → none, other letters → rolled from HD;
  same-named monsters get "(HD n)"; unconvertible attack parts kept as BF text in `special`
  (`Attacks (BF): …`); attacks without BF damage dice get a marked placeholder 1d4. Details in the README.
- **Fast search (user: "quickly query by name and HD"):** `queryMonsters({text, minHd, maxHd, limit})` with a
  once-built index (`monsterIndex()`: sorted list, HD buckets, name words). Words match **word starts** in any
  order. The combat setup uses it (search box + HD from/to, first 25 results).

### Combat (user rules, 2026-11-14; `src/rules/combat.ts`, UI `CombatWindow.tsx`)
- **Order:** **the hero always acts first**; other combatants act in **1d8 + DEX mod** order (monsters have no
  DEX: +0; ties keep their order). **Surprise round:** the side that starts the fight gets one free round,
  then normal rounds (the hero's surprise round is round 0, and the enemies don't act in it; the enemies'
  surprise round is played at once when the fight starts).
- **The hero's turn:** a **30' move**, **one action** (attack, spell, or another 30' move), and **once per turn
  the Fray Die**. "Spell / other" just spends the action: spells are cast from the sheet (no targets yet).
  On the battle map moves are real (see Battle map); a fight without a map (tests) only logs them.
- **Attack:** 1d20 + attack bonus vs AC (natural 20 hits, natural 1 misses). **Damage = the damage roll's
  TOTAL through the damage table** (1 → 0, 2–5 → 1, 6–9 → 2, 10+ → 4), **for the hero and for monsters**
  (`rollDamage`, `shDamagePoints`). (SH's book reads each die separately; the user's rule uses the result, as
  for healing.) Monster HP = hit dice (see Monsters).
- **Fray Die:** no modifier, always hits, damage through the table; **only enemies with HD (count) ≤ the
  hero's level**, except an **omni** Fray Die (class `special` `omni_fray_die`: Magic User, any enemy; a d4
  deals 0–1). No overflow to other enemies (not specified).
- **Morale:** **2d6 higher than morale → it flees**; morale 13 never flees (monster `morale` is now 2–13).
  **Undisciplined (morale < 9) enemies check whenever an enemy dies; everyone checks once half the enemies
  are dead; the DM can call one any time** (one enemy or all). **At most 2 checks per enemy; passing 2 → its
  will hardens (never flees).**
- **Enemy turn (Claude's defaults):** each active enemy, in initiative order, uses **one attack option picked
  at random** (all options for `attack_mode: "all"`), every strike rolled separately against the hero's AC.
- **End:** won when no enemy is left fighting (dead or fled); **lost when the hero reaches 0 HP or gives up**.
  **At 0 HP (user): the fight is lost and HP is set to 1**, then the fight's other rules apply.
  In a scene's fight step, won → the step is won; lost → the usual lost-fight rules (DEX save to flee, else
  left for dead / captured), which then set HP (`applyFightLoss`).
- **After-fight quick heal (user, 2026-11-15):** after each fight (won or lost) the hero may heal **up to 2 HP of
  the damage suffered in that fight**, never above the HP the fight started with (old wounds can't be quick
  healed; e.g. 7/10 → takes 1 → 6/10 → heals back to 7/10, not 8). Once per fight, no dice. Button "Catch your
  breath" on the end screen (`quickHealAmount`, `quickHeal`; `CombatState.startHp`, `quickHealed`).
  Confirmed by the user: "damage suffered" = start HP − HP at the end (HP healed mid-fight counts against it);
  on a lost fight, the loss rules that set HP still apply afterwards and override the heal.
- **Hero snapshot** (`HeroCombatant`, from the sheet via `HeroActionsContext.combatProfile()`): HP (blank →
  max), AC, level, Fray Die, and **one attack per weapons-tray row** (shop weapons: best attack stat, class AB,
  atk + enchantment, class cap, melee effects, trait/specialist roll bonuses; hand-written rows: STR, AB, their
  atk, capped damage; none → unarmed from the `unarmed` weapon type). **STR is not added to damage** (not
  specified). HP changes are written to the sheet as they happen (`setHp`).
- **Setup:** enemies from `monsters/` (number appearing rolled, weapons and treasure rolled per monster) or a
  **quick enemy** typed in (name, HD, AC, one attack line, morale, how many); surprise: none / you / them.
  In an urban fight step, **Generate these foes** adds the difficulty table's foes (see Urban adventure scenes). The fight isn't saved (a reload loses it).

### Battle map (user design, 2026-11-14; built: `battleMap.ts`, `battleMapGen.ts`, `combat.ts`, UI `BattleMapView.tsx` in `CombatWindow.tsx`, save `fightSave.ts`)
Fights take place on a square grid inside the combat window (made larger). Rules will be pure, in
`src/rules/` with tests; the map generator uses the injectable RNG.
- **Grid:** **5' squares; diagonals cost 5'.** The hero's 30' move = 6 squares (a second 30' as the action).
  Monsters move at their `movement` speed (feet ÷ 5).
- **Terrain (per square):** **floor**; **wall** (blocks movement and line of sight); **difficult** (costs double);
  **cover**, two kinds: **partial −2, heavy −4** to attacks against the target ("simple version", user);
  **water** is a **layer over any terrain type** (user): **walkers pay double** to move through it.
- **Special movement (user):** **fliers and burrowers ignore all terrain**, walls included; they may **pass
  through** walls but **not stop** in one, and **walls still block line of sight** (attacks both ways).
  **Swim-only** monsters (e.g. `"Swim 30'"`) **move only in water**; a fight with one uses a map that is
  **more than 70% water**, and walkers start on land squares.
- **Size:** **HD > 16 → large (2×2)** by default; monster data `size: "small"` or `size: "large"` overrides
  either way (user). **The DM can change a creature's size during the fight:** growing takes the nearest free
  2×2 block that includes its square (refused with a message if none); shrinking keeps the block's top-left
  square. An attack on a 2×2 creature can target any of its 4 squares.
- **Starting distance (user): 2d6 × 10'** between the hero and the nearest enemy; the other enemies are
  placed around that one. Hero and enemies start on opposite sides.
- **Map presets (user):** each terrain type (now the **terrain list**, `terrain/*.json`: see Terrain types) has
  **small, medium and large** presets; **the smallest preset that fits the distance is used**, sized so the split is
  about 30/40/30 (user chose "resize the presets"): 2d6 **2–5** (≤ 50') → **small 14×14** (27.8%), **6–8**
  (≤ 80') → **medium 20×20** (44.4%), **9–12** (≤ 120') → **large 30×30** (27.8%). (The user's first sizes,
  6/15/30, couldn't hold the rolled distances.)
- **Generate, then edit (user):** a map is generated per fight from the preset; during setup the player can
  paint terrain (and move tokens) before starting.
- **Attacks (user: reach & range, terrain & cover):** **melee only against an adjacent foe** (diagonals count).
  **Missile/thrown:** up to the weapon's max range (`range` / `throwRange`) with line of sight; **0 to ½ max
  range: no modifier; ½ to max: −2; beyond max: no attack** (no +1 short band). **−5 when shooting while
  engaged** (BFRPG). Cover applies its penalty. Charge and engagement / parting shots: **not used** (user
  didn't pick them).
- **Fray Die (user):** the target must be **in range of the currently selected weapon** (melee: adjacent;
  ranged/thrown: in range with line of sight). **Magic User (omni Fray Die): no range limit and no line of
  sight needed: it hits anywhere.** The HD ≤ level rule is unchanged.
- **Enemy turn (automatic, user):** melee enemies take the **shortest path toward the hero** at their speed
  and attack if they end adjacent; enemies with a **ranged weapon keep their distance and shoot** when they
  have line of sight; an enemy that **fails morale runs to the map edge** and leaves the fight.
- **Saving (user):** the fight and its map are **saved** (own slot through `SaveStore`) and **cleared as soon
  as the fight is concluded** (won or lost). No extra cleanup when an adventure ends. `newGame()` resets it.
- **Token menu & zoom (user, 2026-11-15):** **right-click a token → context menu → Inspect** shows the monster's
  stat sheet (the shared info window, pinned; `monsterInfo`, which now also lists Movement and Size for a spawned
  enemy). The hero's Inspect is greyed out for now. A **zoom slider, 70%–300%** (step 10, `reset` back to 100%),
  scales the squares' pixel size and the tokens with them; the grid keeps its squares. Zoomed-in maps scroll
  inside a frame (max 75% of the window height). The zoom is shared by the setup and fight maps and isn't saved
  (Claude's choices).
- **Look:** plain coloured squares with the existing monster tokens first; the DCSS tile pack (approved)
  may come later.
- **Claude's defaults while building (not user decisions; change freely):**
  - Cover squares (crates, trees) also **cost double to enter**. Cover counts when it lies on the line between
    attacker and target **or under the target**, so a target standing in cover gets the penalty in melee too.
    The best line between any square of each creature is used (2×2 creatures see and are seen from all 4).
  - Walkers can't cut a corner between two walls. Nobody passes through an enemy; enemies pass through each
    other but can't stop on one. Movement text: the first speed is the walk; fliers / burrowers use their
    fastest speed; turning distances and other words (Unarmored, Human Form, Web) are ignored; unreadable → 30'.
  - Hero: free 6 squares; a move past the remaining free move spends the action for 6 more (`moveUsed`,
    `dashed`). The hero's map square starts on floor (cleared if needed), at column B, middle row.
  - Placement: the **first** enemy is the "nearest" one (as close to the rolled distance as the map allows,
    logged otherwise); others nearest to it but never nearer to the hero; walkers prefer land, swim-only in
    water, others only where they can walk to from the hero's side. Changing the enemy list re-places tokens
    on the same map. Water-heavy maps: land strips at the left (≥20%) and right (≥8%) edges, open water between.
  - Generators: each terrain's `battle_map` recipe (layout dungeon / street / outdoor, features per 100
    squares, pond chance, water patches, water-heavy); the numbers per terrain are Claude's. Urban fights
    start on "city"; others on "dungeon"; the player picks any terrain in the setup.
  - Enemy AI: shooters (any attack option with a range, i.e. a ranged weapon) pick the cheapest square they
    can shoot from, avoiding adjacency and preferring half range; otherwise they close in like melee. Melee:
    the cheapest square next to the hero, walking the shortest path as far as their move allows; no path →
    as near as possible. Options that can't reach aren't used; penalties lower the strike's bonus (logged).
  - Fleeing enemies leave the map at once (no running animation); the dead stay, faded, and don't block.
  - Throwable melee weapons give the hero a second attack, "(thrown)", at the throwing range (BFRPG thrown
    roll). Natural monster attacks are melee.
  - Saved fight key: `<adventure id>:scene<n>` (`n` = scenes finished). A saved fight with another key is
    dropped when a fight window mounts.

### Terrain types and where monsters live (user, 2026-11-14; `terrain/`, `src/rules/terrains.ts`)
- **User:** add every terrain in Wizardawn's BFRPG data file
  (https://greyhawk.games/wizardawn/data/data_bfrpg.txt, format https://greyhawk.games/wizardawn/data_help.php),
  and put its spawn data on the matching monsters. **One terrain list for the whole game**: the battle map now,
  **the world map and dungeon crawl later** (Claude chose a new data folder over the generator's hard-coded
  list).
- `terrain/terrains.json`: Wizardawn's 17 codes (DG dungeon; PF/PH/PM/PP/PS/PD temperate forest, hills,
  mountains, plains, swamp, desert; FW freshwater; SW sea; CF/CH/CM/CP snowy; TF/TH/TM/TS jungle) + our `city`.
  Each has `climate`, `setting` (urban / underground / wilderness / water) and a `battle_map` recipe.
  Descriptions are Claude's words. Format in `terrain/README.md`.
- Monsters: `terrains` (keys), `encounter_level` (Wizardawn's level), `frequency` (Wizardawn's ratio: higher =
  more common). The BFRPG monsters get them from `monsters/spawn/bfrpg_spawn.json`, written by the converter (`scripts/wizardawn_terrains.py`, name
  matching with a printed report); **235 of 293 matched; the other 58 have none (not guessed)**. The fight
  setup's monster search filters by terrain; the monster info shows "Lives in" and the encounter level.
- **Licence: Wizardawn's file says OGL 1.0a** (© Wizardawn Entertainment). **User (2026-11-15): comply with
  it.** `public/licenses/OGL-1.0a.txt` ships with the app (full text, designation of Open Game Content,
  Section 15 notices; linked from the Credits window). The spawn data is a **separate file,
  `monsters/spawn/bfrpg_spawn.json`** (merged into monsters at load), so OGL and CC BY-SA content don't mix.
  Details: `docs/reference/wizardawn/SOURCE.md`.
- Not used yet: encounter level / frequency (for random encounters later), the file's trap and loot lists.

### Treasure (user decisions, 2026-11-16; **built 2026-11-16**)
Every treasure code the app produces (monster H hoards, urban G rewards, ruin C1/C4/H2/H5, natural features C1
and "1d3 costly gems", dungeon M1/M2/C×share and the foes' hoards, a feature's valuable object, a gilded
monster's "valuables worth …", Endless) is **rolled into real loot and put on the sheet** (HeroActions
`gainTreasure(text)`; it replaced `noteTreasure`). Code: `src/rules/treasure.ts` (tables, codes, troves),
`valuables.ts`, `magicItems.ts`, `loot.ts` (`applyLoot`), `src/data/treasureData.ts`; UI `TreasureList.tsx` in
the sheet's Treasure box. The Treasure box text stays as free notes.
- **SH tables (user's photos `ref/pics/treasure.jpg`, `obejct_worth.jpg`, `magic_item_2.jpg`)**: trove types
  G1–G10, C1–C9, H1–H11, M1–M4, Object Worth, Type of Magic Item (Lesser d10 / Greater d20), transcribed into the
  private `ref/sh/treasure.json` (gitignored). Public builds use **our original placeholder**
  (`src/data/treasure/treasure_placeholder.json`, same format; README there). Coins in the book are gp → cp.
- **Valuables** (gems, jewelry, clothing, furniture, "art" objects of a set value) are **inventory items** with
  a value (SH Object Worth table) and a weight; **sold at any shop for 25–60 % of their worth, by Charisma**
  (user). Claude: linear on the score, CHA 3 → 25 %, 18 → 60 % (`valuableSaleRate`). **Flavor names are our own
  tables** (user: `treasure/flavor/`), not the book's.
- **Magic items: SH table picks the category, BFRPG gives the item** (user): Lesser → potion / scroll / Greater;
  Greater → weapon / armor / wand / ring / misc. Potions → the BFRPG potion table (the app's potions); scrolls →
  the BFRPG scroll table: **a Magic-User scroll of N spells becomes N app scrolls** (levels from the BFRPG table),
  Cleric scrolls, protection and cursed scrolls and maps become magic items; weapon / armor → BFRPG magic weapon /
  armor tables, applied for real (tray row `magic` {atk, dmg}: attack and damage; armor bonus in its AC);
  wand → BFRPG wands, staves and rods (2d10 / 3d10 charges, a Use button); other magic items keep their BFRPG text
  (`items/magic/`, generated by `scripts/convert_bfrpg_magic_items.py`) and **their effects are applied by the
  player**.
- **Endless treasure (supreme monsters) = infinite wealth** (user): `character.endlessWealth`; the purse shows ∞,
  every cost is waived (`spendMoney`), the shop shows everything affordable. Coins still count and weigh.
- **Claude's choices (approved by the user, 2026-11-16: "everything seems fine"):**
  - A **share of a trove** ("C4 ×1/10"): the trove is rolled whole; coins are scaled, every count is scaled with
    random rounding.
  - "Gems **or** jewelry" lines: one of the two, picked once for the line.
  - SH **"Miscellaneous"**: d% 01–70 a BFRPG miscellaneous item (a form other than a ring: rings are their own
    Greater result), 71–00 a BFRPG rare item. SH **"Ring"**: a BFRPG miscellaneous effect in ring form (effects
    that can't be rings are rerolled).
  - BFRPG **ammunition rows** of the magic weapon table (arrows, quarrels, sling bullets) are rerolled (no
    ammunition in the app). Weapon names map to the app's weapons (longsword → sword, two-handed sword → greatsword).
  - **Curses are shown openly** (name and a warning), not hidden until discovered. A cursed weapon's penalty is to
    attack only (BFRPG); cursed AC 11 armor gives AC 11 whatever its type.
  - Weights (lb): gem 0, jewelry 0.1, clothing 2, furniture 20, art object 5 (heavy 50); wand 1, staff 4, rod 2,
    scroll 0.1, ring 0, misc by form (boots 2, cloak 2, crystal ball 5…), rare 2 (flying carpet 20, mirror of
    imprisonment 50).
  - **Magic items other than weapons, armor and potions can't be sold** (BFRPG gives them no cost); a magic weapon
    or armor sells at its base item's cost (towns only). Losing a random item never takes magic weapons or armor;
    it can take a valuable.
  - Found magic armor is carried, not worn; a magic weapon takes the first empty tray row. The class's weapon
    and armor limits still apply when wearing.
- **Urban-fight foes carry no treasure** (user, 2026-11-16): the reward is the adventure's G treasure.
- **Magic item effects** (Protection +N, Gauntlets of Ogre Power…) **will be tied to spell effects**, when the
  user develops them (user, 2026-11-16). Not done either: identifying items.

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
