import { describe, expect, it } from 'vitest'

import { canSpin, spinDamage, spinTiles, swordDamage, turnsAside } from './spin.ts'

describe('spinTiles', () => {
  it('covers the eight neighbours and not the player', () => {
    const tiles = spinTiles({ x: 5, y: 7 })

    expect(tiles).toHaveLength(8)
    expect(tiles).not.toContainEqual({ x: 5, y: 7 })
    expect(tiles).toContainEqual({ x: 4, y: 6 })
    expect(tiles).toContainEqual({ x: 6, y: 8 })
  })
})

describe('canSpin', () => {
  const ready = { unlocked: true, steel: true, now: 1000, readyAt: 1000 }

  it('spins once learned, armed with steel and rested', () => {
    expect(canSpin(ready)).toBe(true)
  })

  it('does nothing before the skill is learned or with the wooden sword', () => {
    expect(canSpin({ ...ready, unlocked: false })).toBe(false)
    expect(canSpin({ ...ready, steel: false })).toBe(false)
  })

  it('waits out the cooldown', () => {
    expect(canSpin({ ...ready, readyAt: 1001 })).toBe(false)
  })
})

describe('damage and armour', () => {
  it('hits one harder than a sword blow', () => {
    expect(spinDamage(true)).toBe(swordDamage(true) + 1)
    expect(spinDamage(false)).toBe(swordDamage(false) + 1)
  })

  it('turns aside only a plain blow on armour', () => {
    expect(turnsAside(true, false)).toBe(true)
    expect(turnsAside(true, true)).toBe(false)
    expect(turnsAside(false, false)).toBe(false)
  })
})
