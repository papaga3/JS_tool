# NPC generator word tables (UNE)

NPCs are generated with the procedures of **UNE: The Universal NPC Emulator** (revised, Conjecture Games,
© Zach Best). UNE is commercial and copyrighted: its **word tables must not be committed or shipped**.

- **`ref/une/une.json`** (gitignored; the user's private transcription from their purchased PDF in `ref/`).
  Loaded at startup if present.
- **`src/data/une/placeholder.json`** (this folder): the app's own **original, full-size** word tables (written
  2026-11-16 to replace the 20-entry placeholder: 100 modifiers, nouns, verbs and motivation nouns, 8
  demeanors × 10 words, 25 focuses; not UNE's words, only its procedures). Used when the private file is
  missing (CI, tests, a public build), so a public build is clean. The NPC list says when they are in use.
  Motivation noun columns (20 each): people, places, things, ideas, groups.

The dice ranges for power level and conversation mood are mechanics and live in code
(`src/rules/une.ts`). Only the word lists are data.

## Format (one JSON object)

| Field | Type | Rolled with |
|---|---|---|
| `source` | string | Where the words come from (shown on hover). |
| `npc_modifier` | string[] | d(length): one entry per number. UNE: 100 entries, d100. |
| `npc_noun` | string[] | d(length). |
| `motivation_verb` | string[] | d(length). |
| `motivation_noun` | string[] | d(length). **Split into 5 equal columns** (UNE: 1–20, 21–40, …): a later motivation noun from a column already used is rerolled. Length must be a multiple of 5. |
| `bearing` | `{demeanor, max, words[]}`[] | d100 picks the demeanor (the first entry whose `max` ≥ roll; the last `max` must be 100), then d(words.length) picks the word. |
| `focus` | `{max, value}`[] | d100, first entry whose `max` ≥ roll; the last `max` must be 100. |

`resolveUneTables` (`src/rules/une.ts`) checks the shape and throws on bad data (empty lists, `max`
not increasing, a motivation noun list that isn't a multiple of 5).
