import { SCROLL_ICON_KEY, type IconCategory } from './icons'
import { findTerrain } from './terrains'
import type { Monster, MonsterInstance } from './monsters'
import { formatModifier } from './abilityModifiers'
import { armorSlot, type ResolvedArmor } from './armor'
import { classRestriction, type ClassDefinition } from './classes'
import { weaponDamage } from './damage'
import { formatMoney } from './money'
import { describeRange, enchantedDamage, weaponAttackBonus, type ResolvedWeapon } from './weapons'
import { gearTypeRule, type ResolvedGear } from './gear'
import type { ResolvedPotion } from './potions'
import { SCROLL_WEIGHT_LB } from './scrolls'
import { CLERIC_SCROLL_KEY, CLERIC_SCROLL_TEXT, findMagicItem, type MagicItemKind, type OwnedMagicItem } from './magicItems'
import type { OwnedValuable } from './valuables'
import { classSpellLevel, describeSpellSave, type ResolvedSpell, type ResolvedSpellForm } from './spells'
import { SERVICE_TYPE_LABELS, type ServiceDefinition, type ServiceTier } from './services'
import {
  describeSpecialistStats,
  specialistRollNames,
  type SpecialistDefinition,
} from './specialists'

/** Content of an item's info window: a title, a subtitle, label/value lines, and notes. */
export type ItemInfo = {
  title: string
  subtitle: string
  lines: { label: string; value: string }[]
  /** Highlighted notes, e.g. class restrictions. `warn` ones are shown in red. */
  notes: { text: string; warn?: boolean }[]
  /** The item's icon, if it has one (see src/rules/icons.ts). */
  icon?: { category: IconCategory; key: string }
  /** A monster's token: a PNG path under public/assets/ (shown instead of the icon, larger). */
  token?: string
}

export function weaponInfo(w: ResolvedWeapon, cls: ClassDefinition | undefined): ItemInfo {
  const { damage, capped } = weaponDamage(w.damage, w.enchantment, cls?.max_weapon_damage)
  const ownDamage = enchantedDamage(w)
  const restriction = classRestriction(cls, 'weapon', w.type, w.typeName)
  const lines = [
    { label: 'Damage', value: capped ? `${ownDamage} (deals ${damage})` : ownDamage },
    { label: 'Attack bonus', value: formatModifier(weaponAttackBonus(w)) },
    {
      label: 'Attack stat',
      value:
        w.attack_roll_stat.length === 1
          ? w.attack_roll_stat[0]
          : `${w.attack_roll_stat.join(' or ')} (best)`,
    },
    {
      label: w.category === 'ranged' ? 'Range' : 'Thrown',
      value: w.category === 'ranged' ? describeRange(w) : w.isThrowable ? `${w.throwRange}'` : 'No',
    },
  ]
  if (w.category === 'melee') lines.push({ label: 'Light', value: w.isLight ? 'Yes' : 'No' })
  if (w.enchantment) {
    lines.push({
      label: 'Enchantment',
      value: `${formatModifier(w.enchantment)} (attack and damage)`,
    })
  }
  if (w.special.length) lines.push({ label: 'Special', value: w.special.join(', ') })
  lines.push({ label: 'Weight', value: `${w.weight} lb` }, { label: 'Cost', value: formatMoney(w.cost) })

  const notes: ItemInfo['notes'] = []
  if (restriction) notes.push({ text: restriction, warn: true })
  if (capped) {
    notes.push({
      text: `Your class (${cls?.class_name}) deals at most ${cls?.max_weapon_damage} with weapon dice`,
      warn: true,
    })
  }
  return {
    title: w.name,
    icon: { category: 'weapons', key: w.key },
    subtitle: `${w.typeName} · ${w.category === 'ranged' ? 'ranged' : 'melee'} weapon`,
    lines,
    notes,
  }
}

export function armorInfo(
  a: ResolvedArmor,
  cls: ClassDefinition | undefined,
  /** For owned armor: whether it's worn. Omit for shop items. */
  worn?: boolean,
): ItemInfo {
  const isShield = armorSlot(a) === 'shield'
  const restriction = classRestriction(cls, 'armor', a.type, a.typeName)
  const lines = [
    isShield
      ? { label: 'AC bonus', value: formatModifier(a.bonus_AC) }
      : { label: 'Armor Class', value: a.bonus_AC ? `${a.AC} ${formatModifier(a.bonus_AC)}` : String(a.AC) },
    {
      label: 'DEX bonus',
      value: isShield ? 'Not affected' : a.applyDexBonus ? 'Applies' : 'Blocked',
    },
    { label: 'Slot', value: isShield ? 'Shield' : 'Body' },
    { label: 'Weight', value: `${a.weight} lb` },
    { label: 'Cost', value: formatMoney(a.cost) },
  ]
  if (worn !== undefined) lines.push({ label: 'Status', value: worn ? 'Worn' : 'In inventory' })
  return {
    title: a.name,
    icon: { category: 'armors', key: a.key },
    subtitle: `${a.typeName} · ${isShield ? 'shield' : 'body armor'}`,
    lines,
    notes: restriction ? [{ text: restriction, warn: true }] : [],
  }
}

export function specialistInfo(
  s: SpecialistDefinition,
  /** For a hired specialist: true. Omit for shop listings. */
  hired?: boolean,
): ItemInfo {
  const lines: ItemInfo['lines'] = []
  if (s.roll_bonus && s.roll_type.length) {
    lines.push({
      label: 'Roll bonus',
      value: `${formatModifier(s.roll_bonus)} to ${specialistRollNames(s).join(', ')}`,
    })
  }
  for (const stat of describeSpecialistStats(s)) lines.push({ label: 'Stat bonus', value: stat })
  lines.push({ label: 'Wage', value: `${formatMoney(s.cost_per_day)} per day` })
  if (hired) lines.push({ label: 'Status', value: 'Hired' })
  return {
    title: s.name,
    icon: { category: 'specialists', key: s.key },
    subtitle: 'specialist · stays out of danger',
    lines,
    notes: [
      { text: 'Stat bonuses stack; for roll bonuses only the best specialist counts.' },
    ],
  }
}

export function serviceInfo(
  s: ServiceDefinition,
  /** The tier shown on this row, highlighted among all tiers. */
  tier?: ServiceTier,
  /** For an active continuous service: true. */
  active?: boolean,
): ItemInfo {
  const perDay = s.type === 'continuous' ? ' per day' : ''
  const lines: ItemInfo['lines'] = [{ label: 'Type', value: SERVICE_TYPE_LABELS[s.type] }]
  for (const t of s.tiers) {
    lines.push({
      label: s.tiers.length > 1 ? `Cost (${t.label})` : 'Cost',
      value: `${formatMoney(t.cost)}${perDay}${tier && s.tiers.length > 1 && t.key === tier.key ? ' ◂' : ''}`,
    })
  }
  if (active) lines.push({ label: 'Status', value: 'Active' })
  return {
    title: s.name,
    icon: { category: 'services', key: s.key },
    subtitle: `${s.type === 'continuous' ? 'continuous' : 'one-time'} service`,
    lines,
    notes: [
      {
        text:
          s.type === 'continuous'
            ? 'Buying pays the first day and adds it to your maintenance fee. The DM decides its effect.'
            : 'Buying only takes the money. The DM decides its effect.',
      },
    ],
  }
}

export function gearInfo(g: ResolvedGear, owned?: boolean): ItemInfo {
  const lines: ItemInfo['lines'] = []
  if (g.hold > 0) lines.push({ label: 'Holds', value: `${g.hold} lb` })
  if (g.capacityBonus) lines.push({ label: 'Capacity', value: `+${g.capacityBonus} lb` })
  if (g.speed !== null) lines.push({ label: 'Travel speed', value: `${g.speed}% (slowest mount counts)` })
  if (g.bonusSpeed) lines.push({ label: 'Bonus speed', value: `+${g.bonusSpeed}% (stacks)` })
  lines.push({ label: 'Weight', value: `${g.weight} lb` }, { label: 'Cost', value: formatMoney(g.cost) })
  if (owned) lines.push({ label: 'Status', value: 'Owned' })
  return {
    title: g.name,
    icon: { category: 'gear', key: g.key },
    subtitle: g.typeName.toLowerCase(),
    lines,
    notes: [{ text: gearTypeRule(g.type) }],
  }
}

export function potionInfo(p: ResolvedPotion, owned?: boolean): ItemInfo {
  const lasting = p.effects.some((e) => !e.instant)
  const lines: ItemInfo['lines'] = p.effects.map((e) => ({
    label: e.name,
    value: e.description ?? (e.instant ? 'Instant' : 'Lasting'),
  }))
  if (lasting) lines.push({ label: 'Duration', value: `${p.duration} turns` })
  lines.push(
    { label: 'Weight', value: `${p.weight} lb` },
    { label: 'Cost', value: p.cost === null ? 'Not sold' : formatMoney(p.cost) },
  )
  if (owned) lines.push({ label: 'Status', value: 'Carried' })
  const notes: ItemInfo['notes'] = []
  if (p.cursed) notes.push({ text: 'Cursed', warn: true })
  return { title: p.name, subtitle: 'potion · one drink', lines, notes, icon: { category: 'potions', key: p.key } }
}

const SPELL_LIST_LABELS: Record<string, string> = {
  cleric_spell_list: 'Cleric',
  magic_user_spell_list: 'Magic-User',
}
const SPELL_TARGET_LABELS = { self: 'The caster', any: 'The caster or another', others: 'Others or an area' } as const

function spellFormLines(f: ResolvedSpellForm): ItemInfo['lines'] {
  const lines: ItemInfo['lines'] = [
    { label: 'Range', value: f.range },
    { label: 'Duration', value: f.durationText },
    { label: 'Affects', value: SPELL_TARGET_LABELS[f.target] },
  ]
  if (f.save) lines.push({ label: 'Save', value: describeSpellSave(f.save) })
  for (const e of f.effects) lines.push({ label: e.name, value: e.description ?? (e.instant ? 'Instant' : 'Lasting') })
  return lines
}

/** A spell (and its reverse form, if any). `cls` marks whether the hero's class can cast it. */
export function spellInfo(s: ResolvedSpell, cls: ClassDefinition | undefined): ItemInfo {
  const levels = Object.entries(s.levels)
    .map(([list, lvl]) => `${SPELL_LIST_LABELS[list] ?? list} ${lvl}`)
    .join(', ')
  const notes: ItemInfo['notes'] = [{ text: s.description }]
  if (cls && classSpellLevel(s, cls) === null) notes.push({ text: `${cls.class_name}s can't cast this spell`, warn: true })
  const lines = spellFormLines(s)
  if (s.reverse) {
    lines.push({ label: 'Reversed', value: s.reverse.name })
    // Only what differs from the normal form, labelled so two "Affects" lines can't be confused.
    lines.push(
      ...spellFormLines(s.reverse)
        .filter((l) => !lines.some((m) => m.label === l.label && m.value === l.value))
        .map((l) => ({ ...l, label: `Reversed: ${l.label.toLowerCase()}` })),
    )
    notes.push({ text: `${s.reverse.name}: ${s.reverse.description}` })
  }
  return {
    title: s.name,
    subtitle: `spell · ${levels}${s.reverse ? ' · reversible' : ''}`,
    lines,
    notes,
    icon: { category: 'spells', key: s.key },
  }
}

/**
 * A spell scroll: the spell's info, retitled, plus whether the hero can learn it (`learnProblem` from
 * learnScrollProblem; null = can learn).
 */
export function scrollInfo(s: ResolvedSpell, cls: ClassDefinition | undefined, learnProblem: string | null): ItemInfo {
  const info = spellInfo(s, cls)
  const notes = info.notes.filter((n) => !n.warn)
  notes.push(
    learnProblem
      ? { text: `Can't learn it now: ${learnProblem}.`, warn: true }
      : { text: 'A Magic User can learn this spell (it is copied into the spellbook and the scroll is destroyed).' },
  )
  return {
    title: `Scroll of ${s.name}`,
    icon: { category: 'scrolls', key: SCROLL_ICON_KEY },
    subtitle: `scroll · ${info.subtitle.replace(/^spell · /, '')}`,
    lines: [...info.lines, { label: 'Weight', value: `${SCROLL_WEIGHT_LB} lb` }],
    notes,
  }
}

/** Longest description shown in a monster's info window (the BFRPG texts can run long). */
const MONSTER_INFO_DESCRIPTION_MAX = 400

const shorten = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, '')}…`

/**
 * A monster's sheet for the info window: from the monster list (`Monster`), or a spawned enemy
 * (`MonsterInstance`: its current HP, rolled weapon and treasure).
 */
export function monsterInfo(m: Monster | MonsterInstance): ItemInfo {
  const spawned = 'maxHp' in m
  const lines = [
    { label: 'Hit dice', value: m.hitDice },
    { label: 'HP', value: spawned ? `${m.hp}/${m.maxHp}` : String(m.hp) },
    { label: 'Armor class', value: String(m.armorClass) },
    { label: 'Attacks', value: m.attacks.map((a) => a.text).join(' or ') + (m.attackMode === 'all' ? ' (all each action)' : '') },
    { label: 'Morale', value: m.morale >= 13 ? '13 (never flees)' : String(m.morale) },
  ]
  if (spawned) {
    if (m.weapon) lines.push({ label: 'Weapon', value: `${m.weapon.name} (${m.weapon.damage})` })
    // Fights saved before these fields existed may lack them.
    if (m.movementText) lines.push({ label: 'Movement', value: m.movementText })
    if (m.size) lines.push({ label: 'Size', value: m.size === 'large' ? 'large (2×2)' : m.size })
    lines.push({ label: 'Treasure', value: m.treasure ?? 'none' })
  } else {
    lines.push(
      { label: 'Movement', value: m.movement },
      { label: 'Skill bonus', value: formatModifier(m.skillBonus) },
      { label: 'Appearing', value: m.numberAppearing },
      ...(m.terrains.length
        ? [{ label: 'Lives in', value: m.terrains.map((t) => findTerrain(t)?.name ?? t).join(', ') }]
        : []),
      ...(m.encounterLevel !== null
        ? [{ label: 'Encounter level', value: `${m.encounterLevel}${m.frequency !== null ? ` (frequency ${m.frequency})` : ''}` }]
        : []),
      {
        label: 'Treasure',
        value: m.treasure.mode === 'auto' ? 'rolled from HD' : m.treasure.mode === 'none' ? 'none' : m.treasure.code,
      },
    )
  }
  const notes: ItemInfo['notes'] = m.special.map((text) => ({ text }))
  notes.push({ text: shorten(m.description, MONSTER_INFO_DESCRIPTION_MAX) })
  return { title: m.name, subtitle: 'Monster', lines, notes, token: m.token }
}

const MAGIC_KIND_LABELS: Record<MagicItemKind, string> = {
  wand: 'Wand',
  staff: 'Staff',
  rod: 'Rod',
  misc: 'Miscellaneous magic item',
  ring: 'Magic ring',
  rare: 'Rare magic item',
  scroll: 'Scroll',
}

/** A magic item found as treasure: what was rolled for it, then its BFRPG description. */
export function magicItemInfo(m: OwnedMagicItem): ItemInfo {
  const def = findMagicItem(m.key)
  const lines = [{ label: 'Weight', value: `${m.weight} lb` }]
  if (m.charges !== null) lines.unshift({ label: 'Charges', value: String(m.charges) })
  const notes: ItemInfo['notes'] = []
  if (m.note) notes.push({ text: m.note, warn: def?.cursed })
  const text = m.key === CLERIC_SCROLL_KEY ? CLERIC_SCROLL_TEXT : def?.description
  if (text) notes.push(...text.split('\n').map((t) => ({ text: t })))
  notes.push({ text: 'Its effects are not applied by the app: you (the DM) apply them. (BFRPG, CC BY-SA 4.0)' })
  return { title: m.name, subtitle: MAGIC_KIND_LABELS[m.kind], lines, notes }
}

/** A valuable found as treasure. */
export function valuableInfo(v: OwnedValuable, saleCp: number): ItemInfo {
  return {
    title: v.name,
    subtitle: v.grade ? `${v.grade} ${v.type}` : 'Object of value',
    lines: [
      { label: 'Worth', value: formatMoney(v.valueCp) },
      { label: 'Sells for', value: `${formatMoney(saleCp)} (by your Charisma)` },
      { label: 'Weight', value: `${v.weight} lb` },
    ],
    notes: [],
  }
}
