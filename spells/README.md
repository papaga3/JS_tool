# Spells: `spells/*.json`

Every Basic Fantasy spell (105: 48 on the Cleric list, 69 on the Magic-User list; 12 are on both) in
`spells.json`, plus our own additions in `extra_spells.json` (Misty Step, Magic-User 2, for dungeon movement).
Same loading rules as `items/` (every `.json` file here is loaded; keys must be unique).

A spell has no mechanics of its own: like a potion, it lists **effect keys** from `Effect/effect.json`.
**A spell and a potion that do the same thing share the effect**, e.g. the clairvoyance spell and the potion
of clairvoyance both apply `clairvoyance`; fly and the potion of flying both apply `flying`. Spells whose
result isn't a state (fireball, teleport, create water…) list no effects; their description is shown instead.

| Field | Required | Meaning |
|---|---|---|
| `key`, `name` | yes | Id and display name. |
| `levels` | yes | Spell list → spell level, e.g. `{"cleric_spell_list": 4, "magic_user_spell_list": 5}`. List keys are the `spell_list` values in `classes/classes.json`; an unknown one stops the app with an error. |
| `range` | yes | Text, as in the book (`"touch"`, `"60'"`, `"100'+10'/level"`). |
| `target` | yes | `"self"`: always the caster (or the caster among allies, like bless). `"any"`: the caster or another creature; the player chooses when casting. `"others"`: other creatures, objects or an area. |
| `duration` | yes | See below. |
| `effects` | no | Effect keys from `Effect/effect.json`. Default none. |
| `save` | no | The targets' save (the DM rolls it): `{"against", "result", "note"?}`. `against`: `death_ray`, `wands`, `paralysis`, `dragon_breath` or `spells` (BF's categories). `result`: `negates`, `half` or `partial`. |
| `description` | yes | What it does, **in our own words** (not BF's text). |
| `reverse` | no | Reversible spells (BF's asterisk): the reverse form, with `name`, `description` and optionally `effects`, `target`, `duration`, `range`, `save`. Range, target and duration are inherited when left out; effects and save aren't. |

## Duration

Either a keyword, `"instantaneous"`, `"permanent"`, `"special"` or `"concentration"` (no set end), or
`{"unit", "base"?, "per_level"?, "every_levels"?}`:

- `unit`: `round` (10 seconds), `minute`, `turn` (10 minutes), `hour`, `day` or `year`.
- amount = `base` (a number or dice) + `per_level` × floor(caster level ÷ `every_levels`, default 1), **at least 1**.

| Book | JSON |
|---|---|
| 1 round/level | `{"unit": "round", "per_level": 1}` |
| 6 turns + 1/level | `{"unit": "turn", "base": 6, "per_level": 1}` |
| 2d8 turns | `{"unit": "turn", "base": "2d8"}` |
| level + 1d4 rounds | `{"unit": "round", "base": "1d4", "per_level": 1}` |
| 1 turn/4 levels | `{"unit": "turn", "per_level": 1, "every_levels": 4}` |

## What casting does (`castSpell` in `src/rules/spells.ts`)

- **On the caster** (`self`, or `any` cast on oneself): exactly like drinking a potion. Healing changes HP
  (read through the Scarlet Heroes damage table on the total), lasting effects become status effects
  (source `spell`) with the rolled duration and the caster's level, and cures end matching statuses.
- **On others:** nothing changes on the sheet. The effects, their duration and the save are described
  for the DM (healing is still rolled).

## Scrolls and the spellbook

- **Every Magic-User spell has a scroll**, derived from this data (`src/rules/scrolls.ts`): adding a
  Magic-User spell here adds its scroll. Scrolls are rewards (quests, dungeons), never sold. Until the app
  hands out treasure, the sheet's Gear box has "+ Found a scroll".
- A **Magic User** (`spells_known: "spellbook"`) prepares only spells in its spellbook. Carrying a scroll, it
  can pay `learn_spell_cost` (`flags.json`, cp: 100 gp) to copy the spell in; **the scroll is destroyed**.
  Only spells of a level it can already cast (BFRPG), and not one already in the book.
- A new Magic User picks **2 + INT mod** (at least 1) different 1st-level spells for the spellbook in
  Create Character. *Read magic* is just one of the choices.
- A **Cleric** (`spells_known: "all"`) knows its whole list and needs no scrolls.

## Icons

A spell's icon is `public/icons/spells/<spell key>.svg` (game-icons.net, CC BY 3.0), with a row in that folder's
`CREDITS.md` (shown in the app's Credits window). **Icons are optional**: a spell without one simply shows none. If you
add an icon, add its CREDITS row too (a test checks the CREDITS file matches the folder). Scrolls all use one icon (`public/icons/scrolls/scroll.svg`).

## Judgment calls (confirm or change)

- Scroll weight 0.1 lb (as a potion; BF gives none).

- The book doesn't name the reverse of **quest** and **geas**; they are called "Remove Quest" and "Remove Geas" here.
- Charm person, charm monster and charm animal apply `charmed` to the target. The potions of animal/human
  control are **not** merged with them: those give the drinker a charming gaze for a while (the drinker's
  status), while the spells charm the target outright.
- Growth of animals uses its own `enlarged_animal` (double damage, +2 AC), not the potion's `growth` (+5/+5).
