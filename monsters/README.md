# Monsters (Scarlet Heroes format)

Monsters the combat system will use. Same loading rules as `items/` (see `items/README.md`): **every `.json`
file here is loaded**, each file is a JSON array, and every entry needs a unique `key`. Checked at startup by
`resolveMonster` in `src/rules/monsters.ts`; a bad entry stops the app with an error naming the monster.

Scarlet Heroes is copyrighted: enter the stats from your own copy. Don't paste the book's descriptions.

## `bfrpg_monsters.json`: the BFRPG bestiary (293 monsters)

**Generated, don't edit by hand:** `python scripts/convert_bfrpg_monsters.py` rebuilds it from
`docs/reference/bfrpg/monsterdata.json`. Put your own monsters in other files.

- **Source and licence:** *Basic Fantasy Role-Playing Game* bestiary data, © Chris Gonnerman,
  https://github.com/Solomoriah/BFRPG-Bestiary, **CC BY-SA 4.0**
  (https://creativecommons.org/licenses/by-sa/4.0/). This file is converted from it (format changed, names of
  same-named monsters given their HD) and is therefore **also CC BY-SA 4.0**. The app must credit it.
- **Icons:** set by the converter from the rules in `scripts/monster_icons.py` (regex on the key → a
  game-icons.net icon; all hydras share one, and so on). Change a rule there and rerun the converter.
- **Where they live** (`terrains`, `encounter_level`, `frequency`): **not in this file**: the converter writes
  them to `monsters/spawn/bfrpg_spawn.json` (OGL 1.0a, kept apart from this CC BY-SA file; see its README),
  from Wizardawn's BFRPG data file (`docs/reference/wizardawn/data_bfrpg.txt`), matched by name in `scripts/wizardawn_terrains.py`
  (its codes → `terrain/terrains.json` keys; Wizardawn's level → `encounter_level`, ratio → `frequency`). The
  converter prints every loose match ("Dinosaur, Triceratops" ← "Triceratops") and the monsters it found no entry
  for (58: e.g. trollkin, the cold / lightning / metal / wood elementals, normal owls and eagles); those get no
  spawn data rather than a guess.
- **Tokens:** likewise from `scripts/monster_tokens.py` (regex on the key → a Dungeon Crawl Stone Soup tile in
  `public/assets/dcss_tiles/monster/`, CC0; every converted monster has one). Change a rule and rerun the converter.
- **How it was converted:** AC = the first number (the unarmored value in brackets is dropped); hit dice
  without asterisks or the attack bonus in brackets ("12* (+10)" → `"12"`); number appearing = the first roll
  (dungeon, or wild if none); morale = the first number ("N/A" → 12); BF treasure `None` → `null`, any other
  letter → rolled from HD (BF treasure letters have no SH equivalent); **skill bonus 0** (BF has none);
  descriptions are BF's text.
- **Attacks** are converted where the text allows ("2 claws, 1 bite" + "1d4 claw, 1d6 bite" → `"2 claws 1 bite
  +4 1d4/1d4/1d6"`; "or" → separate options; "by weapon" → `"weapon +x"`). When something can't be an attack
  line (gaze, breath, poison, paralysis, "see below"…), the original BF text is kept in `special` as
  `Attacks (BF): …`. A few monsters whose BF attack has no damage dice (energy drain, rust, paralysis…) get a
  **placeholder 1d4**, marked in `special`.
- `(m)` / `(s)` armor classes become `special`: "Only hit by magic weapons." / "…silver or magic weapons."

## Searching

`queryMonsters({ text, minHd, maxHd, limit })` in `src/rules/monsters.ts`: every word must **start** a word of
the name, in any order ("giant ant" → "Ant, Giant"; "ant" doesn't match "Elephant"); HD is the hit dice count.
Results are sorted by HD, then name. The index (`monsterIndex()`, HD buckets + name words) is built once.

## Fields

| Field | Required | What |
|---|---|---|
| `key` | yes | Unique id (snake_case). |
| `name` | yes | Shown to the player. |
| `armor_class` | yes | Whole number (ascending AC, like the hero's). |
| `hit_dice` | yes | **Also its HP.** A number (`4`) or text: `"3+2"` = 5 HP, `"1-1"` = 1 HP (**minimum 1**), `"½"` = 1. Asterisks (`"2**"`) are allowed and ignored. |
| `movement` | yes | Text, e.g. `"40'"` or `"30' fly 60'"`. On the battle map: the first speed is its walking speed; turning distances in brackets (`"(10')"`) and other words (`Unarmored`, `Human Form`, `Web`) are ignored. **`Fly` / `Burrow`:** moves at its fastest speed and ignores terrain (passes through walls but can't stop in one). **`Swim`:** crosses water at normal cost; **only a swim speed** (`"Swim 30'"`) → it moves only in water, and its fights get a map more than 70% water. Unreadable text → a 30' walker. |
| `skill_bonus` | no | Whole number added to the monster's checks and saves (default 0). |
| `number_appearing` | yes | How many appear: a number (`1`) or dice (`"1d4"`). |
| `treasure` | no | **Leave it out (or `"auto"`)** and the treasure is rolled when the monster is created, from its hit dice (below). `null` or `"none"`: never any. A code: always that treasure (**G1–G10** NPC treasure, **C1–C9** ruin treasure, **H1–H11** monster hoard, **M1–M4** money). |
| `morale` | yes | 2–13. A morale check is 2d6: **higher than the morale → it flees**. 13 never flees. |
| `attacks` | yes | List of attack options (below). |
| `attack_mode` | no | `"choose"` (default): **the monster uses one option per action**. `"all"`: it uses every option each action (only when the book says so). |
| `special` | no | **Special skills**, a list of names, e.g. `["poison", "regenerates"]`. Kept as text for now: their rules come later. |
| `description` | yes | What the monster is, **in your own words** (shown to the player; don't copy the book's text). |
| `icon` | no | Its icon: a file name, without `.svg`, in `public/icons/monsters/` (e.g. `"wolf-head"`; lowercase, digits, `-`). Files are named after the game-icons.net icon and **shared** between monsters. Optional: without one the monster shows no icon. A name given here must exist; a new icon needs its SVG there **and a row in that folder's `CREDITS.md`** (shown in the app's Credits window). |
| `size` | no | Battle map size: `"large"` takes **2×2 squares**, `"small"` one square. Optional: **more than 16 HD → large**, otherwise one square. The DM can change it during a fight. |
| `terrains` | no | Where it lives: a list of terrain keys from `terrain/*.json` (e.g. `["forest", "hills"]`; a test checks they exist). The combat setup can filter the monster list by terrain. These three fields can also come from `monsters/spawn/*.json` (the entry's own values win). |
| `encounter_level` | no | The level it is met at (whole number ≥ 0). |
| `frequency` | no | How often it turns up among monsters of its level: higher = more often (whole number ≥ 1). |
| `token` | no | Its token (a portrait, like a mini): a PNG path under `public/assets/` (e.g. `"dcss_tiles/monster/animals/wolf.png"`). Shown in the combat window and on the monster's info window. Optional: without one the **default token** (`dcss_tiles/misc/unseen_monster.png`, a plain silhouette) is shown. A path given here must exist (a test checks). The art comes from packs listed in `public/assets/packs.json`; a pack marked `temp` can't ship yet. |

### Attacks

Each line is one option, like a skill: `<count> <name> <±bonus> <damage>`.

- `"2 claws +4 1d3/1d3"`: two claw attacks, each at +4, each dealing 1d3. Give **one damage roll per attack**
  (separated by `/`), or a single one that applies to all of them (`"2 claws +4 1d3"`).
- `"1 bite +4 1d6"`: one bite at +4 for 1d6.
- **Several strikes in one option:** `"2 kicks 2 claws +10 1d6/1d6/1d6/1d6"` = four attacks (2 kicks, then
  2 claws), each at +10 for 1d6. The damage rolls follow the strikes in order (kick, kick, claw, claw), or give
  one roll for all of them (`"2 kicks 2 claws +10 1d6"`). A space after the sign is fine (`"+ 10"`).
- Names can't contain digits (a digit starts the next strike group).
- **Weapon users** (human-like monsters): `"weapon +2"` (or `"2 weapons +2"`). When the monster is spawned it
  gets a **random weapon from the weapon list** (`items/weapon/`), and each attack uses that weapon's damage,
  with its atk and enchantment added to the +2. Each spawned monster gets its own weapon.
- **Every attack has its own attack roll and its own damage roll** (d20 + bonus vs AC; natural 20 always hits,
  natural 1 always misses; damage is rolled normally against the hero).

### Treasure (rolled when the monster is created)

HD = the number of hit dice (3 for `"3+2"`).

1. **Chance it carries treasure:** 20% for HD 1–5, then rising to 100% at HD 11: HD 6 33%, 7 47%, 8 60%,
   9 73%, 10 87%, 11+ 100%.
2. **Which hoard:** a random one from **H(HD − 3) to H(HD)**, kept within H1–H11; **HD 1–5 at most H3**.
   E.g. HD 2 → H1–H2, HD 5 → H2–H3, HD 6 → H3–H6, HD 8 → H5–H8, HD 14 → H11.
3. **Supreme monsters (HD 25+)** are final bosses: they always carry the **Endless** treasure (defeating one
   gives the hero infinite wealth). `"treasure": "endless"` sets it by hand.

## Example

The attacks are the bear from the rules discussion; **the other numbers are made up for the example.**

```json
[
  {
    "key": "example_bear",
    "name": "Bear (example)",
    "armor_class": 13,
    "hit_dice": "4+1",
    "movement": "40'",
    "skill_bonus": 1,
    "number_appearing": "1d4",
    "morale": 8,
    "attacks": ["2 claws +4 1d3/1d3", "1 bite +4 1d6"],
    "special": [],
    "description": "A big brown bear, short-tempered when hungry."
  }
]
```
