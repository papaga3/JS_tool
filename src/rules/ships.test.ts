import { describe, expect, it } from 'vitest'
import { findGear } from './gear'
import { bestVessel, ownedVessels, shipSpeedPercent } from './ships'

describe('ships', () => {
  it('loads the BFRPG vessels as ship gear (costs in cp, small boats freshwater only)', () => {
    expect(findGear('caravel')).toMatchObject({ type: 'ship', cost: 1_000_000, weight: 0 })
    expect(findGear('caravel')!.ship).toMatchObject({ milesPerDay: 42, seaGoing: true, hardness: 8, hullHp: 75, crew: 10 })
    for (const small of ['canoe', 'raft', 'rowboat', 'riverboat']) expect(findGear(small)!.ship!.seaGoing).toBe(false)
  })

  it('speed % from miles per day, 18 miles = one day on foot', () => {
    expect(shipSpeedPercent(36)).toBe(100)
    expect(shipSpeedPercent(24)).toBe(33)
    expect(shipSpeedPercent(18)).toBe(0)
  })

  it('picks the best vessel: sea-going first, then the fastest; ship passage is +100 % and sea-going', () => {
    expect(bestVessel([], [])).toBeNull()
    const rowboat = { id: '1', key: 'rowboat' }
    const sailboat = { id: '2', key: 'sailboat' }
    expect(ownedVessels([rowboat, { id: '3', key: 'riding_horse' }])).toHaveLength(1)
    expect(bestVessel([rowboat], [])).toMatchObject({ seaGoing: false, speed: 33 })
    expect(bestVessel([rowboat, sailboat], [])).toMatchObject({ seaGoing: true, speed: 100 })
    expect(bestVessel([rowboat], [{ id: 's', key: 'ship_passage', tier: 'default' }])).toMatchObject({
      name: 'Ship passage',
      seaGoing: true,
      speed: 100,
    })
  })
})
