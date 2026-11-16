import type { SpellPrep } from '../rules/spellPrep'
import type { OwnedScroll } from '../rules/scrolls'
import { MAX_TRAIT_LEVEL, type TakenTrait } from '../rules/traits'
import type { HiredSpecialist } from '../rules/specialists'
import type { ActiveService } from '../rules/services'
import type { OwnedGear } from '../rules/gear'
import type { OwnedPotion } from '../rules/potions'
import type { OwnedFood } from '../rules/food'
import type { StatIncreases } from '../rules/statPoints'
import type { ArmorMagic, OwnedMagicItem, WeaponMagic } from '../rules/magicItems'
import type { OwnedValuable } from '../rules/valuables'

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const
export type Ability = (typeof ABILITIES)[number]

export const ABILITY_LABELS: Record<Ability, string> = {
  str: 'Str',
  dex: 'Dex',
  con: 'Con',
  int: 'Int',
  wis: 'Wis',
  cha: 'Cha',
}

/** Labels for BFRPG's spell levels 1–6 (slots per day come from the class table: spellSlots()). */
export const SPELL_LEVEL_LABELS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'] as const

/**
 * A row in the weapons tray. `weight` is in lb; its total is subtracted from carrying capacity.
 * `itemKey` links rows bought in the shop to items/weapon/*.json (for the item info window).
 */
export type Weapon = {
  name: string
  atk: string
  dmg: string
  weight: string
  itemKey?: string
  /** A magic weapon found as treasure: its bonus on top of the shop weapon (rules/magicItems.ts). */
  magic?: WeaponMagic
}

export type Character = {
  name: string
  scores: Record<Ability, number | null>
  /** `class_name` from the class data, or '' when no class is selected. */
  characterClass: string
  race: string
  /** Total accumulated XP. Level is derived from it (see src/rules/experience.ts). */
  xp: number
  gear: string
  /** Free-text notes in the Traits and Abilities box. */
  traits: string
  /** Traits bought with trait points, each with its level. */
  takenTraits: TakenTrait[]
  /** Highest level any trait may reach for this character. Defaults to 3; some abilities raise it. */
  maxTraitLevel: number
  /** Keys of traits whose one-time money has been paid (paid once per character, even if re-taken). */
  paidTraitMoney: string[]
  /** Trait points traded for stat points (each gives STAT_POINTS_PER_TRAIT_POINT; src/rules/statPoints.ts). */
  statPointTraits: number
  /**
   * Stat points spent on each ability. Already included in `scores` (which everything reads); kept so
   * spent points are counted and a raise can be undone.
   */
  statIncreases: StatIncreases
  /** Free-text treasure notes (the Treasure box). Found treasure itself goes to the lists below. */
  treasure: string
  /** Total money in copper pieces (cp). */
  moneyCp: number
  /** Infinite wealth (the Endless treasure of a supreme monster): costs are no longer charged. */
  endlessWealth: boolean
  /** Gems, jewelry, clothing, furniture and art found as treasure (rules/valuables.ts). Weight counts. */
  valuables: OwnedValuable[]
  /** Magic items found as treasure other than weapons, armor, potions and Magic-User scrolls. Weight counts. */
  magicItems: OwnedMagicItem[]
  currentHp: string
  weapons: Weapon[]
  /** Armor the character owns. Its weight counts against capacity whether worn or not. */
  armors: OwnedArmor[]
  /** Specialists currently employed (items/specialist/*.json). Their stat bonuses stack. */
  specialists: HiredSpecialist[]
  /** Continuous services being paid for (one-time services aren't recorded). */
  services: ActiveService[]
  /** Gear and commodities bought in the shop. Weight counts; containers add capacity. */
  ownedGear: OwnedGear[]
  /** Potions carried. Drinking one removes it. */
  potions: OwnedPotion[]
  /**
   * Spells prepared in today's slots, and whether the hero is preparing (src/rules/spellPrep.ts).
   * Replaced the old free-text `spells` list (old saves' list is dropped on load).
   */
  spellPrep: SpellPrep
  /** Spell keys in a Magic User's spellbook (learned from scrolls). Unused by other classes. */
  spellbook: string[]
  /** Spell scrolls carried (rewards). A Magic User can learn one, destroying it. Weight counts. */
  scrolls: OwnedScroll[]
  /** Food carried for world-map travel (items/food/*.json): how many of each. Weight counts. */
  food: OwnedFood[]
}

export const emptyWeapon = (): Weapon => ({ name: '', atk: '', dmg: '', weight: '' })
/**
 * An armor piece the character owns: a snapshot of the shop item's stats plus whether it's worn.
 * At most one body armor and one shield are equipped at a time (see armorSlot in rules/armor).
 */
export type OwnedArmor = {
  /** Unique per owned piece (you can own two of the same armor). */
  id: string
  /** Shop item key from items/armor/*.json. */
  key: string
  name: string
  /** Armor type key (items/armor/types/*.json); used for class equipment limits. */
  type: string
  typeName: string
  AC: number
  bonus_AC: number
  weight: number
  applyDexBonus: boolean
  equipped: boolean
  /** Magic armor found as treasure (its bonus is already in AC / bonus_AC). */
  magic?: ArmorMagic
}

/** Total weight (lb) of owned armor. */
export const armorWeightLb = (armors: readonly OwnedArmor[]) =>
  armors.reduce((sum, a) => sum + a.weight, 0)

/** A tray row counts as empty if every field is blank. */
export const isEmptyWeapon = (w: Weapon) => !w.name && !w.atk && !w.dmg && !w.weight

/** Total weight (lb) of the weapons in the tray; non-numeric weights count as 0. */
export function trayWeightLb(weapons: readonly Weapon[]): number {
  const total = weapons.reduce((sum, w) => {
    const n = Number(w.weight)
    return sum + (w.weight.trim() !== '' && Number.isFinite(n) ? n : 0)
  }, 0)
  return Math.round(total * 100) / 100
}

export function createEmptyCharacter(): Character {
  return {
    name: '',
    scores: { str: null, dex: null, con: null, int: null, wis: null, cha: null },
    characterClass: '',
    race: '',
    xp: 0,
    gear: '',
    traits: '',
    takenTraits: [],
    maxTraitLevel: MAX_TRAIT_LEVEL,
    paidTraitMoney: [],
    statPointTraits: 0,
    statIncreases: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
    treasure: '',
    moneyCp: 0,
    endlessWealth: false,
    valuables: [],
    magicItems: [],
    currentHp: '',
    weapons: [emptyWeapon(), emptyWeapon(), emptyWeapon()],
    armors: [],
    specialists: [],
    services: [],
    ownedGear: [],
    potions: [],
    // A new character starts its first day preparing.
    spellPrep: { slots: [], preparing: true },
    spellbook: [],
    scrolls: [],
    food: [],
  }
}
