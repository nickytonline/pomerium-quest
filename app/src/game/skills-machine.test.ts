import { createActor } from 'xstate'
import { describe, expect, it } from 'vite-plus/test'
import { GROUPS } from './groups.ts'
import { DRILL_QUOTA, skillsMachine, type SkillsEvent } from './skills-machine.ts'

const run = (...events: SkillsEvent[]) => {
  const actor = createActor(skillsMachine).start()

  for (const event of events) actor.send(event)

  return actor.getSnapshot()
}

const signedIn = (...groups: string[]): SkillsEvent => ({ type: 'SIGNED_IN', groups })
const DRILLS: SkillsEvent[] = Array.from({ length: DRILL_QUOTA }, () => ({ type: 'DRILLED' }))
const TO_VOUCHED: SkillsEvent[] = [{ type: 'GROUNDS_ENTERED' }, ...DRILLS, { type: 'CAPTAIN_VOUCHED' }]
const SWORDSMAN = signedIn(GROUPS.citizens, GROUPS.knights, GROUPS.swordsmen)

describe('the training yard', () => {
  it('counts drills only once the knight is in the grounds', () => {
    expect(run({ type: 'DRILLED' }).value).toBe('afar')
    expect(run({ type: 'GROUNDS_ENTERED' }, { type: 'DRILLED' }).context.drills).toBe(1)
  })

  it('has the Captain vouch only after the quota of drills', () => {
    const early = [{ type: 'GROUNDS_ENTERED' }, ...DRILLS.slice(1), { type: 'CAPTAIN_VOUCHED' }] as const

    expect(run(...early).value).toBe('drilling')
    expect(run(...TO_VOUCHED).value).toBe('vouched')
  })
})

describe('the owl’s errand', () => {
  it('leaves the session stale after the Captain vouches, until the player signs in again', () => {
    expect(run(...TO_VOUCHED, signedIn(GROUPS.citizens, GROUPS.knights)).value).toBe('vouched')
    expect(run(...TO_VOUCHED, SWORDSMAN).value).toBe('swordsman')
  })

  it('moves straight to swordsman on a sign-in that already carries the group', () => {
    expect(run(SWORDSMAN).value).toBe('swordsman')
  })

  it('remembers an empty-handed flight beside the stages, without moving them', () => {
    const snapshot = run(...TO_VOUCHED, { type: 'OWL_EMPTY_HANDED' })

    expect(snapshot.value).toBe('vouched')
    expect(snapshot.context.sentEmptyHanded).toBe(true)
  })

  it('learns the spin attack only by bringing the deed and breaking its seal', () => {
    expect(run(...TO_VOUCHED, SWORDSMAN, { type: 'SEAL_BROKEN' }).value).toBe('swordsman')
    expect(run(...TO_VOUCHED, SWORDSMAN, { type: 'DEED_BROUGHT' }).value).toBe('deedBrought')
    expect(run(...TO_VOUCHED, SWORDSMAN, { type: 'DEED_BROUGHT' }, { type: 'SEAL_BROKEN' }).value).toBe(
      'spinning',
    )
  })
})
