import { describe, expect, it, vi } from 'vite-plus/test'

// The store imports React for its hook; nothing here renders.
vi.mock('react', () => ({ useSyncExternalStore: vi.fn() }))

describe('chapter three in the store', () => {
  it('unlocks the spin only when the seal is broken, and takes it back when the game starts over', async () => {
    const { quest } = await import('./store.ts')

    expect(quest.get().spinUnlocked).toBe(false)

    quest.sendSkills({ type: 'GROUNDS_ENTERED' })

    for (const n of [0, 1, 2, 3, 4])
      for (let hit = 0; hit < 3; hit += 1) quest.sendSkills({ type: 'DRILLED', dummy: `${n},0` })

    quest.sendSkills({ type: 'CAPTAIN_VOUCHED' })
    quest.sendSkills({ type: 'SIGNED_IN', groups: ['swordsmen'] })
    quest.sendSkills({ type: 'DEED_BROUGHT' })
    expect(quest.get().skillsStage).toBe('deedBrought')
    expect(quest.get().spinUnlocked).toBe(false)

    quest.sendSkills({ type: 'SEAL_BROKEN' })
    expect(quest.get().skillsStage).toBe('spinning')
    expect(quest.get().spinUnlocked).toBe(true)

    quest.resetProgress()
    expect(quest.get().skillsStage).toBe('afar')
    expect(quest.get().spinUnlocked).toBe(false)
  })
})
