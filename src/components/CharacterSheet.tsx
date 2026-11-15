import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSheetPersistence } from '../storage/useSheetPersistence'
import type { SavedSheet } from '../storage/sheetSave'
import {
  ABILITIES,
  ABILITY_LABELS,
  createEmptyCharacter,
  armorWeightLb,
  emptyWeapon,
  isEmptyWeapon,
  trayWeightLb,
  type Ability,
  type Character,
  type OwnedArmor,
  type Weapon,
} from '../character/character'
import {
  MODIFIER_SYSTEM_LABELS,
  formatModifier,
  getAbilityModifier,
  type ModifierSystem,
} from '../rules/abilityModifiers'
import {
  CLASSES,
  classRestriction,
  computeAttackBonus,
  computeMaxHp,
  computeTraitPoints,
  findClass,
  formatSpecial,
  spellSlots,
} from '../rules/classes'
import { CAPACITY_STAT, computeCapacityLb } from '../rules/encumbrance'
import {
  classWithTraits,
  spentTraitPoints,
  totalTraitBonus,
  totalTraitRollBonus,
  traitMoneyGrants,
  traitRollModifiers,
  type TakenTrait,
} from '../rules/traits'
import MoneyField from './MoneyField'
import {
  MAX_LEVEL,
  MIN_LEVEL,
  levelForXp,
  parseXp,
  xpForLevel,
  xpForNextLevel,
} from '../rules/experience'
import ShopMenu from './ShopMenu'
import CharacterCreator from './CharacterCreator'
import HirelingList from './HirelingList'
import ServiceList from './ServiceList'
import OwnedGearList from './OwnedGearList'
import PotionList from './PotionList'
import SpellPanel from './SpellPanel'
import ScrollList from './ScrollList'
import { learnScrollProblem, LEARN_SPELL_COST_CP, scrollSpell, scrollWeightLb } from '../rules/scrolls'
import { markSpellCast, slotsByLevel, startNewDay, type CastChoice } from '../rules/spellPrep'
import { castSpell, findSpell } from '../rules/spells'
import { activeEffectBonuses } from '../rules/effects'
import { findEffect } from '../game/player'
import { addDamageBonus } from '../rules/damage'
import {
  drinkPotion,
  findPotion,
  potionWeightLb,
  type ResolvedPotion,
} from '../rules/potions'
import {
  gearCapacityBonusLb,
  travelSpeed,
  gearWeightLb,
  type ResolvedGear,
} from '../rules/gear'
import {
  maintenanceFeeCp,
  type ServiceDefinition,
  type ServiceTier,
} from '../rules/services'
import { coinWeightLb, formatMoney } from '../rules/money'
import { specialistRollModifier, totalSpecialistStatBonus, type SpecialistDefinition } from '../rules/specialists'
import { findRoll, heroRollModifiers, type RollModifier } from '../rules/rolls'
import { fightLossHp } from '../rules/challenges'
import TraitList from './TraitList'
import {
  enchantedDamage,
  findWeapon,
  weaponAttackBonus,
  type ResolvedWeapon,
} from '../rules/weapons'
import { armorSlot, computeArmorClass, type ResolvedArmor } from '../rules/armor'
import ArmorList from './ArmorList'
import WeaponInfoMark from './WeaponInfoMark'
import { capWeaponDamage, weaponDamage } from '../rules/damage'
import { attackBonusVariants, weaponAttackModifiers } from '../rules/attack'
import type { HeroAttackOption, HeroCombatant } from '../rules/combat'
import { allWeaponTypes } from '../rules/weapons'
import { parseDice } from '../rules/damage'
import { rollStatModifier } from '../rules/rolls'

/** Why `cls` can't wear an owned armor piece, or null. */
const armorRestriction = (
  cls: ReturnType<typeof findClass>,
  armor: Pick<OwnedArmor, 'type' | 'typeName'>,
) => classRestriction(cls, 'armor', armor.type, armor.typeName)
import { syncEncumbrance } from '../game/player'
import { usePlayer } from '../game/PlayerContext'
import StatusEffects from './StatusEffects'
import AdventureBar from './AdventureBar'
import { xpAfterAdventure } from '../rules/adventure'
import { useGameSession } from '../game/GameSessionContext'
import { useHeroActions } from '../game/HeroActionsContext'
import './CharacterSheet.css'

type TextField = {
  [K in keyof Character]: Character[K] extends string ? K : never
}[keyof Character]

function parseScore(raw: string): number | null {
  if (raw.trim() === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? Math.trunc(n) : null
}

export default function CharacterSheet() {
  const [character, setCharacter] = useState<Character>(createEmptyCharacter)
  const [modSystem, setModSystem] = useState<ModifierSystem>('scarletHeroes')
  const { player, updatePlayer, addStatusEffect, clearStatusEffect } = usePlayer()
  const { gameId, newGame } = useGameSession()

  // Restore the saved sheet on start and autosave every change (src/storage/).
  const savedSheet = useMemo<SavedSheet>(() => ({ character, modSystem }), [character, modSystem])
  const restoreSheet = useCallback((saved: SavedSheet) => {
    setCharacter(saved.character)
    setModSystem(saved.modSystem)
  }, [])
  const saveStatus = useSheetPersistence(savedSheet, restoreSheet)

  const setField = (field: TextField, value: string) =>
    setCharacter((c) => ({ ...c, [field]: value }))

  const setScore = (ability: Ability, raw: string) =>
    setCharacter((c) => ({ ...c, scores: { ...c.scores, [ability]: parseScore(raw) } }))

  const updateWeapon = (index: number, patch: Partial<Weapon>) =>
    setCharacter((c) => ({
      ...c,
      weapons: c.weapons.map((w, i) => (i === index ? { ...w, ...patch } : w)),
    }))

  // XP is the source of truth; level is derived. Setting a level sets XP to that level's requirement.
  const level = levelForXp(character.xp)
  const nextLevelXp = xpForNextLevel(level)
  const setLevel = (target: number) => {
    if (!Number.isFinite(target)) return
    setCharacter((c) => ({ ...c, xp: xpForLevel(target) }))
  }

  // Typed XP is kept as a draft and committed on blur/Enter; invalid input reverts.
  const [xpDraft, setXpDraft] = useState<string | null>(null)
  const commitXpDraft = () => {
    if (xpDraft === null) return
    const xp = parseXp(xpDraft)
    if (xp !== null) setCharacter((c) => ({ ...c, xp }))
    setXpDraft(null)
  }

  // Derived values: blank ('') when no class is selected.
  const selectedClass = findClass(character.characterClass)
  // The class as played: traits may raise its weapon damage cap (e.g. templar → 1d8).
  const heroClass = classWithTraits(selectedClass, character.takenTraits)
  const conMod = getAbilityModifier(character.scores.con, modSystem) ?? 0
  const maxHp = selectedClass ? String(computeMaxHp(selectedClass, level, conMod)) : ''

  // Bonuses from active status effects (potions now, spells later). Same stat: highest counts.
  const effects = activeEffectBonuses(
    player.statusEffects.map((e) => ({
      name: e.name,
      mechanics: findEffect(e.key)?.effect,
      casterLevel: e.casterLevel,
    })),
    { className: character.characterClass, level },
  )
  const fx = (amount: number, source: string | null) =>
    amount ? ` ${formatModifier(amount)} ${source}` : ''
  const classAttackBonus = selectedClass ? computeAttackBonus(selectedClass, level) : null
  // Spells per day per spell level 1–6, from the class's BFRPG table.
  const slotsPerDay = spellSlots(selectedClass, level)
  const meleeExtra = effects.meleeAttack.amount
  // Trait roll bonuses: melee_attack_roll is melee only; range_attack_roll covers ranged and thrown.
  const traitMelee = totalTraitRollBonus(character.takenTraits, 'melee_attack_roll', selectedClass?.class_name)
  const traitRanged = totalTraitRollBonus(character.takenTraits, 'range_attack_roll', selectedClass?.class_name)
  const baseAttack = (classAttackBonus ?? 0) + effects.attack.amount
  const attackVariants = attackBonusVariants(baseAttack, {
    melee: meleeExtra + traitMelee,
    thrown: meleeExtra + traitRanged,
    ranged: traitRanged,
  })
  const attackBonus =
    classAttackBonus === null && !attackVariants
      ? ''
      : (classAttackBonus === null ? '' : formatModifier(baseAttack)) +
        (attackVariants ? ` (${attackVariants})` : '')
  const attackTitle =
    classAttackBonus === null && !attackVariants
      ? undefined
      : `${classAttackBonus ?? 0} class` +
        fx(effects.attack.amount, effects.attack.source) +
        (meleeExtra ? `; melee/thrown${fx(meleeExtra, effects.meleeAttack.source)}` : '') +
        (traitMelee ? `; melee${fx(traitMelee, 'traits')}` : '') +
        (traitRanged ? `; ranged/thrown${fx(traitRanged, 'traits')}` : '')
  const frayDie = selectedClass?.fray_die ?? ''
  const traitPoints = computeTraitPoints(selectedClass)
  const strMod = getAbilityModifier(character.scores.str, modSystem) ?? 0
  const remainingTraitPoints = traitPoints - spentTraitPoints(character.takenTraits)
  const capacityLb = computeCapacityLb(
    strMod,
    totalTraitBonus(character.takenTraits, CAPACITY_STAT, selectedClass?.class_name) +
      totalSpecialistStatBonus(character.specialists, CAPACITY_STAT) +
      gearCapacityBonusLb(character.ownedGear),
  )
  const carriedLb =
    Math.round(
      (trayWeightLb(character.weapons) +
        armorWeightLb(character.armors) +
        gearWeightLb(character.ownedGear) +
        potionWeightLb(character.potions) +
        scrollWeightLb(character.scrolls) +
        coinWeightLb(character.moneyCp)) *
        100,
    ) / 100
  const remainingCapacityLb = Math.round((capacityLb - carriedLb) * 100) / 100
  // Keep the shared player's "encumbered" effect in step with carried weight vs capacity.
  useEffect(() => {
    updatePlayer((p) => syncEncumbrance(p, carriedLb, capacityLb))
  }, [carriedLb, capacityLb, updatePlayer])

  // Armor Class from worn armor + DEX (see computeArmorClass for the rules).
  const dexMod = getAbilityModifier(character.scores.dex, modSystem) ?? 0
  const ac = computeArmorClass(
    character.armors.filter((a) => a.equipped),
    dexMod,
    effects.bonusAc.amount,
  )
  const wearingBodyArmor = character.armors.some((a) => a.equipped && armorSlot(a) === 'body')
  const acTitle =
    `${ac.base} ${wearingBodyArmor ? 'armor' : 'unarmored'} + ${ac.bonus} bonus + ` +
    (ac.dexApplies ? `${ac.dex} DEX` : '0 DEX (armor blocks DEX)') +
    (effects.bonusAc.amount ? ` (bonus includes +${effects.bonusAc.amount} ${effects.bonusAc.source})` : '')

  // Buying armor pays its cost; it's worn automatically if that slot (body/shield) is free.
  const buyArmor = (a: ResolvedArmor) =>
    setCharacter((c) => {
      if (a.cost > c.moneyCp) return c
      if (classRestriction(findClass(c.characterClass), 'armor', a.type, a.typeName)) return c
      const slotTaken = c.armors.some((x) => x.equipped && armorSlot(x) === armorSlot(a))
      const owned: OwnedArmor = {
        id: crypto.randomUUID(),
        key: a.key,
        name: a.name,
        type: a.type,
        typeName: a.typeName,
        AC: a.AC,
        bonus_AC: a.bonus_AC,
        weight: a.weight,
        applyDexBonus: a.applyDexBonus,
        equipped: !slotTaken,
      }
      return { ...c, moneyCp: c.moneyCp - a.cost, armors: [...c.armors, owned] }
    })
  // Wearing a piece takes off whatever else is in the same slot.
  const setArmorEquipped = (id: string, equipped: boolean) =>
    setCharacter((c) => {
      const target = c.armors.find((a) => a.id === id)
      if (!target) return c
      if (equipped && armorRestriction(findClass(c.characterClass), target)) return c
      const slot = armorSlot(target)
      return {
        ...c,
        armors: c.armors.map((a) =>
          a.id === id
            ? { ...a, equipped }
            : equipped && armorSlot(a) === slot
              ? { ...a, equipped: false }
              : a,
        ),
      }
    })
  // Changing class takes off any worn armor the new class can't use; it stays in inventory.
  const setCharacterClass = (className: string) =>
    setCharacter((c) => {
      const cls = findClass(className)
      return {
        ...c,
        characterClass: className,
        armors: c.armors.map((a) =>
          a.equipped && armorRestriction(cls, a) ? { ...a, equipped: false } : a,
        ),
      }
    })
  const removeArmor = (id: string) =>
    setCharacter((c) => ({ ...c, armors: c.armors.filter((a) => a.id !== id) }))

  // Shop: buying a weapon pays its cost and puts it in the first empty tray row (or a new row).
  const [shopOpen, setShopOpen] = useState(false)
  const [creatorOpen, setCreatorOpen] = useState(false)
  // A new character is a new game (user, 2026-11-14): the sheet is replaced, and newGame() forgets the
  // adventure, cities, NPCs and player-applied effects, and remounts every view keyed on gameId
  // (this form included, so the sheet's sub-panels drop their logs and drafts).
  const createCharacter = (created: Character) => {
    const hasGame = !!(character.name.trim() || character.characterClass)
    if (
      hasGame &&
      !window.confirm(
        'Start a new game? The current hero, adventure, cities, NPCs and status effects will be lost.',
      )
    )
      return
    setCharacter(created)
    setXpDraft(null)
    setPotionLog(null)
    setTraitLog(null)
    setShopOpen(false)
    setCreatorOpen(false)
    newGame()
  }
  const buyWeapon = (w: ResolvedWeapon) =>
    setCharacter((c) => {
      if (w.cost > c.moneyCp) return c
      if (classRestriction(findClass(c.characterClass), 'weapon', w.type, w.typeName)) return c
      const row: Weapon = {
        name: w.name,
        atk: formatModifier(weaponAttackBonus(w)),
        dmg: enchantedDamage(w),
        weight: String(w.weight),
        itemKey: w.key,
      }
      const emptyIndex = c.weapons.findIndex(isEmptyWeapon)
      const weapons =
        emptyIndex === -1
          ? [...c.weapons, row]
          : c.weapons.map((x, i) => (i === emptyIndex ? row : x))
      return { ...c, moneyCp: c.moneyCp - w.cost, weapons }
    })

  // Hiring a specialist pays the first day's wage. (Daily upkeep needs a game clock; not tracked yet.)
  const hireSpecialist = (sp: SpecialistDefinition) =>
    setCharacter((c) => {
      if (sp.cost_per_day > c.moneyCp) return c
      return {
        ...c,
        moneyCp: c.moneyCp - sp.cost_per_day,
        specialists: [...c.specialists, { id: crypto.randomUUID(), key: sp.key }],
      }
    })
  const dismissSpecialist = (id: string) =>
    setCharacter((c) => ({ ...c, specialists: c.specialists.filter((h) => h.id !== id) }))

  // Services: buying only takes the money (the DM decides the effect). A continuous service also
  // starts: it's recorded and its daily cost joins the maintenance fee. One-time ones aren't recorded.
  const buyService = (service: ServiceDefinition, tier: ServiceTier) =>
    setCharacter((c) => {
      if (tier.cost > c.moneyCp) return c
      const services =
        service.type === 'continuous'
          ? [...c.services, { id: crypto.randomUUID(), key: service.key, tier: tier.key }]
          : c.services
      return { ...c, moneyCp: c.moneyCp - tier.cost, services }
    })
  const buyGear = (g: ResolvedGear) =>
    setCharacter((c) => {
      if (g.cost > c.moneyCp) return c
      return {
        ...c,
        moneyCp: c.moneyCp - g.cost,
        ownedGear: [...c.ownedGear, { id: crypto.randomUUID(), key: g.key }],
      }
    })
  // Potions: one drink each. Healing changes HP; lasting effects become status effects (source 'potion').
  const buyPotion = (p: ResolvedPotion & { cost: number }) =>
    setCharacter((c) => {
      if (p.cost > c.moneyCp) return c
      return {
        ...c,
        moneyCp: c.moneyCp - p.cost,
        potions: [...c.potions, { id: crypto.randomUUID(), key: p.key }],
      }
    })
  const [potionLog, setPotionLog] = useState<string | null>(null)
  // Traits: newly added traits that pay money once (e.g. historian) are rolled here, outside the
  // state updater so a re-run updater can't roll twice.
  const [traitLog, setTraitLog] = useState<string | null>(null)
  // The hero's extra modifiers for a roll: traits (they stack) and the best hired specialist.
  const heroRollBonuses = (rollKey: string): RollModifier[] => {
    const specialist = specialistRollModifier(character.specialists, rollKey)
    return [
      ...traitRollModifiers(character.takenTraits, rollKey, selectedClass?.class_name),
      ...(specialist ? [specialist] : []),
    ]
  }
  // The hero as combat sees them (src/rules/combat.ts): one attack per weapons-tray row. Shop weapons use
  // their best attack stat, enchantment and class cap; hand-written rows use STR, their atk and their damage.
  const buildCombatProfile = (): HeroCombatant => {
    const max = maxHp === '' ? 0 : Number(maxHp)
    const hpText = character.currentHp.trim()
    const hp = /^-?\d+$/.test(hpText) ? Number(hpText) : max
    const meleeEffect = meleeExtra ? [{ source: effects.meleeAttack.source ?? 'effects', amount: meleeExtra }] : []
    const attacks: HeroAttackOption[] = []
    character.weapons.forEach((w, i) => {
      if (!w.name.trim()) return
      const shop = w.itemKey ? findWeapon(w.itemKey) : undefined
      if (shop) {
        const { roll, modifiers } = weaponAttackModifiers(shop, character.scores, baseAttack)
        const melee = shop.category === 'melee'
        const dmg = weaponDamage(shop.damage, shop.enchantment, heroClass?.max_weapon_damage).damage
        attacks.push({
          id: `w${i}`,
          name: w.name,
          rollKey: roll.key,
          modifiers: [...modifiers, ...(melee ? meleeEffect : []), ...heroRollBonuses(roll.key)],
          damage: melee ? addDamageBonus(dmg, effects.meleeDamage.amount) : dmg,
          rangeFt: melee ? 0 : shop.range,
        })
        // A throwable melee weapon can also be thrown (battle map: up to its throwing range).
        if (melee && shop.isThrowable && shop.throwRange > 0) {
          const thrown = weaponAttackModifiers(shop, character.scores, baseAttack, { thrown: true })
          attacks.push({
            id: `w${i}-thrown`,
            name: `${w.name} (thrown)`,
            rollKey: thrown.roll.key,
            modifiers: [...thrown.modifiers, ...heroRollBonuses(thrown.roll.key)],
            damage: dmg,
            rangeFt: shop.throwRange,
          })
        }
        return
      }
      const dmg = capWeaponDamage(w.dmg, heroClass?.max_weapon_damage).damage
      if (!parseDice(dmg)) return
      attacks.push({
        id: `w${i}`,
        name: w.name,
        rollKey: 'melee_attack_roll',
        modifiers: [
          { source: 'strength', amount: rollStatModifier(character.scores, 'strength') },
          { source: 'attack bonus', amount: baseAttack },
          { source: w.name, amount: Number.parseInt(w.atk, 10) || 0 },
          ...meleeEffect,
          ...heroRollBonuses('melee_attack_roll'),
        ],
        damage: addDamageBonus(dmg, effects.meleeDamage.amount),
        rangeFt: 0,
      })
    })
    if (attacks.length === 0) {
      const unarmed = allWeaponTypes().find((t) => t.key === 'unarmed')?.damage ?? '1d2'
      attacks.push({
        id: 'unarmed',
        name: 'Unarmed',
        rollKey: 'melee_attack_roll',
        modifiers: [
          { source: 'strength', amount: rollStatModifier(character.scores, 'strength') },
          { source: 'attack bonus', amount: baseAttack },
          ...meleeEffect,
          ...heroRollBonuses('melee_attack_roll'),
        ],
        damage: unarmed,
        rangeFt: 0,
      })
    }
    return {
      name: character.name.trim() || 'You',
      hp,
      maxHp: max,
      armorClass: ac.total,
      level,
      frayDie: selectedClass?.fray_die ?? null,
      omniFray: selectedClass?.special?.includes('omni_fray_die') ?? false,
      attacks,
    }
  }

  // Hero actions for the urban scenes (ScenePanel): resting (a new day restores HP to max and readies
  // cast spells), the hero's roll modifiers for challenges, and HP after a lost fight. Re-registered on
  // every render so the handlers always see the current character.
  const { register: registerHeroActions } = useHeroActions()
  useEffect(() => {
    registerHeroActions({
      rollModifiers: (rollKey) => {
        const roll = findRoll(rollKey)
        return roll ? [...heroRollModifiers(roll, character.scores), ...heroRollBonuses(rollKey)] : []
      },
      applyFightLoss: (outcome) => {
        const hp = fightLossHp(outcome, maxHp === '' ? null : Number(maxHp))
        if (hp === null) return outcome === 'captured' ? 'HP unchanged (no class, so no max HP).' : null
        setCharacter((c) => ({ ...c, currentHp: String(hp) }))
        return `HP set to ${hp}.`
      },
      combatProfile: buildCombatProfile,
      setHp: (hp) => setCharacter((c) => ({ ...c, currentHp: String(Math.max(0, hp)) })),
      moneyCp: () => character.moneyCp,
      pay: (cp) => {
        if (cp > character.moneyCp) return false
        setCharacter((c) => ({ ...c, moneyCp: c.moneyCp - cp }))
        return true
      },
      rest: () => {
        setCharacter((c) => ({
          ...c,
          currentHp: maxHp === '' ? c.currentHp : maxHp,
          spellPrep: startNewDay(c.spellPrep),
        }))
        return maxHp === ''
          ? 'A new day: spells readied (no class, so HP is unchanged).'
          : `A new day: HP restored to ${maxHp}, spells readied.`
      },
    })
    return () => registerHeroActions(null)
  })
  const changeTraits = (takenTraits: TakenTrait[]) => {
    const grants = traitMoneyGrants(character.takenTraits, takenTraits, character.paidTraitMoney)
    const cp = grants.reduce((sum, g) => sum + g.cp, 0)
    setCharacter((c) => ({
      ...c,
      takenTraits,
      moneyCp: c.moneyCp + cp,
      paidTraitMoney: [...c.paidTraitMoney, ...grants.map((g) => g.key)],
    }))
    if (grants.length) setTraitLog(grants.map((g) => g.log).join(' — '))
  }
  const drink = (id: string) => {
    const owned = character.potions.find((p) => p.id === id)
    const potion = owned && findPotion(owned.key)
    if (!potion) return
    // Dice are rolled here, once, not inside a state updater (which may run twice).
    const hpText = character.currentHp.trim()
    const result = drinkPotion(potion, {
      currentHp: /^-?\d+$/.test(hpText) ? Number(hpText) : null,
      maxHp: maxHp === '' ? null : Number(maxHp),
      scores: character.scores,
      rollBonuses: heroRollBonuses,
    })
    if (!result.ok) {
      setPotionLog(result.error)
      return
    }
    setCharacter((c) => ({
      ...c,
      potions: c.potions.filter((p) => p.id !== id),
      currentHp: result.healing ? String(result.healing.to) : c.currentHp,
    }))
    for (const s of result.statuses) {
      addStatusEffect(s.key, 'potion', { origin: potion.name, duration: s.duration })
    }
    for (const key of result.removes) clearStatusEffect(key)
    setPotionLog([result.log, ...result.notes].join(' — '))
  }
  // Casts the spell prepared in a slot. Dice are rolled here, once, not inside a state updater.
  const castFromSlot = (spellLevel: number, index: number, choice: CastChoice): string => {
    const slot = slotsByLevel(character.spellPrep, slotsPerDay)[spellLevel - 1]?.[index]
    const spell = slot?.key ? findSpell(slot.key) : undefined
    if (!slot || !spell || slot.used) return 'There is no ready spell in that slot.'
    const hpText = character.currentHp.trim()
    const result = castSpell(spell, {
      reversed: choice.reversed,
      onSelf: choice.onSelf,
      casterLevel: level,
      hero: {
        currentHp: /^-?\d+$/.test(hpText) ? Number(hpText) : null,
        maxHp: maxHp === '' ? null : Number(maxHp),
        scores: character.scores,
        rollBonuses: heroRollBonuses,
      },
    })
    if (!result.ok) return result.error
    setCharacter((c) => ({
      ...c,
      spellPrep: markSpellCast(c.spellPrep, slotsPerDay, spellLevel, index),
      currentHp: result.healing ? String(result.healing.to) : c.currentHp,
    }))
    for (const s of result.statuses) {
      addStatusEffect(s.key, 'spell', { origin: result.form.name, duration: s.duration, casterLevel: s.casterLevel ?? level })
    }
    for (const key of result.removes) clearStatusEffect(key)
    return [result.log, ...result.notes].join(' — ')
  }
  // Scrolls: a Magic User pays to copy the spell into the spellbook; the scroll is destroyed.
  const learnScroll = (id: string) =>
    setCharacter((c) => {
      const owned = c.scrolls.find((o) => o.id === id)
      const spell = owned && scrollSpell(owned.key)
      if (!spell) return c
      const problem = learnScrollProblem(spell, {
        cls: findClass(c.characterClass),
        level: levelForXp(c.xp),
        spellbook: c.spellbook,
        moneyCp: c.moneyCp,
      })
      if (problem) return c
      return {
        ...c,
        moneyCp: c.moneyCp - LEARN_SPELL_COST_CP,
        spellbook: [...c.spellbook, spell.key],
        scrolls: c.scrolls.filter((o) => o.id !== id),
      }
    })
  const dropScroll = (id: string) =>
    setCharacter((c) => ({ ...c, scrolls: c.scrolls.filter((o) => o.id !== id) }))
  const addFoundScroll = (key: string) =>
    setCharacter((c) => ({ ...c, scrolls: [...c.scrolls, { id: crypto.randomUUID(), key }] }))
  const dropPotion = (id: string) =>
    setCharacter((c) => ({ ...c, potions: c.potions.filter((p) => p.id !== id) }))
  const dropGear = (id: string) =>
    setCharacter((c) => ({ ...c, ownedGear: c.ownedGear.filter((g) => g.id !== id) }))
  const stopService = (id: string) =>
    setCharacter((c) => ({ ...c, services: c.services.filter((a) => a.id !== id) }))
  // Paid per day: active continuous services + hired specialists. (Not deducted automatically yet.)
  // Overworld travel speed, like AC: slowest mount = base, navigation gear adds stacking bonuses.
  const speed = travelSpeed(character.ownedGear)
  const maintenanceCp = maintenanceFeeCp(character.services, character.specialists)

  const computedLine = (id: string, label: string, value: string, title?: string) => (
    <div className="cs-line">
      <label htmlFor={id}>{label}:</label>
      <output id={id} className="cs-computed" title={title}>
        {value}
      </output>
    </div>
  )

  const toggleModSystem = () =>
    setModSystem((s) => (s === 'scarletHeroes' ? 'basicFantasy' : 'scarletHeroes'))

  const textInput = (field: TextField, label: string, id = `cs-${field}`) => (
    <div className="cs-line">
      <label htmlFor={id}>{label}:</label>
      <input
        id={id}
        type="text"
        value={character[field]}
        onChange={(e) => setField(field, e.target.value)}
      />
    </div>
  )

  return (
    <form key={gameId} className="character-sheet" onSubmit={(e) => e.preventDefault()}>
      <header className="cs-banner">
        <input
          aria-label="Character name"
          placeholder="Character Name"
          value={character.name}
          onChange={(e) => setField('name', e.target.value)}
        />
        <button type="button" className="cs-create" onClick={() => setCreatorOpen(true)}>
          Create character
        </button>
      </header>
      {saveStatus === 'error' && (
        <p className="cs-save-error" role="alert">
          Couldn't save: changes are not being stored (browser storage may be full or blocked).
        </p>
      )}

      <StatusEffects />
      <AdventureBar
        heroLevel={level}
        onComplete={() => {
          setXpDraft(null)
          setCharacter((c) => ({ ...c, xp: xpAfterAdventure(c.xp) }))
        }}
      />

      <div className="cs-top">
        <section className="cs-abilities">
          <table>
            <thead>
              <tr>
                <th />
                <th>Score</th>
                <th>
                  <button
                    type="button"
                    className="cs-mod-toggle"
                    onClick={toggleModSystem}
                    title="Switch modifier table"
                    aria-label={`Modifier table: ${MODIFIER_SYSTEM_LABELS[modSystem]}. Click to switch.`}
                  >
                    Mod
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {ABILITIES.map((ability) => {
                const score = character.scores[ability]
                return (
                  <tr key={ability}>
                    <th scope="row">
                      <label htmlFor={`cs-score-${ability}`}>{ABILITY_LABELS[ability]}:</label>
                    </th>
                    <td>
                      <input
                        id={`cs-score-${ability}`}
                        type="number"
                        min={3}
                        max={18}
                        value={score ?? ''}
                        onChange={(e) => setScore(ability, e.target.value)}
                      />
                    </td>
                    <td>
                      <output htmlFor={`cs-score-${ability}`} className="cs-mod">
                        {formatModifier(getAbilityModifier(score, modSystem))}
                      </output>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className="cs-mod-system">
            Mods: <strong>{MODIFIER_SYSTEM_LABELS[modSystem]}</strong>
          </p>

          <div className="cs-stats">
            <div className="cs-line">
              <label htmlFor="cs-currentHp">HP:</label>
              <div className="cs-hp">
                <input
                  id="cs-currentHp"
                  type="text"
                  inputMode="numeric"
                  aria-label="Current HP"
                  value={character.currentHp}
                  onChange={(e) => setField('currentHp', e.target.value)}
                />
                <span aria-hidden="true">/</span>
                <output className="cs-computed" aria-label="Max HP">
                  {maxHp}
                </output>
                {effects.tempHitDice.amount > 0 && (
                  <span
                    className="cs-temp-hd"
                    title={`Temporary hit dice from ${effects.tempHitDice.source}: damage comes off them first`}
                  >
                    +{effects.tempHitDice.amount} temp HD
                  </span>
                )}
              </div>
            </div>
            {computedLine('cs-armorClass', 'Armor Class', String(ac.total), acTitle)}
            {computedLine('cs-attackBonus', 'Attack Bonus', attackBonus, attackTitle)}
            {computedLine('cs-frayDie', 'Fray Die', frayDie)}
          </div>
        </section>

        <section className="cs-box cs-gear">
          <div className="cs-box-header">
            <label className="cs-box-title" htmlFor="cs-gear">
              Gear
            </label>
            <button
              type="button"
              className="cs-shop-button"
              aria-haspopup="dialog"
              onClick={() => setShopOpen(true)}
            >
              Shop
            </button>
          </div>
          <div className="cs-line">
            <label htmlFor="cs-capacity">Capacity:</label>
            <output
              id="cs-capacity"
              className={`cs-computed${remainingCapacityLb < 0 ? ' cs-overspent' : ''}`}
              title={
                remainingCapacityLb < 0
                  ? `Over capacity by ${-remainingCapacityLb} lb`
                  : `Carrying ${carriedLb} lb of weapons, armor, gear and coins (${coinWeightLb(character.moneyCp)} lb; 50 coins = 1 lb). Remaining / total`
              }
            >
              {remainingCapacityLb} / {capacityLb} lb
            </output>
          </div>
          <ArmorList
            armors={character.armors}
            restrictionFor={(a) => armorRestriction(selectedClass, a)}
            heroClass={heroClass}
            onEquip={setArmorEquipped}
            onRemove={removeArmor}
          />
          <div className="cs-line">
            <label htmlFor="cs-travel-speed">Travel speed:</label>
            <output
              id="cs-travel-speed"
              className="cs-computed"
              title={`${speed.base}% from your slowest mount (you escort your wagon) + ${speed.bonus}% navigation bonus`}
            >
              +{speed.total}%
            </output>
          </div>
          <div className="cs-line">
            <label htmlFor="cs-maintenance">Maintenance:</label>
            <output
              id="cs-maintenance"
              className="cs-computed"
              title="Paid per day: active continuous services plus hired specialists' wages"
            >
              {formatMoney(maintenanceCp)} / day
            </output>
          </div>
          <HirelingList hired={character.specialists} onDismiss={dismissSpecialist} />
          <ServiceList services={character.services} onStop={stopService} />
          <OwnedGearList owned={character.ownedGear} onDrop={dropGear} />
          <PotionList
            potions={character.potions}
            onDrink={drink}
            onDrop={dropPotion}
            lastResult={potionLog}
          />
          <ScrollList
            scrolls={character.scrolls}
            cls={selectedClass}
            level={level}
            spellbook={character.spellbook}
            moneyCp={character.moneyCp}
            onLearn={learnScroll}
            onDrop={dropScroll}
            onFound={addFoundScroll}
          />
          <textarea
            id="cs-gear"
            value={character.gear}
            onChange={(e) => setField('gear', e.target.value)}
          />
        </section>

        <section className="cs-identity">
          <div className="cs-line">
            <label htmlFor="cs-characterClass">Class:</label>
            <select
              id="cs-characterClass"
              value={character.characterClass}
              onChange={(e) => setCharacterClass(e.target.value)}
            >
              <option value="">— Select —</option>
              {CLASSES.map((c) => (
                <option key={c.class_name} value={c.class_name}>
                  {c.class_name}
                </option>
              ))}
            </select>
          </div>
          {textInput('race', 'Race')}
          <div className="cs-line">
            <label htmlFor="cs-level">Level:</label>
            <div className="cs-level-control">
              <input
                id="cs-level"
                type="number"
                min={MIN_LEVEL}
                max={MAX_LEVEL}
                value={level}
                title="Calculated from XP. Changing it sets XP to that level's requirement."
                onChange={(e) => setLevel(Number(e.target.value))}
              />
              <div className="cs-stepper">
                <button
                  type="button"
                  aria-label="Increase level"
                  disabled={level >= MAX_LEVEL}
                  onClick={() => setLevel(level + 1)}
                >
                  ▲
                </button>
                <button
                  type="button"
                  aria-label="Decrease level"
                  disabled={level <= MIN_LEVEL}
                  onClick={() => setLevel(level - 1)}
                >
                  ▼
                </button>
              </div>
            </div>
          </div>
          <div className="cs-line">
            <label htmlFor="cs-xp">XP:</label>
            <div className="cs-xp">
              <input
                id="cs-xp"
                type="text"
                inputMode="numeric"
                value={xpDraft ?? String(character.xp)}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setXpDraft(e.target.value)}
                onBlur={commitXpDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    e.currentTarget.blur()
                  } else if (e.key === 'Escape') {
                    setXpDraft(null)
                  }
                }}
              />
              <span className="cs-xp-next">
                {nextLevelXp === null ? 'max level' : `next: ${nextLevelXp}`}
              </span>
            </div>
          </div>

          <section className="cs-box cs-traits">
            <label className="cs-box-title" htmlFor="cs-traits">
              Traits and Abilities
            </label>
            <div className="cs-line">
              <label htmlFor="cs-traitPoints">Trait Points:</label>
              <output
                id="cs-traitPoints"
                className={`cs-computed${remainingTraitPoints < 0 ? ' cs-overspent' : ''}`}
                title={
                  remainingTraitPoints < 0
                    ? 'More trait points spent than this class allows'
                    : 'Remaining / total'
                }
              >
                {remainingTraitPoints} / {traitPoints}
              </output>
            </div>
            <TraitList
              taken={character.takenTraits}
              remainingPoints={remainingTraitPoints}
              maxLevel={character.maxTraitLevel}
              className={selectedClass?.class_name}
              onChange={changeTraits}
              onMaxLevelChange={(maxTraitLevel) => setCharacter((c) => ({ ...c, maxTraitLevel }))}
            />
            {traitLog && (
              <p className="cs-trait-log" role="status">
                {traitLog}
              </p>
            )}
            {selectedClass && selectedClass.special.length > 0 && (
              <ul className="cs-specials" aria-label="Class special abilities">
                {selectedClass.special.map((s) => (
                  <li key={s}>{formatSpecial(s)}</li>
                ))}
              </ul>
            )}
            <textarea
              id="cs-traits"
              value={character.traits}
              onChange={(e) => setField('traits', e.target.value)}
            />
          </section>
        </section>
      </div>

      <div className="cs-middle">
        <section className="cs-box cs-treasure">
          <label className="cs-box-title" htmlFor="cs-treasure">
            Treasure
          </label>

          <MoneyField
            moneyCp={character.moneyCp}
            onChange={(moneyCp) => setCharacter((c) => ({ ...c, moneyCp }))}
          />

          <textarea
            id="cs-treasure"
            value={character.treasure}
            onChange={(e) => setField('treasure', e.target.value)}
          />
        </section>

        <section className="cs-box cs-weapons">
          <table>
            <thead>
              <tr>
                <th>Weapon</th>
                <th>Atk</th>
                <th>Dmg</th>
                <th>Wt</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {character.weapons.map((w, i) => (
                <tr key={i}>
                  <td className="cs-weapon-name-cell">
                    <WeaponInfoMark itemKey={w.itemKey} heroClass={heroClass} />
                    <input
                      aria-label={`Weapon ${i + 1} name`}
                      value={w.name}
                      onChange={(e) => updateWeapon(i, { name: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Weapon ${i + 1} attack`}
                      value={w.atk}
                      onChange={(e) => updateWeapon(i, { atk: e.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`Weapon ${i + 1} damage`}
                      value={w.dmg}
                      onChange={(e) => updateWeapon(i, { dmg: e.target.value })}
                    />
                    {(() => {
                      // The row keeps the weapon's own damage; the class cap is shown, not stored.
                      // Shop weapons: cap the dice, then add the enchantment (see weaponDamage).
                      const shopWeapon = w.itemKey ? findWeapon(w.itemKey) : undefined
                      const { damage, capped } = shopWeapon
                        ? weaponDamage(
                            shopWeapon.damage,
                            shopWeapon.enchantment,
                            heroClass?.max_weapon_damage,
                          )
                        : capWeaponDamage(w.dmg, heroClass?.max_weapon_damage)
                      // Melee weapons (also when thrown) get melee-damage effects, e.g. giant strength.
                      const effectDamage =
                        shopWeapon?.category === 'melee' ? effects.meleeDamage.amount : 0
                      if (!capped && !effectDamage) return null
                      const dealt = addDamageBonus(damage, effectDamage)
                      const why = [
                        capped &&
                          `your class (${heroClass?.class_name}) deals at most ${heroClass?.max_weapon_damage} with weapon dice`,
                        effectDamage && `+${effectDamage} damage from ${effects.meleeDamage.source}`,
                      ]
                        .filter(Boolean)
                        .join('; ')
                      return (
                        <span
                          className={capped ? 'cs-dmg-capped' : 'cs-dmg-boosted'}
                          title={why.charAt(0).toUpperCase() + why.slice(1)}
                        >
                          deals {dealt}
                        </span>
                      )
                    })()}
                  </td>
                  <td>
                    <input
                      aria-label={`Weapon ${i + 1} weight (lb)`}
                      inputMode="decimal"
                      value={w.weight}
                      onChange={(e) => updateWeapon(i, { weight: e.target.value })}
                    />
                  </td>
                  <td>
                    <button
                      type="button"
                      className="cs-remove"
                      aria-label={`Remove weapon ${i + 1}`}
                      onClick={() =>
                        setCharacter((c) => ({
                          ...c,
                          weapons: c.weapons.filter((_, j) => j !== i),
                        }))
                      }
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            type="button"
            className="cs-add"
            onClick={() => setCharacter((c) => ({ ...c, weapons: [...c.weapons, emptyWeapon()] }))}
          >
            + Weapon
          </button>
        </section>
      </div>

      <SpellPanel
        cls={selectedClass}
        level={level}
        slotsPerDay={slotsPerDay}
        prep={character.spellPrep}
        spellbook={character.spellbook}
        onChange={(spellPrep) => setCharacter((c) => ({ ...c, spellPrep }))}
        onCast={castFromSlot}
      />
      <CharacterCreator
        open={creatorOpen}
        onClose={() => setCreatorOpen(false)}
        modSystem={modSystem}
        onCreate={createCharacter}
      />
      <ShopMenu
        open={shopOpen}
        onClose={() => setShopOpen(false)}
        moneyCp={character.moneyCp}
        onBuyWeapon={buyWeapon}
        onBuyArmor={buyArmor}
        onHireSpecialist={hireSpecialist}
        hiredSpecialists={character.specialists}
        onBuyService={buyService}
        onBuyGear={buyGear}
        onBuyPotion={buyPotion}
        heroClass={heroClass}
      />
    </form>
  )
}
