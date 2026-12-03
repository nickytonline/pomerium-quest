import { describe, expect, it } from 'vitest'

import {
  ALWAYS_AWAKE,
  BEDS,
  NPC_BEDS,
  PLAYER_TERRAIN,
  TILE,
  buildWorld,
  goesToBed,
  nearestBed,
  same,
} from './world.ts'

const { tiles } = buildWorld()

describe('nearestBed', () => {
  it('finds the guest bed from Hearth Village, through the house door', () => {
    expect(nearestBed(tiles, { x: 9, y: 25 }, false)).toContain("sage's guest bed")
  })

  it('finds the inn from the town square, not a bed past a gate', () => {
    expect(nearestBed(tiles, { x: 27, y: 13 }, false)).toContain('inn')
  })

  it('stays on the level: the Aviary has only the hut', () => {
    expect(nearestBed(tiles, { x: 24, y: 33 }, true)).toContain('hut')
  })

  it("goes to the player's own bed in the fields once they have a house", () => {
    expect(nearestBed(tiles, { x: 10, y: 10 }, true)).toContain('your own bed')
  })

  it('walks through a gate when no bed is reachable without one', () => {
    expect(nearestBed(tiles, { x: 10, y: 4 }, false)).not.toBeNull()
  })
})

describe("the keepers' beds", () => {
  it('are bed tiles in the keepers own buildings, apart from the beds the player is told about', () => {
    const { tiles } = buildWorld()

    for (const bed of Object.values(NPC_BEDS)) {
      expect(tiles[bed.y]?.[bed.x]).toBe(TILE.bed)
      expect(Object.values(BEDS).some((own) => same(own, bed))).toBe(false)
    }
  })

  it('belong to the Captain, the librarian, the falconer and the sage, who keep buildings; everyone else just walks off', () => {
    expect(Object.keys(NPC_BEDS).sort()).toEqual(['captain', 'falconer', 'librarian', 'sage'])
  })

  it("never become the player's nearest bed", () => {
    const { tiles } = buildWorld()

    expect(nearestBed(tiles, { x: 34, y: 25 }, false) ?? '').not.toContain('library')
  })
})

describe('who goes to bed at night', () => {
  it("is everyone but the Oracle and the cage's keeper, who stay awake like a guard", () => {
    const { npcs } = buildWorld()

    expect([...ALWAYS_AWAKE]).toEqual(['oracle', 'keeper'])
    expect(npcs.filter((npc) => !goesToBed(npc.npcId)).map((npc) => npc.npcId)).toEqual(['oracle', 'keeper'])
    expect(npcs.filter((npc) => goesToBed(npc.npcId))).toHaveLength(npcs.length - 2)
  })

  it('gives nobody who stays awake a bed', () => {
    for (const id of ALWAYS_AWAKE) expect(NPC_BEDS[id]).toBeUndefined()
  })
})

describe("the sage's house", () => {
  it('has no floor tile that the sage seals off, so waking beside a bed never traps the dog', () => {
    const { tiles, npcs } = buildWorld()
    const inside = { x0: 11, y0: 24, x1: 13, y1: 26 }
    const door = { x: 10, y: 25 }
    const posts = npcs.filter((npc) => npc.x >= 10 && npc.x <= 14 && npc.y >= 23 && npc.y <= 27)

    const floor: { x: number; y: number }[] = []

    for (let y = inside.y0; y <= inside.y1; y++)
      for (let x = inside.x0; x <= inside.x1; x++)
        if (PLAYER_TERRAIN.has(tiles[y]?.[x] ?? -1)) floor.push({ x, y })

    // Every floor tile must stay reachable from the door with the NPCs standing at their posts.
    const seen = new Set([`${door.x},${door.y}`])
    let frontier = [door]

    while (frontier.length > 0) {
      const next: { x: number; y: number }[] = []

      for (const at of frontier)
        for (const step of [
          { x: 1, y: 0 },
          { x: -1, y: 0 },
          { x: 0, y: 1 },
          { x: 0, y: -1 },
        ]) {
          const to = { x: at.x + step.x, y: at.y + step.y }
          const open = floor.some((tile) => same(tile, to)) && !posts.some((npc) => same(npc, to))

          if (open && !seen.has(`${to.x},${to.y}`)) {
            seen.add(`${to.x},${to.y}`)
            next.push(to)
          }
        }

      frontier = next
    }

    const sealed = floor.filter(
      (tile) => !posts.some((npc) => same(npc, tile)) && !seen.has(`${tile.x},${tile.y}`),
    )

    expect(sealed).toEqual([])
  })
})
