# Magic items: `magic/*.json`

Magic items found as **treasure** that are not one of the app's weapons, armor, potions or Magic-User scrolls:
wands, staves and rods; miscellaneous items (rings among them); rare items; devices of summoning elementals;
and the scrolls that are not Magic-User spell scrolls (cursed, protection, treasure maps).

`bfrpg_magic_items.json` is **generated** from the Basic Fantasy RPG rules, Part 7 (Treasure)
(`docs/reference/bfrpg/07_PART_7_TREASURE.md`) by `scripts/convert_bfrpg_magic_items.py`: **rerun the script,
don't hand-edit it**. Basic Fantasy Role-Playing Game © 2006–2025 Chris Gonnerman and contributors,
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); this data (tables and descriptions, unchanged
apart from the format) is shared under the same licence. Another file in this folder can add your own items.

How treasure uses them is in `src/rules/magicItems.ts` and DESIGN_NOTES "Treasure": the Scarlet Heroes
treasure tables say how many Lesser and Greater items a trove holds and their category; the item is then rolled
on these BFRPG tables. **The app doesn't apply their effects**: the item is kept on the sheet with its text and
charges, and you (the DM) apply it.

| Field | Required | Meaning |
|---|---|---|
| `key`, `name` | yes | Id and name. A miscellaneous effect's name is the effect ("Invisibility"); the item is named "[Form] of [Effect]" when rolled. |
| `table` | yes | The roll table it is on: `wand` (wands, staves and rods, d%), `misc1` / `misc2` (miscellaneous effect subtables, d%), `rare` (d%), `elemental` (devices of summoning elementals, d8), `scroll` (d% rows 36–00; rows 01–35 are spell scrolls, rolled in code). |
| `roll` | yes | `[min, max]`: its range on the table's die. The rows of a table must not overlap or leave gaps (a test checks). |
| `kind` | yes | `wand`, `staff`, `rod`, `misc`, `rare` or `scroll` (sets its weight and label). |
| `form` | misc | The column (`A`–`H`) of the BFRPG Form of Item table the item's form is rolled on. A ring needs a column that has Ring. |
| `charges` | no | Dice: the charges a found one has (a wand 2d10, a staff 3d10). Shown with a Use button. |
| `cursed` | no | `true` for cursed items (shown as a warning). |
| `subtable` | no | Roll on another `table` instead (the rare "Device of Summoning Elementals" → `elemental`). |
| `description` | yes | The item's text (BFRPG), shown in its info window. Paragraphs are separated by `\n`. |
