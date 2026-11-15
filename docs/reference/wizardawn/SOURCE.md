# Source & License

- `data_bfrpg.txt`: Wizardawn's data file for the Basic Fantasy Role-Playing Game,
  https://greyhawk.games/wizardawn/data/data_bfrpg.txt (format: https://greyhawk.games/wizardawn/data_help.php),
  downloaded 2026-11-14. © 2006–2026 Wizardawn Entertainment; the file states it is published under the
  **Open Game License Version 1.0a** (its link, wizardawn.com/rpg/lic_ogl.html, is dead: see below).
- Used by `scripts/wizardawn_terrains.py` (run through `scripts/convert_bfrpg_monsters.py`) for where each
  monster lives: its terrain codes (→ `terrain/terrains.json` `code`), level (→ `encounter_level`) and ratio
  (→ `frequency`). Only the creature lines are read; the trap / loot sections are not used.
- Creature lines: `name TAB codes TAB level TAB ratio TAB [stats]`. Codes: DG dungeon, PF forest, PH hills,
  PM mountains, PP plains, PS swamp, PD desert, FW freshwater, SW sea, CF/CH/CM/CP snowy forest / hills /
  mountains / plains, TF/TH/TM/TS jungle forest / hills / mountains / swamp.
- **Compliance (user: "comply with the license", 2026-11-15):** `public/licenses/OGL-1.0a.txt` ships with the
  app (linked from the Credits window): the full OGL 1.0a text (from https://opengamingfoundation.org/ogl.html,
  sections numbered), the **designation of Open Game Content** (terrain names and codes in `terrain/terrains.json`;
  `monsters/spawn/bfrpg_spawn.json`), Product Identity (everything else), and the **Section 15 notices**: OGL,
  SRD, Basic Fantasy RPG, Wizardawn's data file, and our derived spawn data. The OGL data lives in its own file
  (`monsters/spawn/`), apart from the CC BY-SA bestiary. Wizardawn's own licence page
  (`wizardawn.com/rpg/lic_ogl.html`) now redirects to an unrelated domain, so their exact Section 15 text could
  not be copied; the notice uses the copyright line from their site.
