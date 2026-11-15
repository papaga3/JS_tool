"""
Converts the BFRPG monster data (docs/reference/bfrpg/monsterdata.json, CC BY-SA 4.0) into the app's
Scarlet Heroes monster format (monsters/README.md) and writes monsters/bfrpg_monsters.json.

Run from the repo root:  python scripts/convert_bfrpg_monsters.py

Best effort: BFRPG's attack text is free-form. Attacks become our attack lines where the text allows
("2 claws, 1 bite" + "1d4 claw, 1d6 bite" -> "2 claws 1 bite +AB 1d4/1d4/1d6"; "or" -> separate options;
"by weapon" -> "weapon +AB"). Anything that can't be expressed (gaze, breath, poison, "see below") is kept as
the original BFRPG text in `special`, so nothing is lost. The script prints what it had to simplify.
Where each monster lives (`terrains`, `encounter_level`, `frequency`) comes from Wizardawn's BFRPG data file
(OGL 1.0a; see wizardawn_terrains.py). It is written to its own file, monsters/spawn/bfrpg_spawn.json,
so the two licences stay apart.
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from monster_icons import icon_for  # noqa: E402
from monster_tokens import token_for  # noqa: E402
from wizardawn_terrains import SpawnData  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'docs' / 'reference' / 'bfrpg' / 'monsterdata.json'
OUT = ROOT / 'monsters' / 'bfrpg_monsters.json'
# Where monsters live (OGL 1.0a, from Wizardawn): a separate file so the two licences stay apart.
SPAWN_OUT = ROOT / 'monsters' / 'spawn' / 'bfrpg_spawn.json'

# A modifier only counts when written without spaces ("1d8+1"); "1d4 + 1 point Strength loss" is 1d4.
DICE = r'\d+d\d+(?:[+-]\d+(?![\dd]))?'
DICE_RE = re.compile(DICE)
# The app's parser (src/rules/monsters.ts parseAttack): groups "<count> <name>", then "+bonus", then damage.
APP_ATTACK_RE = re.compile(r'^(\d+ [a-z][a-z -]*?)( \d+ [a-z][a-z -]*?)* [+-]\d+ (' + DICE + r')(/' + DICE + r')*$')


def load():
    text = SRC.read_text(encoding='utf-8')
    text = re.sub(r',\s*\]\s*$', ']', text)  # the source has a trailing comma
    return json.loads(text)


def slug(name):
    return re.sub(r'[^a-z0-9]+', '_', name.lower()).strip('_')


def first_int(text, default):
    m = re.search(r'\d+', str(text))
    return int(m.group()) if m else default


def hit_dice(text):
    t = str(text).replace('*', '').strip()
    t = re.sub(r'\(.*?\)', '', t).strip()
    if t.lower().startswith('1/2') or t == '½':
        return '1/2'
    if re.fullmatch(r'\d+ hit points?', t, re.I):
        return '1'
    m = re.match(r'^(\d+)\s*([+-]\s*\d+)?', t)
    if not m:
        raise ValueError(f'hit dice {text!r}')
    return m.group(1) + (m.group(2).replace(' ', '') if m.group(2) else '')


def armor_class(text):
    m = re.match(r'\s*(\d+)', str(text))
    special = []
    if '(m)' in str(text):
        special.append('Only hit by magic weapons.')
    if '(s)' in str(text):
        special.append('Only hit by silver or magic weapons.')
    if not m:
        special.append(f'Armor: {text}')
        return 20, special
    if re.search(r'\((?![ms]\))(?!\d+\))', str(text)):
        special.append(f'Armor class note (BF): {text}')
    return int(m.group(1)), special


def number_appearing(text):
    m = re.search(DICE + r'|\d+', str(text))
    if not m:
        return 1
    v = m.group().replace(' ', '')
    if re.fullmatch(r'\d+', v):
        return max(1, int(v))
    return v


def singular(word):
    w = word.strip().lower()
    for suffix, rep in (('ves', 'f'), ('ies', 'y'), ('es', ''), ('s', '')):
        if w.endswith(suffix) and len(w) > len(suffix) + 2:
            cand = w[: -len(suffix)] + rep
            return cand
    return w


def clean_name(name):
    name = re.sub(r'[^a-z -]', '', name.lower())
    name = re.sub(r'\s+', ' ', name).strip(' -')
    return name or 'attack'


def damage_pieces(damage):
    """'1d4 claw, 1d6 bite' -> [('1d4', 'claw'), ('1d6', 'bite')]; '1d8 or by weapon' -> [('1d8', ''), ('weapon', '')]"""
    pieces = []
    for part in re.split(r',|\bor\b', str(damage)):
        part = part.strip()
        if not part:
            continue
        if 'by weapon' in part or 'by spell' in part and not DICE_RE.search(part):
            if 'by weapon' in part:
                pieces.append(('weapon', ''))
            continue
        m = DICE_RE.search(part)
        if not m:
            continue
        dice = m.group().replace(' ', '')
        after = part[m.end():]
        after = re.sub(r'\bper\b|\beach\b|\(.*?\)|\+.*$|/round.*$', '', after)
        pieces.append((dice, clean_name(after) if after.strip() else ''))
    return pieces


def groups_of(option):
    """'2 claws, 1 bite + hug' -> [(2, 'claws'), (1, 'bite')]"""
    out = []
    for m in re.finditer(r'(\d+)\s+([a-zA-Z][a-zA-Z /\-]*?)(?=\s*(?:,|\+|\(|\bor\b|\beach\b|\bper\b|$))', option):
        name = m.group(2).split('/')[0]
        out.append((int(m.group(1)), clean_name(name)))
    return out


def convert_attacks(m):
    """Returns (attack lines, notes about what was simplified)."""
    ab = int(m.get('attackbonus') or 0)
    bonus = f'+{ab}' if ab >= 0 else str(ab)
    noatt = str(m.get('noattacks') or '')
    damage = str(m.get('damage') or '')
    pieces = damage_pieces(damage)
    weapon_pieces = [p for p in pieces if p[0] == 'weapon']
    dice_pieces = [p for p in pieces if p[0] != 'weapon']

    def dice_for(name, used):
        s = singular(name)
        for i, (d, n) in enumerate(dice_pieces):
            if n and (singular(n) == s or singular(n).startswith(s) or s.startswith(singular(n))):
                return d
        # unnamed damage pieces, in order
        for i, (d, n) in enumerate(dice_pieces):
            if i not in used and (not n):
                used.add(i)
                return d
        return None

    lines = []
    simplified = False
    options = [o for o in re.split(r'\bor\b', noatt) if o.strip()] if noatt else []
    for option in options:
        groups = groups_of(option)
        if not groups:
            continue
        line_groups, dmg = [], []
        used = set()
        for count, name in groups:
            if name in NOT_ATTACKS:
                simplified = True
                continue
            if 'weapon' in name or name in ('dagger',) and weapon_pieces:
                if 'weapon' in name and weapon_pieces:
                    lines.append(f'{count} weapon{"s" if count > 1 else ""} {bonus}')
                    continue
            d = dice_for(name, used)
            if d is None:
                if 'weapon' in name:
                    lines.append(f'{count} weapon{"s" if count > 1 else ""} {bonus}')
                else:
                    simplified = True
                continue
            line_groups.append(f'{count} {name}')
            dmg += [d] * count
        if line_groups:
            lines.append(f'{" ".join(line_groups)} {bonus} {"/".join(dmg)}')
    if not lines:
        if weapon_pieces:
            lines.append(f'1 weapon {bonus}')
        elif dice_pieces:
            d, n = dice_pieces[0]
            first = (groups_of(noatt) or [(1, n or 'attack')])[0][1]
            lines.append(f'1 {first if first not in NOT_ATTACKS else "attack"} {bonus} {d}')
            simplified = True
    # de-duplicate, keep order
    seen, unique = set(), []
    for line in lines:
        if line not in seen:
            seen.add(line)
            unique.append(line)
    return unique, simplified


# Not damage attacks: kept as BF text in `special` instead.
NOT_ATTACKS = {'spell', 'magic', 'gaze', 'special', 'charm', 'possession', 'slow', 'transform stone to sand'}

SPECIAL_WORDS = re.compile(
    r'poison|paraly|petrif|gaze|breath|drain|spray|swallow|hold|hug|charm|spell|special|see below|disease|'
    r'stun|confusion|rust|transform|grab|fear|possession|strangle|constrict|trample|heat|cold|lightning|'
    r'blind|slow|stench|sand|summon|choking|knock',
    re.I,
)


def convert(m, key, spawn):
    ac, special = armor_class(m['armorclass'])
    attacks, simplified = convert_attacks(m)
    raw = f"{m.get('noattacks') or '?'}: {m.get('damage')}"
    if simplified or SPECIAL_WORDS.search(raw) or not attacks:
        special.append(f'Attacks (BF): {raw}')
    if not attacks:
        # BF lists no damage dice (energy drain, rust, paralysis…): a placeholder so the monster can fight.
        name = (groups_of(str(m.get('noattacks') or '')) or [(1, 'attack')])[0][1]
        name = 'attack' if name in NOT_ATTACKS else name
        attacks = [f"1 {name} +{int(m.get('attackbonus') or 0)} 1d4"]
        special.append('Converter placeholder: 1d4 damage (BF gives no damage dice; see the BF attack text).')
    treasure = str(m.get('treasure') or '').strip()
    entry = {
        'key': key,
        'name': m['name'],
        'armor_class': ac,
        'hit_dice': hit_dice(m['hitdice']),
        'movement': str(m.get('movement') or "30'"),
        'number_appearing': number_appearing(m.get('noappearing')),
        'morale': max(2, min(12, first_int(m.get('morale'), 12))),
        'attacks': attacks,
    }
    if treasure.lower() == 'none':
        entry['treasure'] = None
    if special:
        entry['special'] = special
    icon = icon_for(key)
    if icon:
        entry['icon'] = icon
    token = token_for(key)
    if token:
        entry['token'] = token
    # Where it lives goes to its own file: that data is OGL 1.0a (Wizardawn); this file is CC BY-SA 4.0.
    where = spawn.lookup(m['name'])
    if where:
        row = {'key': key}
        if where['terrains']:
            row['terrains'] = where['terrains']
        if where['encounter_level'] is not None:
            row['encounter_level'] = where['encounter_level']
        if where['frequency'] is not None:
            row['frequency'] = where['frequency']
        spawn.rows.append(row)
    entry['description'] = '\n\n'.join(p.strip() for p in m.get('description') or [] if p.strip()) or m['name']
    return entry


def main():
    data = load()
    # Same name several times (Purple Worm ×10…): add the hit dice so they can be told apart.
    counts = {}
    for m in data:
        counts[m['name']] = counts.get(m['name'], 0) + 1
    for m in data:
        if counts[m['name']] > 1 and 'HD' not in m['name']:
            m['name'] = f"{m['name']} (HD {re.sub(r'[*]|\s*\(.*?\)', '', str(m['hitdice'])).strip()})"
    out, keys, problems = [], set(), []
    spawn = SpawnData()
    for m in data:
        key = slug(m['name'])
        n = 2
        while key in keys:
            key = f'{slug(m["name"])}_{n}'
            n += 1
        keys.add(key)
        e = convert(m, key, spawn)
        for line in e['attacks']:
            if not (APP_ATTACK_RE.match(line) or re.fullmatch(r'\d+ weapons? [+-]\d+', line)):
                problems.append(f'{key}: bad attack line {line!r}')
        if 'special' in e and any(s.startswith('Attacks (BF)') for s in e['special']):
            print(f'kept BF attack text: {e["name"]}: {e["attacks"]}')
        out.append(e)
    if problems:
        print('\n'.join(problems), file=sys.stderr)
        sys.exit(1)
    OUT.write_text(json.dumps(out, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    SPAWN_OUT.parent.mkdir(exist_ok=True)
    SPAWN_OUT.write_text(json.dumps(spawn.rows, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'wrote spawn data for {len(spawn.rows)} monsters to {SPAWN_OUT.relative_to(ROOT)} (OGL 1.0a)')
    for ours, theirs in spawn.loose:
        print(f'terrains: {ours} <- {theirs}')
    print(f'terrains: no Wizardawn entry for {len(spawn.missing)}: {", ".join(spawn.missing)}')
    print(f'wrote {len(out)} monsters to {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
