// Chapter three's progression as a statechart: a knight learns the spin attack, a skill the Scribe's Tower
// hands to the owl of a swordsman and to no one else.
//
//   afar → arrived → drilling → vouched → swordsman → deedBrought → spinning
//
// `vouched` is a stale session, like chapter one's `knighted`: the Captain has had the Oracle add the
// swordsmen group, but the player's Pomerium session still holds the claims from sign-in, so the owl comes
// back from the tower empty-handed until the player signs in again. A sign-in that already carries the group
// (a second browser, say) moves straight to `swordsman`.
import { assign, createActor, setup, type SnapshotFrom } from 'xstate'
import { GROUPS } from './groups.ts'

/** How many practice dummies the yard has, and how many blows the Captain wants each one to take. */
export const DRILL_DUMMIES = 5
export const HITS_PER_DUMMY = 3

/** Blows in all, before the Captain will vouch for a knight. */
export const DRILL_QUOTA = DRILL_DUMMIES * HITS_PER_DUMMY

export type SkillsEvent =
  | { readonly type: 'GROUNDS_ENTERED' }
  | { readonly type: 'DRILLED'; readonly dummy: string }
  | { readonly type: 'CAPTAIN_VOUCHED' }
  | { readonly type: 'SIGNED_IN'; readonly groups: readonly string[] }
  | { readonly type: 'OWL_EMPTY_HANDED' }
  | { readonly type: 'DEED_BROUGHT' }
  | { readonly type: 'SEAL_BROKEN' }

interface SkillsContext {
  /** Blows each practice dummy has taken, by the tile it stands on ("x,y"), up to what the Captain asks of it. */
  readonly struck: Readonly<Record<string, number>>
  /** The owl has come back from the tower with nothing, because the session held no swordsmen claim. */
  readonly sentEmptyHanded: boolean
}

/** How many dummies have taken every blow the Captain asks of them. */
export const dummiesDone = (struck: Readonly<Record<string, number>>) =>
  Object.values(struck).filter((hits) => hits >= HITS_PER_DUMMY).length

const toSwordsman = { guard: 'hasSwordsmenClaim', target: 'swordsman' } as const

export const skillsMachine = setup({
  types: {
    // SAFETY: XState reads this only as a type carrier; the value is never used at runtime.
    events: {} as SkillsEvent,
    // SAFETY: a type carrier too; the machine's real starting context is set in createMachine below.
    context: {} as SkillsContext,
  },
  actions: {
    drill: assign({
      struck: ({ context, event }) => {
        if (event.type !== 'DRILLED') return context.struck

        const hits = context.struck[event.dummy] ?? 0

        return hits >= HITS_PER_DUMMY ? context.struck : { ...context.struck, [event.dummy]: hits + 1 }
      },
    }),
    emptyHanded: assign({ sentEmptyHanded: true }),
  },
  guards: {
    hasSwordsmenClaim: ({ event }) => event.type === 'SIGNED_IN' && event.groups.includes(GROUPS.swordsmen),
    drilled: ({ context }) => dummiesDone(context.struck) >= DRILL_DUMMIES,
  },
}).createMachine({
  id: 'skills',
  initial: 'afar',
  context: { struck: {}, sentEmptyHanded: false },
  // The tower can be tried at any stage, so a flight that came back empty is remembered beside the stages.
  on: { OWL_EMPTY_HANDED: { actions: 'emptyHanded' } },
  states: {
    afar: {
      description: 'Chapter three lies in the Knights’ Grounds, for a knight with an owl.',
      on: { GROUNDS_ENTERED: 'arrived', SIGNED_IN: toSwordsman },
    },
    arrived: {
      description: 'In the Knights’ Grounds. The Captain is waiting by the training yard.',
      on: { DRILLED: { target: 'drilling', actions: 'drill' }, SIGNED_IN: toSwordsman },
    },
    drilling: {
      description: 'Strike the practice dummies until the Captain is satisfied.',
      on: {
        DRILLED: { actions: 'drill' },
        CAPTAIN_VOUCHED: { guard: 'drilled', target: 'vouched' },
        SIGNED_IN: toSwordsman,
      },
    },
    vouched: {
      description: `The Captain had the identity provider add '${GROUPS.swordsmen}', but the session holds older claims.`,
      on: { SIGNED_IN: toSwordsman },
    },
    swordsman: {
      description: `The session carries '${GROUPS.swordsmen}': the Scribe's Tower hands the owl the spin attack's deed.`,
      on: { DEED_BROUGHT: 'deedBrought' },
    },
    deedBrought: {
      description: 'The owl brought back the deed. Break its seal to learn the spin attack.',
      on: { SEAL_BROKEN: 'spinning' },
    },
    spinning: {
      description: 'You have learned the spin attack. The first skill is yours.',
    },
  },
})

export type SkillsStage = SnapshotFrom<typeof skillsMachine>['value']

const STORAGE_KEY = 'pomerium-quest/skills/v1'

function restore() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)

    if (!raw) return undefined

    // SAFETY: written by persistSkills() below from actor.getPersistedSnapshot().
    const snapshot = JSON.parse(raw) as SnapshotFrom<typeof skillsMachine>

    // SAFETY: saves from before drills were counted per dummy kept one `drills` total, which has no dummies to
    // map to, so those drills start again.
    const legacy = snapshot.context as Partial<SkillsContext>

    return legacy.struck ? snapshot : { ...snapshot, context: { ...snapshot.context, struck: {} } }
  } catch {
    return undefined
  }
}

function start(snapshot = restore()) {
  try {
    return createActor(skillsMachine, snapshot ? { snapshot } : {}).start()
  } catch {
    // A snapshot from an older machine version: start over rather than crash.
    return createActor(skillsMachine).start()
  }
}

export let skillsActor = start()

export function persistSkills() {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(skillsActor.getPersistedSnapshot()))
  } catch {
    // Storage unavailable; chapter three's progress lasts for this tab only.
  }
}

export function resetSkills() {
  skillsActor.stop()

  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY)
  } catch {
    // Nothing stored.
  }

  skillsActor = start(undefined)
}

export const skillsStage = (): SkillsStage => skillsActor.getSnapshot().value

const ORDER: readonly SkillsStage[] = [
  'afar',
  'arrived',
  'drilling',
  'vouched',
  'swordsman',
  'deedBrought',
  'spinning',
]

/** Whether chapter three's story has reached `target`. */
export const skillsAtLeast = (target: SkillsStage) => ORDER.indexOf(skillsStage()) >= ORDER.indexOf(target)

/** How many blows have counted so far, out of DRILL_QUOTA. */
export const drills = () =>
  Object.values(skillsActor.getSnapshot().context.struck).reduce((sum, n) => sum + n, 0)

/** How many blows this dummy has taken, out of HITS_PER_DUMMY. */
export const hitsOn = (dummy: string) => skillsActor.getSnapshot().context.struck[dummy] ?? 0

/** How many dummies are finished with. */
export const dummiesFinished = () => dummiesDone(skillsActor.getSnapshot().context.struck)

/** Whether the owl has come back from the tower with nothing. */
export const sentEmptyHanded = () => skillsActor.getSnapshot().context.sentEmptyHanded
