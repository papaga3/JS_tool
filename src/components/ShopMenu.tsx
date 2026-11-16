import ItemIcon from './ItemIcon'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { formatMoney } from '../rules/money'
import {
  allWeaponTypes,
  allWeapons,
  describeRange,
  enchantedDamage,
  weaponAttackBonus,
  type ResolvedWeapon,
} from '../rules/weapons'
import { allArmorTypes, allArmors, armorSlot, type ResolvedArmor } from '../rules/armor'
import { formatModifier } from '../rules/abilityModifiers'
import {
  EMPTY_QUERY,
  paginate,
  queryItems,
  type ItemQuery,
  type ItemSortKey,
} from '../rules/shopQuery'
import { classRestriction, type ClassDefinition } from '../rules/classes'
import { weaponDamage } from '../rules/damage'
import {
  armorInfo,
  gearInfo,
  potionInfo,
  serviceInfo,
  specialistInfo,
  weaponInfo,
} from '../rules/itemInfo'
import { shopPotions, type ResolvedPotion } from '../rules/potions'
import { allFood, type FoodItem } from '../rules/food'
import { scrollCostCp, sellPrice, sellRate, stockBuys, stockHasGear, stockHasService, type SellableItem, type ShopStock } from '../rules/shopStock'
import { scrollLevel, scrollName, scrollSpells } from '../rules/scrolls'
import type { ResolvedSpell } from '../rules/spells'
import { GEAR_TYPES, GEAR_TYPE_OPTIONS, allGear, type ResolvedGear } from '../rules/gear'
import {
  allSpecialists,
  describeSpecialist,
  specialistRollNames,
  type HiredSpecialist,
  type SpecialistDefinition,
} from '../rules/specialists'
import { findRoll } from '../rules/rolls'
import { generateRetainers, type RetainerCandidate } from '../rules/retainers'
import RetainerMenu from './RetainerMenu'
import {
  SERVICE_TYPES,
  SERVICE_TYPE_LABELS,
  allServices,
  type ServiceDefinition,
  type ServiceTier,
} from '../rules/services'
import { useItemInfo } from './itemInfo/ItemInfoContext'
import './ShopMenu.css'

const TABS = [
  { key: 'food', label: 'Food' },
  { key: 'weapons', label: 'Weapons' },
  { key: 'armors', label: 'Armors' },
  { key: 'potions', label: 'Potions' },
  { key: 'scrolls', label: 'Scrolls' },
  { key: 'hirelings', label: 'Hirelings' },
  { key: 'services', label: 'Services' },
  { key: 'gear', label: 'Gear and Other Commodities' },
  { key: 'sell', label: 'Sell' },
] as const
type TabKey = (typeof TABS)[number]['key']

/** Specialists as shop items: searchable by name or by the rolls they help with; cost = daily wage. */
const toSpecialistItems = (list: readonly SpecialistDefinition[]) =>
  list.map((sp) => ({
    ...sp,
    type: '',
    typeName: specialistRollNames(sp).join(', '),
    weight: 0,
    cost: sp.cost_per_day,
  }))
/**
 * One shop row per service cost tier (e.g. spell casting: minor / major), so tiers can be
 * searched and sorted by cost. `type` is the service type, for the filter.
 */
const toServiceRows = (list: readonly ServiceDefinition[]) =>
  list.flatMap((service) =>
    service.tiers.map((tier) => ({
      key: `${service.key}:${tier.key}`,
      service,
      tier,
      name: service.name,
      type: service.type,
      typeName: `${SERVICE_TYPE_LABELS[service.type]} ${service.tiers.length > 1 ? tier.label : ''}`,
      weight: 0,
      cost: tier.cost,
    })),
  )
const SERVICE_TYPE_OPTIONS = SERVICE_TYPES.map((key) => ({ key, name: SERVICE_TYPE_LABELS[key] }))

/** Every roll some specialist helps with, for the filter dropdown. */
const helpedRolls = (list: readonly SpecialistDefinition[]) =>
  [...new Set(list.flatMap((sp) => sp.roll_type))]
    .map((key) => ({ key, name: findRoll(key)?.name ?? key }))
    .sort((a, b) => a.name.localeCompare(b.name))

type Props = {
  open: boolean
  onClose: () => void
  /** Player's money in copper pieces. */
  moneyCp: number
  /** Infinite wealth (the Endless treasure): everything is affordable and nothing is charged. */
  endlessWealth?: boolean
  onBuyWeapon: (weapon: ResolvedWeapon) => void
  onBuyArmor: (armor: ResolvedArmor) => void
  /** Hiring pays the first day's wage. */
  onHireSpecialist: (specialist: SpecialistDefinition) => void
  hiredSpecialists: readonly HiredSpecialist[]
  /** One-time: pays the tier's cost. Continuous: pays the first day and starts the service. */
  onBuyService: (service: ServiceDefinition, tier: ServiceTier) => void
  onBuyGear: (gear: ResolvedGear) => void
  onBuyPotion: (potion: ResolvedPotion & { cost: number }) => void
  /** Buys `count` of a food item (pays count × cost). */
  onBuyFood: (food: FoodItem, count: number) => void
  /** What this place sells and buys (the hex the hero is in). */
  stock: ShopStock
  /** Spell keys whose scrolls shops may sell (the world's sellable spells). */
  sellableSpells: readonly string[]
  onBuyScroll: (spell: ResolvedSpell, cost: number) => void
  /** The hero's items that could be sold (`cost` = the item's shop cost in cp). */
  sellables: readonly SellableItem[]
  /** Sells an item for `price` cp. */
  onSell: (item: SellableItem, price: number) => void
  /** The hero's charisma modifier (selling price). */
  chaMod: number
  /** The hero's class; items it can't equip can't be bought. Undefined = no restrictions. */
  heroClass: ClassDefinition | undefined
}

export default function ShopMenu({
  open,
  onClose,
  moneyCp,
  endlessWealth = false,
  onBuyWeapon,
  onBuyArmor,
  onHireSpecialist,
  hiredSpecialists,
  onBuyService,
  onBuyGear,
  onBuyPotion,
  onBuyFood,
  stock,
  sellableSpells,
  onBuyScroll,
  sellables,
  onSell,
  chaMod,
  heroClass,
}: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const bindItemInfo = useItemInfo()
  const visibleTabs = TABS.filter((t) => (stock.tabs as readonly string[]).includes(t.key))
  const [chosenTab, setTab] = useState<TabKey>('food')
  const tab: TabKey = visibleTabs.some((t) => t.key === chosenTab) ? chosenTab : (visibleTabs[0]?.key ?? 'food')
  const [status, setStatus] = useState('')
  // Each tab keeps its own search / type filter / sort.
  const [queries, setQueries] = useState<Partial<Record<TabKey, ItemQuery>>>({})
  const query = queries[tab] ?? EMPTY_QUERY
  // Each tab also keeps its own page (1-based). A new search, filter or sort goes back to page 1.
  const [pages, setPages] = useState<Partial<Record<TabKey, number>>>({})
  const setQuery = (patch: Partial<ItemQuery>) => {
    setQueries((q) => ({ ...q, [tab]: { ...(q[tab] ?? EMPTY_QUERY), ...patch } }))
    setPages((p) => ({ ...p, [tab]: 1 }))
  }
  const panelRef = useRef<HTMLDivElement>(null)
  const goToPage = (page: number) => {
    setPages((p) => ({ ...p, [tab]: page }))
    panelRef.current?.scrollTo({ top: 0 })
  }

  // Derived from the item catalog; rebuilt only if the catalog's list changes (it doesn't after startup).
  const specialistList = allSpecialists()
  const specialistItems = useMemo(() => toSpecialistItems(specialistList), [specialistList])
  const serviceList = allServices()
  const serviceRows = useMemo(() => toServiceRows(serviceList), [serviceList])
  const helpedRollOptions = useMemo(() => helpedRolls(specialistList), [specialistList])

  const [retainerMenuOpen, setRetainerMenuOpen] = useState(false)
  const [retainerCandidates, setRetainerCandidates] = useState<RetainerCandidate[]>([])
  const seekRetainers = () => {
    setRetainerCandidates(generateRetainers())
    setRetainerMenuOpen(true)
  }

  // Sync the native <dialog> with the `open` prop (showModal gives focus trapping and Esc).
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  const cycleSort = (key: ItemSortKey) =>
    setQuery({
      sort:
        query.sort?.key !== key
          ? { key, direction: 'asc' }
          : query.sort.direction === 'asc'
            ? { key, direction: 'desc' }
            : null,
    })

  const sortHeader = (key: ItemSortKey, label: string) => {
    const active = query.sort?.key === key ? query.sort.direction : null
    return (
      <th aria-sort={active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none'}>
        <button type="button" className="shop-sort" onClick={() => cycleSort(key)}>
          {label}
          <span aria-hidden="true" className="shop-sort-arrow">
            {active === 'asc' ? '▲' : active === 'desc' ? '▼' : '↕'}
          </span>
        </button>
      </th>
    )
  }

  /** `restriction` = why the hero's class can't use the item (blocks buying), or null. */
  const buyButton = (
    name: string,
    cost: number,
    restriction: string | null,
    onBuy: () => void,
    verb = 'Buy',
    pastVerb = 'Bought',
  ) => {
    const affordable = endlessWealth || cost <= moneyCp
    const reason = restriction ?? (affordable ? null : 'Not enough money')
    if (restriction) {
      return (
        <span className="shop-restricted" title={restriction}>
          Can't use
        </span>
      )
    }
    return (
      <button
        type="button"
        className="shop-buy"
        disabled={!affordable}
        title={reason ?? undefined}
        aria-label={`${verb} ${name} for ${formatMoney(cost)}`}
        onClick={() => {
          if (!affordable || restriction) return
          onBuy()
          setStatus(`${pastVerb} ${name} for ${formatMoney(cost)}.`)
        }}
      >
        {verb}
      </button>
    )
  }

  /** Item rows show an info window (hover / right-click); restricted ones are greyed out. */
  const rowClass = (restriction: string | null) =>
    restriction ? 'has-item-info shop-row-restricted' : 'has-item-info'

  /** Weapon damage after the hero's class cap, e.g. a Magic User sees ~~1d8~~ 1d4. */
  const damageCell = (w: ResolvedWeapon) => {
    const own = enchantedDamage(w)
    const { damage: dealt, capped } = weaponDamage(w.damage, w.enchantment, heroClass?.max_weapon_damage)
    if (!capped) return own
    return (
      <span
        title={`Your class (${heroClass?.class_name}) deals at most ${heroClass?.max_weapon_damage} with weapon dice`}
      >
        <s className="shop-dmg-base">{own}</s> {dealt}
      </span>
    )
  }

  /** Search box + type filter + result count, shared by the item tabs. */
  const controls = (
    noun: string,
    types: readonly { key: string; name: string }[],
    shown: number,
    total: number,
    allLabel = 'All types',
    filterLabel = `Filter ${noun} by type`,
  ) => (
    <div className="shop-controls">
      <input
        type="search"
        className="shop-search"
        placeholder={`Search ${noun}…`}
        aria-label={`Search ${noun}`}
        value={query.search}
        onChange={(e) => setQuery({ search: e.target.value })}
      />
      <select
        aria-label={filterLabel}
        value={query.typeKey}
        onChange={(e) => setQuery({ typeKey: e.target.value })}
      >
        <option value="">{allLabel}</option>
        {types.map((t) => (
          <option key={t.key} value={t.key}>
            {t.name}
          </option>
        ))}
      </select>
      <span className="shop-count" aria-live="polite">
        {shown} of {total}
      </span>
    </div>
  )

  /** The current page of `items` as a table, with Prev/Next controls when there's more than one page. */
  const itemTable = <T,>(
    items: readonly T[],
    noun: string,
    head: ReactNode,
    renderRow: (item: T) => ReactNode,
  ) => {
    if (items.length === 0) return <p className="shop-empty">No {noun} match.</p>
    const page = paginate(items, pages[tab] ?? 1)
    return (
      <>
        <table className="shop-table">
          <thead>{head}</thead>
          <tbody>{page.items.map(renderRow)}</tbody>
        </table>
        {page.pageCount > 1 && (
          <nav className="shop-pager" aria-label={`${noun} pages`}>
            <button
              type="button"
              className="shop-buy"
              disabled={page.page === 1}
              onClick={() => goToPage(page.page - 1)}
            >
              ‹ Prev
            </button>
            <span aria-live="polite">
              Page {page.page} of {page.pageCount}{' '}
              <span className="shop-pager-range">
                ({page.first}–{page.last} of {page.total})
              </span>
            </span>
            <button
              type="button"
              className="shop-buy"
              disabled={page.page === page.pageCount}
              onClick={() => goToPage(page.page + 1)}
            >
              Next ›
            </button>
          </nav>
        )}
      </>
    )
  }

  const renderWeapons = () => {
    const shopWeapons = allWeapons().filter((w) => stock.maxItemCp === null || w.cost <= stock.maxItemCp)
    const weapons = queryItems(shopWeapons, query)
    return (
      <>
        {controls('weapons', allWeaponTypes(), weapons.length, shopWeapons.length)}
        {itemTable(
          weapons,
          'weapons',
          <tr>
            <th>Weapon</th>
            <th>Type</th>
            <th>Dmg</th>
            <th>Atk</th>
            {sortHeader('weight', 'Weight')}
            <th>Range</th>
            {sortHeader('cost', 'Cost')}
            <th />
          </tr>,
          (w) => (
            <tr
              key={w.key}
              {...bindItemInfo(weaponInfo(w, heroClass))}
              className={rowClass(classRestriction(heroClass, 'weapon', w.type, w.typeName))}
            >
              <td className="shop-name">
                <ItemIcon category="weapons" itemKey={w.key} />
                {w.name}
                {w.special.length > 0 && (
                  <span className="shop-special"> ({w.special.join(', ')})</span>
                )}
              </td>
              <td>{w.typeName}</td>
              <td>{damageCell(w)}</td>
              <td>{formatModifier(weaponAttackBonus(w))}</td>
              <td>{w.weight} lb</td>
              <td>{describeRange(w)}</td>
              <td className="shop-cost">{formatMoney(w.cost)}</td>
              <td>
                {buyButton(
                  w.name,
                  w.cost,
                  classRestriction(heroClass, 'weapon', w.type, w.typeName),
                  () => onBuyWeapon(w),
                )}
              </td>
            </tr>
          ),
        )}
      </>
    )
  }

  const renderArmors = () => {
    const shopArmors = allArmors().filter((a) => stock.maxItemCp === null || a.cost <= stock.maxItemCp)
    const armors = queryItems(shopArmors, query)
    return (
      <>
        {controls('armors', allArmorTypes(), armors.length, shopArmors.length)}
        {itemTable(
          armors,
          'armors',
          <tr>
            <th>Armor</th>
            <th>Type</th>
            <th>AC</th>
            <th>Bonus</th>
            <th title="Whether your DEX modifier applies while wearing it">DEX</th>
            {sortHeader('weight', 'Weight')}
            {sortHeader('cost', 'Cost')}
            <th />
          </tr>,
          (a) => (
            <tr
              key={a.key}
              {...bindItemInfo(armorInfo(a, heroClass))}
              className={rowClass(classRestriction(heroClass, 'armor', a.type, a.typeName))}
            >
              <td className="shop-name">
                <ItemIcon category="armors" itemKey={a.key} />
                {a.name}
              </td>
              <td>{a.typeName}</td>
              <td>{armorSlot(a) === 'body' ? a.AC : '—'}</td>
              <td>{a.bonus_AC ? formatModifier(a.bonus_AC) : '—'}</td>
              <td>{armorSlot(a) === 'shield' ? '—' : a.applyDexBonus ? 'Yes' : 'No'}</td>
              <td>{a.weight} lb</td>
              <td className="shop-cost">{formatMoney(a.cost)}</td>
              <td>
                {buyButton(
                  a.name,
                  a.cost,
                  classRestriction(heroClass, 'armor', a.type, a.typeName),
                  () => onBuyArmor(a),
                )}
              </td>
            </tr>
          ),
        )}
      </>
    )
  }

  const renderHirelings = () => {
    const specialists = queryItems(specialistItems, { ...query, typeKey: '' }).filter(
      (sp) => !query.typeKey || sp.roll_type.includes(query.typeKey),
    )
    const hiredCounts = new Map<string, number>()
    for (const h of hiredSpecialists) hiredCounts.set(h.key, (hiredCounts.get(h.key) ?? 0) + 1)
    const hiredCount = (key: string) => hiredCounts.get(key) ?? 0
    return (
      <>
        <section className="shop-section">
          <h3>Retainers</h3>
          <p className="shop-section-text">
            Adventuring companions who will follow you into danger.
          </p>
          <button
            type="button"
            className="shop-buy"
            aria-haspopup="dialog"
            onClick={seekRetainers}
          >
            Seek retainers
          </button>
        </section>
        <section className="shop-section">
          <h3>Specialists</h3>
          <p className="shop-section-text">
            Hired by the day; they stay out of danger. Hiring pays the first day's wage.
          </p>
          {controls(
            'specialists',
            helpedRollOptions,
            specialists.length,
            specialistItems.length,
            'Helps with any roll',
            'Filter specialists by the roll they help with',
          )}
          {itemTable(
            specialists,
            'specialists',
            <tr>
              <th>Specialist</th>
              <th>Benefit</th>
              <th>Hired</th>
              {sortHeader('cost', 'Wage / day')}
              <th />
            </tr>,
            (sp) => (
              <tr key={sp.key} {...bindItemInfo(specialistInfo(sp))} className={rowClass(null)}>
                <td className="shop-name">
                  <ItemIcon category="specialists" itemKey={sp.key} />
                  {sp.name}
                </td>
                <td className="shop-benefit">{describeSpecialist(sp) || '—'}</td>
                <td>{hiredCount(sp.key) || '—'}</td>
                <td className="shop-cost">{formatMoney(sp.cost_per_day)}</td>
                <td>
                  {buyButton(
                    sp.name,
                    sp.cost_per_day,
                    null,
                    () => onHireSpecialist(sp),
                    'Hire',
                    'Hired',
                  )}
                </td>
              </tr>
            ),
          )}
        </section>
      </>
    )
  }

  const renderServices = () => {
    const rows = queryItems(serviceRows.filter((r) => stockHasService(stock, r.service)), query)
    return (
      <>
        <p className="shop-section-text">
          Buying a service only takes the money; the DM decides what happens. Continuous services are
          paid per day: buying pays the first day and adds it to your maintenance fee.
        </p>
        {controls('services', SERVICE_TYPE_OPTIONS, rows.length, serviceRows.length)}
        {itemTable(
          rows,
          'services',
          <tr>
            <th>Service</th>
            <th>Tier</th>
            <th>Type</th>
            {sortHeader('cost', 'Cost')}
            <th />
          </tr>,
          (r) => (
            <tr key={r.key} {...bindItemInfo(serviceInfo(r.service, r.tier))} className={rowClass(null)}>
              <td className="shop-name">
                <ItemIcon category="services" itemKey={r.service.key} />
                {r.name}
              </td>
              <td className="shop-name">{r.service.tiers.length > 1 ? r.tier.label : '—'}</td>
              <td>{SERVICE_TYPE_LABELS[r.service.type]}</td>
              <td className="shop-cost">
                {formatMoney(r.cost)}
                {r.service.type === 'continuous' ? ' / day' : ''}
              </td>
              <td>
                {buyButton(
                  r.service.tiers.length > 1 ? `${r.name} (${r.tier.label})` : r.name,
                  r.cost,
                  null,
                  () => onBuyService(r.service, r.tier),
                  r.service.type === 'continuous' ? 'Start' : 'Buy',
                  r.service.type === 'continuous' ? 'Started' : 'Bought',
                )}
              </td>
            </tr>
          ),
        )}
      </>
    )
  }

  const renderPotions = () => {
    const list = shopPotions()
    const rows = queryItems(list, query)
    return (
      <>
        <div className="shop-controls">
          <input
            type="search"
            className="shop-search"
            placeholder="Search potions…"
            aria-label="Search potions"
            value={query.search}
            onChange={(e) => setQuery({ search: e.target.value })}
          />
          <span className="shop-count" aria-live="polite">
            {rows.length} of {list.length}
          </span>
        </div>
        {itemTable(
          rows,
          'potions',
          <tr>
            <th>Potion</th>
            <th>Effect</th>
            {sortHeader('weight', 'Weight')}
            {sortHeader('cost', 'Cost')}
            <th />
          </tr>,
          (p) => (
            <tr key={p.key} {...bindItemInfo(potionInfo(p))} className={rowClass(null)}>
              <td className="shop-name">
                <ItemIcon category="potions" itemKey={p.key} />
                {p.name}
              </td>
              <td className="shop-benefit">
                {p.effects.map((e) => e.description ?? e.name).join(' ')}
              </td>
              <td>{p.weight} lb</td>
              <td className="shop-cost">{formatMoney(p.cost)}</td>
              <td>{buyButton(p.name, p.cost, null, () => onBuyPotion(p))}</td>
            </tr>
          ),
        )}
      </>
    )
  }

  // Spell scrolls: only the world's sellable spells, up to the place's level (town 3, metropolis all).
  const renderScrolls = () => {
    const list = scrollSpells()
      .filter((sp) => sellableSpells.includes(sp.key) && scrollLevel(sp) <= stock.scrollMaxLevel)
      .sort((a, b) => scrollLevel(a) - scrollLevel(b) || a.name.localeCompare(b.name))
    if (!list.length) return <p className="shop-empty">No scrolls for sale here.</p>
    return (
      <table className="shop-table">
        <thead>
          <tr>
            <th>Scroll</th>
            <th>Level</th>
            <th>Cost</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {list.map((sp) => {
            const cost = scrollCostCp(scrollLevel(sp))
            return (
              <tr key={sp.key}>
                <td className="shop-name">{scrollName(sp)}</td>
                <td>{scrollLevel(sp)}</td>
                <td className="shop-cost">{formatMoney(cost)}</td>
                <td>{buyButton(scrollName(sp), cost, null, () => onBuyScroll(sp, cost))}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    )
  }

  // Selling: 0.6 × (1 + 0.1 × CHA mod) of the cost, at least 0.4; potions and magic items in towns only.
  const renderSell = () => {
    if (!sellables.length) return <p className="shop-empty">You have nothing to sell.</p>
    return (
      <>
        <p className="shop-section-text">
          They pay {Math.round(sellRate(chaMod) * 100)}% of an item's cost
          {stock.buys === 'mundane' ? '; no potions or magic items here (only towns buy those)' : ''}. Valuables
          (gems, jewelry, clothing, furniture, art) fetch 25–60% of their worth, by your Charisma.
        </p>
        <table className="shop-table">
          <thead>
            <tr>
              <th>Item</th>
              <th>Kind</th>
              <th>Price</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sellables.map((it) => {
              const price = it.price ?? sellPrice(it.cost, chaMod)
              const ok = stockBuys(stock, it.magic)
              return (
                <tr key={it.id}>
                  <td className="shop-name">{it.name}</td>
                  <td>{it.kind}</td>
                  <td className="shop-cost">{formatMoney(price)}</td>
                  <td>
                    <button
                      type="button"
                      className="shop-buy"
                      disabled={!ok}
                      title={ok ? undefined : 'Only a town or metropolis buys potions and magic items'}
                      onClick={() => {
                        onSell(it, price)
                        setStatus(`Sold ${it.name} for ${formatMoney(price)}.`)
                      }}
                    >
                      Sell
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </>
    )
  }

  // Food for world-map travel (its own tab, user: ease of access). Buy one day or a week at a time.
  const renderFood = () => (
    <table className="shop-table">
      <thead>
        <tr>
          <th>Food</th>
          <th>Days</th>
          <th>Weight</th>
          <th>Cost</th>
          <th />
          <th />
        </tr>
      </thead>
      <tbody>
        {allFood().map((f) => (
          <tr key={f.key}>
            <td className="shop-name">{f.name}</td>
            <td>{f.days}</td>
            <td>{f.weight} lb</td>
            <td className="shop-cost">{formatMoney(f.cost)}</td>
            <td>{buyButton(f.name, f.cost, null, () => onBuyFood(f, 1))}</td>
            <td>{buyButton(`7 × ${f.name}`, f.cost * 7, null, () => onBuyFood(f, 7), 'Buy 7')}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )

  const renderGear = () => {
    const gearList = allGear().filter((g) => stockHasGear(stock, g))
    const rows = queryItems(gearList, query)
    return (
      <>
        {GEAR_TYPE_OPTIONS.map((t) => (
          <p key={t.key} className="shop-section-text">
            {GEAR_TYPES[t.key].rule}
          </p>
        ))}
        {controls('gear', GEAR_TYPE_OPTIONS, rows.length, gearList.length)}
        {itemTable(
          rows,
          'gear',
          <tr>
            <th>Item</th>
            <th>Type</th>
            <th>Holds</th>
            <th>Capacity</th>
            <th title="Overworld travel speed: a mount's base speed, or a navigation item's bonus (+)">Speed</th>
            {sortHeader('weight', 'Weight')}
            {sortHeader('cost', 'Cost')}
            <th />
          </tr>,
          (g) => (
            <tr key={g.key} {...bindItemInfo(gearInfo(g))} className={rowClass(null)}>
              <td className="shop-name">
                <ItemIcon category="gear" itemKey={g.key} />
                {g.name}
              </td>
              <td>{g.typeName}</td>
              <td>{g.hold ? `${g.hold} lb` : '—'}</td>
              <td>{g.capacityBonus ? `+${g.capacityBonus} lb` : '—'}</td>
              <td>
                {g.speed !== null ? `${g.speed}%` : g.bonusSpeed ? `+${g.bonusSpeed}% bonus` : '—'}
              </td>
              <td>{g.weight} lb</td>
              <td className="shop-cost">{formatMoney(g.cost)}</td>
              <td>{buyButton(g.name, g.cost, null, () => onBuyGear(g))}</td>
            </tr>
          ),
        )}
      </>
    )
  }

  return (
    <dialog
      ref={dialogRef}
      className="shop"
      aria-labelledby="shop-title"
      onClose={(e) => {
        // React bubbles `close` from the nested retainer menu; only react to our own.
        if (e.target !== e.currentTarget) return
        setStatus('')
        onClose()
      }}
    >
      <header className="shop-header">
        <h2 id="shop-title">Shop: {stock.label}</h2>
        <span className="shop-purse">
          Your money: <strong>{endlessWealth ? '∞ (infinite wealth)' : formatMoney(moneyCp)}</strong>
        </span>
        <button type="button" className="shop-close" aria-label="Close shop" onClick={onClose}>
          ×
        </button>
      </header>

      {heroClass ? null : (
        <p className="shop-note">No class selected: class equipment limits aren't applied.</p>
      )}

      <div className="shop-tabs" role="tablist" aria-label="Shop categories">
        {visibleTabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            id={`shop-tab-${t.key}`}
            aria-selected={tab === t.key}
            aria-controls="shop-panel"
            onClick={() => {
              setTab(t.key)
              setStatus('')
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        ref={panelRef}
        className="shop-panel"
        id="shop-panel"
        role="tabpanel"
        aria-labelledby={`shop-tab-${tab}`}
      >
        {tab === 'food' ? (
          renderFood()
        ) : tab === 'weapons' ? (
          renderWeapons()
        ) : tab === 'armors' ? (
          renderArmors()
        ) : tab === 'potions' ? (
          renderPotions()
        ) : tab === 'hirelings' ? (
          renderHirelings()
        ) : tab === 'services' ? (
          renderServices()
        ) : tab === 'gear' ? (
          renderGear()
        ) : tab === 'scrolls' ? (
          renderScrolls()
        ) : tab === 'sell' ? (
          renderSell()
        ) : (
          <p className="shop-empty">No goods available yet.</p>
        )}
      </div>

      <p className="shop-status" role="status">
        {status}
      </p>
      <RetainerMenu
        open={retainerMenuOpen}
        onClose={() => setRetainerMenuOpen(false)}
        candidates={retainerCandidates}
      />
    </dialog>
  )
}
