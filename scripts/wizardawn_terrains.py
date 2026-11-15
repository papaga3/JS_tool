"""
Where BFRPG monsters live: reads Wizardawn's BFRPG data file (docs/reference/wizardawn/data_bfrpg.txt,
Open Game License 1.0a; https://greyhawk.games/wizardawn/data/data_bfrpg.txt) and matches its creatures to the
converted bestiary by name. Used by convert_bfrpg_monsters.py; run that script, not this one.

The file's creature lines are: name TAB terrain codes (space-separated) TAB level TAB ratio TAB stats.
Codes map to terrain keys through terrain/terrains.json (each terrain's `code`).
Names differ between the two sources ("Giant Bat" / "Bat, Giant", "Blood Rose (HD 2)" / "Blood Rose",
"Dragon, Swamp (Black Dragon)" / "Dragon, Black"), so names are compared as sets of words after dropping
asterisks, hit-dice tags and head counts; then by the bracketed alias; then without a leading category
("Dinosaur, Triceratops"); then without trailing ", part"s. Unmatched monsters get no spawn data (not guessed).
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'docs' / 'reference' / 'wizardawn' / 'data_bfrpg.txt'
TERRAINS = ROOT / 'terrain' / 'terrains.json'

# Words that don't tell monsters apart ("Hydra, 5 Heads", "Hellhound, 3 HD", "Frog, Giant (and Toad, Giant)").
NOISE = {'hd', 'heads', 'head', 'and', 'or', 'the', 'of', 'a'}


def words(text):
    return frozenset(w for w in re.findall(r'[a-z]+', text.lower()) if w not in NOISE)


def candidates(name):
    """Word sets to try for one of our names, best first."""
    plain = name.replace('*', '')
    out = [words(plain)]
    no_paren = re.sub(r'\(.*?\)', ' ', plain)
    out.append(words(no_paren))
    for alias in re.findall(r'\((.*?)\)', plain):
        out.append(words(alias))
    parts = [p for p in no_paren.split(',') if p.strip()]
    # "Dinosaur, Triceratops" is plain "Triceratops" there.
    if len(parts) == 2:
        out.append(words(parts[1]))
    while len(parts) > 1:
        parts = parts[:-1]
        out.append(words(','.join(parts)))
    return [c for c in out if c]


def load_wizardawn():
    """Word set → {name, codes, level, ratio} (same name twice: codes merged)."""
    text = SRC.read_text(encoding='utf-8', errors='replace')
    body = text.split('--BEGIN--', 1)[1].split('--END--', 1)[0]
    table = {}
    for line in body.strip('\n').split('\n'):
        cols = line.split('\t')
        if len(cols) < 4 or not cols[0].strip():
            continue
        name, codes, level, ratio = cols[0].strip(), cols[1].split(), cols[2].strip(), cols[3].strip()
        key = words(name.replace('*', ''))
        entry = table.setdefault(key, {'name': name, 'codes': [], 'level': None, 'ratio': None})
        for c in codes:
            if c != '0' and c not in entry['codes']:
                entry['codes'].append(c)
        if level.isdigit() and entry['level'] is None:
            entry['level'] = int(level)
        if ratio.isdigit() and entry['ratio'] is None:
            entry['ratio'] = max(1, int(ratio))
    return table


def code_to_terrain():
    return {t['code']: t['key'] for t in json.loads(TERRAINS.read_text(encoding='utf-8')) if t.get('code')}


class SpawnData:
    """Looks up where a monster lives; remembers what matched how, for the script's report."""

    def __init__(self):
        self.table = load_wizardawn()
        self.codes = code_to_terrain()
        self.loose = []  # (our name, Wizardawn name) matched by alias or shortened name
        self.missing = []
        self.rows = []  # spawn rows, written by the converter

    def lookup(self, name):
        for i, cand in enumerate(candidates(name)):
            hit = self.table.get(cand)
            if hit:
                if i > 0 and words(name.replace('*', '')) != cand:
                    self.loose.append((name, hit['name']))
                unknown = [c for c in hit['codes'] if c not in self.codes]
                if unknown:
                    raise SystemExit(f'Unknown Wizardawn terrain codes {unknown} for {hit["name"]}: add them to terrain/terrains.json')
                return {
                    'terrains': [self.codes[c] for c in hit['codes']],
                    'encounter_level': hit['level'],
                    'frequency': hit['ratio'],
                }
        self.missing.append(name)
        return None
