# NPC data

Same rules as `items/` (see `items/README.md`): **every `.json` file in a folder is loaded**, each file is a
JSON array, and every entry needs a unique `key` (snake_case, stored on the NPC, never shown) and a `name`
(shown). Add an entry or a new file to extend a list; no code change is needed.

| Folder | What |
|---|---|
| `job/` | Job titles. **Every NPC has one** (user, 2026-11-13): rolled at random when an NPC is generated or added, and changeable on the NPC's panel. |

Origin: clerk … diplomat are the user's list (2026-11-13). **Merchant, guard, priest, innkeeper, healer,
scholar and thief were added by Claude** (the list ended with "etc."); change them freely.

The UNE word tables are elsewhere (`ref/une/`, private; see `src/data/une/README.md`).
