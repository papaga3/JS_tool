"""
Converts the BFRPG magic item tables and descriptions (docs/reference/bfrpg/07_PART_7_TREASURE.md,
CC BY-SA 4.0) into items/magic/bfrpg_magic_items.json (format: items/magic/README.md).

Run from the repo root:  python scripts/convert_bfrpg_magic_items.py

Covered: wands, staves and rods; miscellaneous item effects (both subtables, with their Form column); rare
items; devices of summoning elementals; the scroll rows that are not spell scrolls (cursed, protection,
maps). Weapons, armor, potions and spell scrolls are rolled in code (src/rules/magicItems.ts) because they
become the app's existing weapons, armor, potions and scrolls.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'docs' / 'reference' / 'bfrpg' / '07_PART_7_TREASURE.md'
OUT = ROOT / 'items' / 'magic' / 'bfrpg_magic_items.json'

CURSED = {'Delusion', 'Weakness', 'Bag of Devouring', 'Cursed Scroll'}
# Charges a found item has (BFRPG: a wand 2d10, a staff 3d10; the snake staff has none).
CHARGES = {'wand': '2d10', 'staff': '3d10'}
# Scroll rows described by a paragraph that doesn't start "Name:".
SCROLL_TEXT = {
    'Cursed Scroll': 'A Cursed Scroll',
    'Protection from Elementals': 'Protection Scrolls',
    'Protection from Lycanthropes': 'Protection Scrolls',
    'Protection from Undead': 'Protection Scrolls',
    'Protection from Magic': 'Protection from Magic scrolls',
    'Map to Treasure Type A': 'Treasure Maps',
    'Map to Treasure Type E': 'Treasure Maps',
    'Map to Treasure Type G': 'Treasure Maps',
    'Map to 1d4 Magic Items': 'Treasure Maps',
}


def key_of(name: str) -> str:
    return re.sub(r'[^a-z0-9]+', '_', name.lower()).strip('_')


def roll_range(text: str, die: int) -> list[int]:
    """'01-08' -> [1, 8]; '00' -> [100, 100] on a d%; '35' -> [35, 35]."""
    parts = [int(p) for p in text.strip().split('-')]
    parts = [die if (p == 0 and die == 100) else p for p in parts]
    return [parts[0], parts[-1]]


def section(lines: list[str], heading: str, start: int = 0) -> list[str]:
    """The lines after `heading` up to the next heading or table caption."""
    i = next(n for n in range(start, len(lines)) if lines[n].strip() == heading)
    out = []
    for line in lines[i + 1:]:
        if line.startswith('#'):
            break
        out.append(line)
    return out


def table_rows(block: list[str]) -> list[list[str]]:
    rows = []
    for line in block:
        if not line.startswith('|') or set(line.replace('|', '').strip()) <= {'-', ' '}:
            continue
        rows.append([c.strip() for c in line.strip().strip('|').split('|')])
    return rows[1:]  # drop the header


def caption_table(lines: list[str], caption: str) -> list[list[str]]:
    """A table introduced by a plain caption line such as 'Effect Subtable 1'."""
    i = next(n for n, l in enumerate(lines) if l.strip() == caption)
    block = []
    for line in lines[i + 1:]:
        if line.strip() == '' and block:
            break
        if line.startswith('|'):
            block.append(line)
    return table_rows(block)


def descriptions(lines: list[str]) -> dict[str, str]:
    """'Name:  text' paragraphs of the explanation part; continuation paragraphs join the previous one."""
    start = next(n for n, l in enumerate(lines) if l.strip() == '## Explanation of Magic Items')
    out: dict[str, str] = {}
    current = None
    for raw in lines[start:]:
        line = re.sub(r'\[IMG:\d+\]', '', raw).rstrip()
        if line.startswith('#'):
            current = None
            continue
        if not line.strip():
            continue
        m = re.match(r'^([A-Z][A-Za-z ,\'+-]{2,60}?):\s+(.*)$', line)
        if m and not line.startswith('|'):
            current = m.group(1).strip()
            out[current] = m.group(2).strip()
        elif current:
            out[current] += '\n' + line.strip()
        # Paragraph-style descriptions (scrolls) are looked up by their opening words.
        for name, opening in SCROLL_TEXT.items():
            if line.startswith(opening) and name not in out:
                out.setdefault(f'@{opening}', line.strip())
    return out


def main() -> int:
    lines = SRC.read_text(encoding='utf-8').splitlines()
    text = descriptions(lines)
    entries = []
    problems = []

    def describe(name: str, lookup: str | None = None) -> str:
        found = text.get(lookup or name)
        if found is None:
            problems.append(f'no description for "{name}"')
            return ''
        return found

    def add(name: str, table: str, roll: list[int], **extra):
        e = {'key': key_of(f'{table}_{name}'), 'name': name, 'table': table, 'roll': roll}
        if name in CURSED:
            e['cursed'] = True
        e.update(extra)
        entries.append(e)

    # Wands, staves and rods (d%).
    for rng, name in table_rows(section(lines, '### Wands, Staves and Rods')):
        kind = 'staff' if 'Staff' in name else 'rod' if name.startswith('Rod') else 'wand'
        extra = {'kind': kind, 'description': describe(name)}
        if kind in CHARGES and name != 'Snake Staff':
            extra['charges'] = CHARGES[kind]
        add(name, 'wand', roll_range(rng, 100), **extra)

    # Miscellaneous item effects: two d% subtables with a Form column.
    for caption, table in (('Effect Subtable 1', 'misc1'), ('Effect Subtable 2', 'misc2')):
        for rng, effect, form in caption_table(lines, caption):
            base = re.sub(r' \+\d$', '', effect)
            add(effect, table, roll_range(rng, 100), kind='misc', form=form, description=describe(effect, base))

    # Rare items (d%); the elemental device rolls on its own d8 table.
    for rng, name in table_rows(section(lines, '### Rare Items')):
        if name.startswith('Device of Summoning Elementals'):
            add('Device of Summoning Elementals', 'rare', roll_range(rng, 100), kind='rare', subtable='elemental',
                description='Roll on the devices of summoning elementals table.')
            continue
        add(name, 'rare', roll_range(rng, 100), kind='rare', description=describe(name))
    for rng, name in table_rows(section(lines, '### Devices of Summoning Elementals')):
        add(name, 'elemental', roll_range(rng, 8), kind='rare', description=describe(name))

    # Scroll rows that are not spell scrolls (d%).
    for rng, name in table_rows(section(lines, '### Scrolls')):
        if 'Spell Scroll' in name:
            continue
        add(name, 'scroll', roll_range(rng, 100), kind='scroll', description=describe(name, f'@{SCROLL_TEXT[name]}'))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(entries, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'{len(entries)} magic items -> {OUT.relative_to(ROOT)}')
    for p in problems:
        print('  !', p)
    return 1 if problems else 0


if __name__ == '__main__':
    sys.exit(main())
