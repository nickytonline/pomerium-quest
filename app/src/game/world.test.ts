import { describe, expect, it } from 'vitest'

import {
  ALWAYS_AWAKE,
  MAP_HEIGHT,
  MAP_WIDTH,
  WALKABLE,
  regionAt,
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
  it("is everyone but the Oracle, the cage's keeper, the yard's Captain and the Scholar, who stay awake like a guard", () => {
    const { npcs } = buildWorld()

    expect([...ALWAYS_AWAKE]).toEqual(['oracle', 'keeper', 'scholar', 'yardCaptain'])
    expect(npcs.filter((npc) => !goesToBed(npc.npcId)).map((npc) => npc.npcId)).toEqual([
      'oracle',
      'keeper',
      'yardCaptain',
      'scholar',
    ])
    expect(npcs.filter((npc) => goesToBed(npc.npcId))).toHaveLength(npcs.length - 4)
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

describe("the Knights' Grounds", () => {
  const world = buildWorld()

  /** Every walkable tile the player can reach from `from` without a gate, as keys. */
  const reach = (from: { x: number; y: number }) => {
    const seen = new Set([`${from.x},${from.y}`])
    const queue = [from]

    for (const at of queue) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const to = { x: at.x + dx, y: at.y + dy }
        const tile = world.tiles[to.y]?.[to.x]

        if (tile === undefined || !WALKABLE.has(tile) || seen.has(`${to.x},${to.y}`)) continue
        seen.add(`${to.x},${to.y}`)
        queue.push(to)
      }
    }

    return seen
  }

  const gate = world.gates.find((candidate) => candidate.zoneId === 'grounds')

  it('lie behind a gate below the Eyrie, and are a region of their own', () => {
    expect(gate).toBeDefined()
    expect(regionAt({ x: 8, y: 57 })).toBe("The Knights' Grounds")
    expect(regionAt({ x: 28, y: 46 })).toBe('The Eyrie')
    expect(regionAt({ x: 24, y: 33 })).toBe('The Aviary')
    expect(world.tiles[gate?.y ?? 0]?.[gate?.x ?? 0]).toBe(TILE.gateClosed)
    expect(gate && regionAt({ x: gate.x, y: gate.y - 1 })).toBe('The Eyrie')
  })

  it("end at the Champion's Gate, the last gate in the map, which the road reaches", () => {
    const champion = world.gates.find((candidate) => candidate.zoneId === 'champion')
    const gates = world.gates.map((candidate) => candidate.y)

    expect(champion).toBeDefined()
    expect(champion?.y).toBe(Math.max(...gates))
    expect(champion?.exitZoneId).toBe('grounds')
    expect(world.tiles[champion?.y ?? 0]?.[champion?.x ?? 0]).toBe(TILE.gateClosed)
    expect(reach({ x: 28, y: 50 }).has(`${champion?.x},${(champion?.y ?? 0) - 1}`)).toBe(true)
    expect(world.signs.some((sign) => sign.signId === 'champion')).toBe(true)
  })

  it('hold five dummies the player can walk up to on every side that is open, and the Captain', () => {
    const inside = reach({ x: 28, y: 50 })

    expect(world.dummies).toHaveLength(5)

    for (const dummy of world.dummies) {
      expect(world.tiles[dummy.y]?.[dummy.x]).toBe(TILE.dummy)
      expect(inside.has(`${dummy.x},${dummy.y - 1}`) || inside.has(`${dummy.x - 1},${dummy.y}`)).toBe(true)
    }

    const captain = world.npcs.find((npc) => npc.npcId === 'yardCaptain')

    expect(captain && inside.has(`${captain.x - 1},${captain.y}`)).toBe(true)
  })

  it("keep the Scholar's Tower in the far corner from the yard, behind one guarded door that faces the road", () => {
    const door = world.gates.find((candidate) => candidate.zoneId === 'tower')
    const captain = world.npcs.find((npc) => npc.npcId === 'yardCaptain')
    const scholar = world.npcs.find((npc) => npc.npcId === 'scholar')

    expect(door).toBeDefined()
    expect(world.tiles[door?.y ?? 0]?.[door?.x ?? 0]).toBe(TILE.gateClosed)
    expect(door?.exitZoneId).toBe('grounds')
    expect(world.signs.some((sign) => sign.signId === 'tower')).toBe(true)

    // The road reaches the door's outside, and the Scholar stands inside, not on the road.
    expect(reach({ x: 28, y: 50 }).has(`${(door?.x ?? 0) - 1},${door?.y}`)).toBe(true)
    expect(scholar && scholar.x > (door?.x ?? 0)).toBe(true)

    // A perch for the owl stands beside the Scholar, in the tower where nobody can walk to it.
    expect(world.tiles[world.scholarsPerch.y]?.[world.scholarsPerch.x]).toBe(TILE.perchIndoors)
    expect(Math.abs(world.scholarsPerch.x - (scholar?.x ?? 0))).toBe(1)
    expect(reach({ x: 28, y: 50 }).has(`${world.scholarsPerch.x},${world.scholarsPerch.y}`)).toBe(false)

    // Far from the yard: across the road from it, and not a few steps away.
    expect(Math.abs((scholar?.x ?? 0) - (captain?.x ?? 0))).toBeGreaterThanOrEqual(20)
  })

  it('keep the Scholar and the tower out of reach, behind a wall whose only door is a guarded gate', () => {
    const inside = reach({ x: 28, y: 50 })
    const scholar = world.npcs.find((npc) => npc.npcId === 'scholar')

    expect(scholar).toBeDefined()

    for (let y = 0; y < MAP_HEIGHT; y++)
      for (let x = 0; x < MAP_WIDTH; x++)
        if (world.tiles[y]?.[x] === TILE.tower) expect(inside.has(`${x},${y}`)).toBe(false)

    for (const dx of [-1, 1, 0]) expect(inside.has(`${(scholar?.x ?? 0) + dx},${scholar?.y}`)).toBe(false)
  })

  it('have a bed of their own, so a knight caught out at night sleeps in the grounds', () => {
    expect(nearestBed(world.tiles, { x: 8, y: 57 }, false)).toContain('barracks')
  })
})
