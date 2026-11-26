# CLAUDE.md

Short summary for agents. **Full details and every past user decision: [docs/DESIGN_NOTES.md](docs/DESIGN_NOTES.md)**
(grep it by feature name before changing a feature). Record new user decisions there; add a line here only if
every task needs it.

## Project

A web app for playing **Basic Fantasy RPG (BFRPG) solo** with the **Scarlet Heroes (SH)** solo rules. The app is
the GM: it rolls dice, applies rules, runs generators and keeps state; the player chooses and interprets.

Stack: Vite 8, React 19, TypeScript ~6 (strict; `import type`; **no `enum`s, parameter properties or
namespaces**: use unions / `as const`), ESLint, **yarn** (`yarn dev | build | lint | test`), Vitest.

## TODO (user's order)

0. **Combat**: first version and battle map built (DESIGN_NOTES "Battle map"). Open: spells in combat,
   special skills, retainers/allies.
   **Dungeons**: built (DESIGN_NOTES "Dungeon adventures"). Open: quest goals (hook only), special abilities in
   combat, the disease status and death scene.
   **Treasure**: built (DESIGN_NOTES "Treasure"). Magic item effects come later with spell effects
   (user).
1. Shop: done. Pending: retainer generator (`generateRetainers()` is a stub; the user will supply the algorithm).
2. Icons: done.
3. Spells: open: learning from other spellcasters (designed as the settlement "spell master", DESIGN_NOTES
   "Wilderness adventures"; not built).
4. Character creation: races, starting gear not done.

## Hard rules (always apply)

- **Routine test runs go to a cheaper agent** (user, 2026-11-16): delegate `yarn test` / `yarn lint` /
  `tsc -b` checks to a subagent on `haiku` or `sonnet` (Agent tool, `model` override) that reports pass/fail
  and the failing output only. Debugging a failure, or writing tests, stays with the main agent.
- **Licensing.** SH, Mythic, UNE and VtM are copyrighted: implement mechanics only, **never paste their tables,
  wording or prose**. VtM work follows the **World of Darkness Unbound** licence (itch.io only). **VtM has its own
  design file: [docs/VTM_DESIGN_NOTES.md](docs/VTM_DESIGN_NOTES.md)** (goal, licence rules, every VtM decision). Write original entries or let the user enter them. BFRPG is CC BY-SA 4.0 (attribute,
  share-alike derived data). **Wizardawn spawn data / terrain codes are OGL 1.0a**: kept in their own files
  (`monsters/spawn/`, `terrain/` codes); any new Open Game Content must be added to `public/licenses/OGL-1.0a.txt`. `game asset/` is copyrighted: never commit, copy to `public/`, or import.
  `public/assets/` packs: all 5 current ones are `approved` (user, 2026-11-16); a new pack starts `temp` until the user approves it (`public/assets/packs.json`,
  `yarn check-assets`). UNE private tables in `ref/une/` and the SH tables in `ref/sh/` (`wilderness_events.json`, `dungeon_denizens.json`, `treasure.json`) get bundled by local builds: a public
  build must exclude them.
- **Don't invent book numbers.** Anything marked **[ASK USER]** (oracle, wilderness/dungeon tables, treasure
  tables G/C/H/M, multiclass Fray Die): ask the user (they own SH, Mythic, UNE, VtM V5) and record the answer.
- **Read `docs/reference/bfrpg/` before implementing any BFRPG rule** (don't rely on memory).
- Naming: always **"cost"**, never "price". **All costs/wages in data are cp.** Money is stored as `moneyCp`;
  never show pp.
- **No ammunition** items or counts.
- **Difficulty scale** (use names, not numbers): Simple 9, Average 11, Hard 13, Extreme 15, Heroic 17
  (`DIFFICULTIES`, `difficultyName` in `src/rules/rolls.ts`).
- **SH stats use descending AC: our AC = 20 − SH AC** (SH AC 5 → 15).
- **Checks and saves roll 2d8**; attacks roll 1d20. Ability mods for rolls always use the SH table.
- **SH damage table** for all damage and healing (hero, monsters, potions), applied to the roll's **total**:
  1 → 0, 2–5 → 1, 6–9 → 2, 10+ → 4 (`shDamagePoints`). Monster HP = hit dice (+mod, min 1).
- Rules logic is **pure** in `src/rules/` with tests beside it (`*.test.ts`); dice use an injectable RNG
  (`dice.ts`) and every roll produces an audit log line.
- **Roll dice in event handlers, never inside React state updaters** (StrictMode re-runs them).
- **Saves go only through `SaveStore`** (`src/storage/store.ts`); never touch `localStorage` directly. Version
  saves; bump the version and convert in the reader when a field is renamed or changes meaning.
- **Game data goes through `ItemSource`** (`src/data/itemSource.ts`); access via accessors (`allWeapons()`,
  `findSpell()`, `allMonsters()`…), Map lookups, **never at module top level** (catalog loads at startup).
- Every data folder (`items/*`, `traits/`, `spells/`, `monsters/`, `monsters/spawn/`, `terrain/`, `treasure/flavor/`, `items/magic/`, `urban/*`, `npc/*`, `wilderness/*`, `dungeon/*`, `Effect/`) loads **every
  `*.json`** in it, needs a `key` per entry (duplicates throw), and has a **README documenting fields: update it**.
- **Any new saved game state must be reset in `newGame()`** (`src/game/GameSessionProvider.tsx`).
- Icons are optional; if you add one, add its row to that folder's `CREDITS.md` (a test checks).
- Keep "virtual GM" parts (oracle, events, generators) swappable behind small interfaces (Mythic may come later).
  Keep BFRPG assumptions out of storage, data loading and the UI shell (other systems may come later).
- `monsters/bfrpg_monsters.json` is generated by `scripts/convert_bfrpg_monsters.py` and
  `items/magic/bfrpg_magic_items.json` by `scripts/convert_bfrpg_magic_items.py`: rerun, don't hand-edit.
- Known glitch: in `docs/reference/bfrpg/05_…`, the Clerics vs. Undead "Hit Dice" row is shifted one column left.

## Where things are

| Area | Rules (`src/rules/`) | UI / state |
|---|---|---|
| App shell, map tabs, floating windows | `location.ts`, `windowRect.ts` | `AppShell.tsx`, `FloatingWindow.tsx`, `layoutSave.ts` |
| Character sheet, classes, XP, stat points | `classes.ts`, `experience.ts`, `abilityModifiers.ts`, `statPoints.ts` | `CharacterSheet.tsx`, `sheetSave.ts` |
| Character creation (4d6 drop lowest, ≥ one 16) | `characterCreation.ts` | `CharacterCreator.tsx` |
| Status effects (stack; array of instances) | `effects.ts`, `applyEffects.ts` | `src/game/player.ts`, `PlayerProvider`, `Effect/effect.json` |
| Shop, items, encumbrance, money | `weapons.ts`, `armor.ts`, `gear.ts`, `potions.ts`, `services.ts`, `specialists.ts`, `shopQuery.ts`, `encumbrance.ts`, `money.ts`, `damage.ts` | `ShopMenu.tsx`, `itemInfo/` |
| Traits | `traits.ts` | `TraitList.tsx` |
| Spells, scrolls | `spells.ts`, `spellPrep.ts`, `scrolls.ts` | `SpellPanel.tsx`, `ScrollList.tsx` |
| Rolls, dice roller | `rolls.ts`, `rolls.json`, `attack.ts`, `diceRoller.ts` | `DiceRoller.tsx` |
| NPCs (UNE), jobs | `une.ts`, `npc.ts`, `jobs.ts` | `NpcList.tsx`, `NpcDetail`, `useNpcs()` |
| Adventures, threat T, cities/heat | `adventure.ts`, `threat.ts`, `city.ts` | `AdventureBar.tsx`, `NewAdventureMenu.tsx`, `useAdventure()` |
| Urban plots (8), scenes, challenges | `plots.ts`, `scenes.ts`, `challenges.ts`, `urbanFight.ts` | `PlotPanel`, `ScenePanel.tsx`, `ChallengeBox.tsx`, `ActorDrawMenu.tsx` |
| Monsters, treasure, combat | `monsters.ts`, `combat.ts` | `CombatWindow.tsx`, `MonsterToken` |
| Battle map (5' squares, terrain, AI moves) | `battleMap.ts`, `battleMapGen.ts` | `BattleMapView.tsx`, `fightSave.ts` |
| Terrain types (battle map, world map, later dungeon), where monsters live | `terrains.ts` | `terrain/terrains.json`, `scripts/wizardawn_terrains.py` |
| World map, climate, terrain generation | `hex.ts`, `climate.ts`, `world.ts` | `WorldMapView.tsx`, `WorldProvider`, `worldSave.ts` |
| Dungeons: creation, rooms on a slot grid, contents, encounters, turns, XP | `dungeon.ts`, `dungeonData.ts`, `dungeonContents.ts`, `dungeonTurns.ts`, `dungeonBattleMap.ts` | `DungeonView.tsx`, `DungeonProvider` / `useDungeons()`, `dungeonSave.ts`, `dungeon/`, `src/data/dungeonData.ts` |
| Wilderness travel, food, hex checks, events, encounters, features, ships | `travel.ts`, `food.ts`, `livingOffLand.ts`, `hexChecks.ts`, `events.ts`, `wildEncounter.ts`, `features.ts`, `featureActions.ts`, `shopStock.ts`, `ships.ts`, `shipState.ts` | `JourneyPanel.tsx`, `WildEvent.tsx`, `WildEncounter.tsx`, `FeatureHere.tsx`, `ShipPanel.tsx`, `wilderness/`, `items/food/` |
| Treasure: troves, valuables, magic items (SH tables + BFRPG items), Endless | `treasure.ts`, `valuables.ts`, `magicItems.ts`, `loot.ts` | `TreasureList.tsx`, `gainTreasure` (HeroActions), `src/data/treasureData.ts`, `treasure/`, `items/magic/` |
| Defy Death | `defyDeath.ts` | `DefyDeathButton.tsx` |
| Icons, credits | `icons.ts`, `credits.ts` | `ItemIcon.tsx`, `CreditsWindow.tsx` |

Cross-cutting: shared state uses React context providers in `src/game/` (Player, Adventure, Npc, GameSession,
HeroActions: the sheet registers `rest`, `rollModifiers`, `applyFightLoss`, `pay`, `combatProfile`… for
scenes and combat). User-authored config at the repo root: `classes/classes.json`,
`experience_curve.json`, `flags.json` (`max_level`, `learn_spell_cost`).

## Key formulas (details in DESIGN_NOTES)

- Max HP = initial_HP + HP_gain × (level − 1) + CON mod; AB = floor(attack_bonus + gain × (level − 1)).
- Level derives from stored `xp` via `experience_curve.json` (+11 XP per level past the curve). **+1 XP per
  completed adventure.**
- AC = (body armor AC or 11) + bonus AC + DEX mod (if unarmored or armor allows DEX).
- Capacity = 60 + 20 × STR mod + traits + porters + containers (lb); 50 coins = 1 lb, rounded down.
- Threat T: player picks hero level or level + (1d4 − 1d4), min 1. Urban challenge DC = 9 + ⌊T/2⌋; urban fight
  difficulty = 1d8 + ⌊T/2⌋ (capped 11) → foe table.
- Fray Die: Fighter d8, Cleric/Thief d6, MU d4 (MU hits any HD; others only HD ≤ hero level). Hero always acts
  first; others 1d8 + DEX mod.
- Defy Death: level × d4 through the damage table, die grows d4 → d12 per use in an adventure.
- Urban scenes: VP race to 10 (Investigation → Clue, Conflict → opponent −1, Action costs a Clue → +2).
