# Treasure tables

The tables that turn a treasure code into loot (`src/rules/treasure.ts`, DESIGN_NOTES "Treasure"):

- **The user's Scarlet Heroes tables**: `ref/sh/treasure.json`, a private transcription of the book (copyrighted:
  gitignored, never committed or published). Used when present.
- **`treasure_placeholder.json`**: our **original** placeholder with the same shape (made-up numbers, not the
  book's), used when the private file is absent (a public build). A public release must be built **without
  `ref/`**, or it bundles the private tables.

Both files have the same format. Coins and values are in **gp** in these files; the app turns them into cp.

```json
{
  "troves": [
    { "key": "H2", "name": "…", "contents": [
      { "gp": "1d6x10" },
      { "chance": 25, "n": "1", "grade": "cheap", "type": "jewelry" },
      { "n": "1d3", "magic": "lesser" }
    ] }
  ],
  "objectWorth": { "cheap": { "furniture": "1d6x10", "clothing": "2d6", "jewelry": "…", "gem": "…" }, "costly": {…}, "precious": {…}, "priceless": {…} },
  "magicTypes": {
    "lesser": { "die": 10, "rows": [{ "max": 7, "result": "potion" }, …] },
    "greater": { "die": 20, "rows": [{ "max": 7, "result": "weapon" }, …] }
  }
}
```

- **`troves`**: every code **G1–G10, C1–C9, H1–H11, M1–M4** must be there (the app checks at load). Each
  `contents` line is one of:
  - **coins**: `gp`: `"<dice> x <number>"` gp (`"1d6+4x100"`, `"2d4x10000"`, or just `"1d6"`);
  - **valuables**: `n` (dice or a number, default 1), `grade` (`cheap`, `costly`, `precious`, `priceless`) and
    `type` (`furniture`, `clothing`, `jewelry`, `gem`; two joined by `|` = one of them, picked for the line);
  - **magic items**: `n` and `magic`: `lesser`, `greater` or `wand`.
  - Any line may have `chance`: the % chance it is there at all.
- **`objectWorth`**: what one valuable of each grade and type is worth (`"<dice> x <number>"` gp).
- **`magicTypes`**: the Lesser and Greater magic item type tables: a die and rows up to `max`. Results:
  `potion`, `scroll`, `greater` (Lesser only: roll on the Greater table), `weapon`, `armor`, `wand`, `ring`,
  `misc`. The item itself is then rolled on the BFRPG tables (`src/rules/magicItems.ts`, `items/magic/`).
- `_source` (optional) says where the file comes from.
