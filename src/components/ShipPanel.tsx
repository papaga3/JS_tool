import { useState } from 'react'
import { useHeroActions } from '../game/HeroActionsContext'
import { findFood } from '../rules/food'
import { findGear } from '../rules/gear'
import { formatMoney } from '../rules/money'
import { findPotion } from '../rules/potions'
import {
  fieldRepairDay,
  fieldRepairFloor,
  fullRepair,
  holdCapacityLb,
  holdWeightLb,
  repairCrew,
  shipCondition,
} from '../rules/shipState'

/**
 * The hero's own ship (DESIGN_NOTES "Ships", "Repairs", "Ship inventory"): hull and hold, field repairs
 * (whole days, up to 90 %), a full repair in a coastal town (1,500 cp per HP, 20 HP a day), and moving things
 * between the hero and the hold while aboard or docked.
 */
export default function ShipPanel({
  aboard,
  drydock,
  passDays,
  log,
}: {
  /** On a water hex, or docked in a coastal settlement: the hold can be used. */
  aboard: boolean
  /** In a coastal town or metropolis: full repairs. */
  drydock: boolean
  /** Whole days pass in place (food, statuses). Returns log lines. */
  passDays: (days: number) => string[]
  log: (...lines: string[]) => void
}) {
  const heroActions = useHeroActions()
  const [money, setMoney] = useState('')
  const a = heroActions.current()
  const ship = a?.ship()
  if (!a || !ship) return null
  const st = ship.state
  const cond = shipCondition(st.hullDamage, ship.hullHp)
  const capacity = holdCapacityLb(ship.cargoTons, st.cargoLossPct)
  const canField = st.hullDamage > fieldRepairFloor(ship.hullHp)
  const full = fullRepair(st.hullDamage)

  const fieldRepair = () => {
    const r = fieldRepairDay(st.hullDamage, ship)
    a.updateShip(ship.gearId, (s) => ({ ...s, hullDamage: r.damage }))
    log(r.log, ...passDays(1))
  }
  const fullRepairNow = () => {
    if (!a.pay(full.costCp)) {
      log(`A full repair costs ${formatMoney(full.costCp)}.`)
      return
    }
    a.updateShip(ship.gearId, (s) => ({ ...s, hullDamage: 0 }))
    log(`The shipwrights repair the ${ship.name} in ${full.days} day${full.days === 1 ? '' : 's'} (${formatMoney(full.costCp)}).`, ...passDays(full.days))
  }
  const move = (what: Parameters<typeof a.moveCargo>[1], toShip: boolean) => log(a.moveCargo(ship.gearId, what, toShip))

  return (
    <section className="feature-here">
      <h4>Your ship: {ship.name}</h4>
      <p className="world-coords">
        Hull damage {st.hullDamage} / {ship.hullHp} (sinks at {ship.hullHp * 2}){cond === 'half_speed' ? ' · half speed' : ''} · hardness{' '}
        {ship.hardness} · repair crew {repairCrew(ship.crew)} · hold {holdWeightLb(st.hold)} / {capacity} lb
      </p>
      <div>
        {canField && (
          <button type="button" onClick={fieldRepair} title="A whole day; up to 90% of the hull">
            Field repair (1 day)
          </button>
        )}
        {drydock && st.hullDamage > 0 && (
          <button type="button" onClick={fullRepairNow} title="1,500 cp per HP, 20 HP a day">
            Full repair ({formatMoney(full.costCp)}, {full.days} day{full.days === 1 ? '' : 's'})
          </button>
        )}
      </div>
      {aboard && (
        <details className="ship-hold">
          <summary>Hold</summary>
          <p>
            Food aboard: {st.hold.food.reduce((n, f) => n + f.count, 0)}{' '}
            {a.food().map((f) => (
              <button key={f.key} type="button" onClick={() => move({ kind: 'food', key: f.key, count: f.count }, true)}>
                Stow {f.count} {findFood(f.key)?.name ?? f.key}
              </button>
            ))}
            {st.hold.food.map((f) => (
              <button key={f.key} type="button" onClick={() => move({ kind: 'food', key: f.key, count: f.count }, false)}>
                Take {f.count} {findFood(f.key)?.name ?? f.key}
              </button>
            ))}
          </p>
          <p>
            Coins aboard: {formatMoney(st.hold.moneyCp) || '0'}{' '}
            <input value={money} onChange={(e) => setMoney(e.target.value)} placeholder="cp" size={6} />
            <button type="button" onClick={() => move({ kind: 'money', cp: Number(money) || 0 }, true)}>
              Stow
            </button>
            <button type="button" onClick={() => move({ kind: 'money', cp: Number(money) || 0 }, false)}>
              Take
            </button>
          </p>
          <ul className="journey-log">
            {st.hold.gear.map((g) => (
              <li key={g.id}>
                {findGear(g.key)?.name ?? g.key}{' '}
                <button type="button" onClick={() => move({ kind: 'gear', id: g.id }, false)}>
                  Take
                </button>
              </li>
            ))}
            {st.hold.potions.map((p) => (
              <li key={p.id}>
                {findPotion(p.key)?.name ?? p.key}{' '}
                <button type="button" onClick={() => move({ kind: 'potion', id: p.id }, false)}>
                  Take
                </button>
              </li>
            ))}
          </ul>
          <p className="world-coords">Stow gear and potions from the lists below.</p>
          <HeroItems
            onStowGear={(id) => move({ kind: 'gear', id }, true)}
            onStowPotion={(id) => move({ kind: 'potion', id }, true)}
            shipId={ship.gearId}
          />
        </details>
      )}
    </section>
  )
}

/** The hero's gear (not mounts or ships) and potions, each with a Stow button. */
function HeroItems({
  onStowGear,
  onStowPotion,
  shipId,
}: {
  onStowGear: (id: string) => void
  onStowPotion: (id: string) => void
  shipId: string
}) {
  const heroActions = useHeroActions()
  const a = heroActions.current()
  if (!a) return null
  const gear = a.carriedGear().filter((g) => g.id !== shipId && !['mount', 'ship'].includes(findGear(g.key)?.type ?? ''))
  const potions = a.carriedPotions()
  return (
    <ul className="journey-log">
      {gear.map((g) => (
        <li key={g.id}>
          {findGear(g.key)?.name ?? g.key}{' '}
          <button type="button" onClick={() => onStowGear(g.id)}>
            Stow
          </button>
        </li>
      ))}
      {potions.map((p) => (
        <li key={p.id}>
          {findPotion(p.key)?.name ?? p.key}{' '}
          <button type="button" onClick={() => onStowPotion(p.id)}>
            Stow
          </button>
        </li>
      ))}
    </ul>
  )
}
