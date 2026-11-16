# Treasure flavor: `flavor/*.json`

Names for the **valuables** found as treasure (gems, jewelry, clothing, furniture). **Our own tables** (user,
2026-11-16): not the Scarlet Heroes book's. Every `.json` file in `flavor/` is loaded; each entry needs a unique
`key`. Add entries freely.

A valuable's name is built from these (`valuableName` in `src/rules/valuables.ts`):
- a **gem**: a gem of its grade ("Peridot");
- **jewelry, clothing, furniture**: "<material of its type and grade> <object of its type>" ("Silk gown");
  precious and priceless jewelry and furniture are often "set with" a gem of the same grade.

| Field | Required | Meaning |
|---|---|---|
| `key` | yes | Unique id. |
| `kind` | yes | `object` (a thing: "chest", "torc"), `gem` (a gem variety) or `material` ("silk", "ebony", "gold"). |
| `type` | object, material | `furniture`, `clothing` or `jewelry`: which valuables it names. |
| `grade` | gem, material | `cheap`, `costly`, `precious` or `priceless`. |
| `name` | yes | The words used, lower case (the first letter of a name is capitalised when shown). |

The tables that decide **how much** treasure there is and **what it is worth** are not here: see
`src/data/treasure/README.md`.
