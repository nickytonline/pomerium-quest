// Chapter three's story: the Captain's training yard, and the Scholar who keeps the tower. The Captain runs the
// drills and vouches in person, as the Falconer does in chapter two; the claim is what changes first.
import { sendOwl } from './access.ts'
import { link, type Page } from './content.ts'
import { GROUPS } from './groups.ts'
import { FLIGHT_MS, TOWER_FLIGHT_MS, type OwlCall, type OwlFlight, type OwlOutcome } from './perch.ts'
import { watch } from './owl-story.ts'
import {
  DRILL_DUMMIES,
  DRILL_QUOTA,
  HITS_PER_DUMMY,
  drills,
  dummiesFinished,
  hitsOn,
  skillsAtLeast,
  skillsStage,
} from './skills-machine.ts'
import { lessonOf, rollOf, sealMatches, swordsmanDeed } from './skills.ts'
import { sfx } from './sound.ts'
import { quest, type DeedView } from './store.ts'
import { attempt, learn, oracleArrives, oracleSignsYouIn, who } from './story.ts'
import { DEMO_SPIN_MS, SPIN_KEY } from './spin.ts'
import { zoneById } from './zones.ts'

/** How many strikes the Captain still wants to see, in words. */
const left = (done: number) => {
  const more = Math.max(0, DRILL_QUOTA - done)

  return more === 1 ? 'one more strike' : `${more} more strikes`
}

/** How many dummies still owe the Captain blows, in words. */
const dummiesLeft = (done: number) => {
  const more = Math.max(0, DRILL_DUMMIES - done)

  return more === 1 ? 'one dummy to go' : `${more} dummies to go`
}

/**
 * A sword lands on a practice dummy, named by the tile it stands on. Only a knight the Captain has set to the
 * drills is counted, and only up to the blows the Captain asks of each dummy: a finished dummy teaches nothing more.
 */
export function drillDummy(dummy: string) {
  const stage = skillsStage()

  if (stage !== 'arrived' && stage !== 'drilling') {
    quest.toast(
      skillsAtLeast('vouched')
        ? 'The dummy rocks back. The drills are behind you, and the Captain has vouched for you.'
        : 'The dummy rocks back. It only counts when the Captain has set you to the drills.',
      'info',
    )

    return
  }

  if (hitsOn(dummy) >= HITS_PER_DUMMY) {
    quest.toast('That dummy has taken all it needs. Try another one', 'info')

    return
  }

  quest.sendSkills({ type: 'DRILLED', dummy })
  const hits = hitsOn(dummy)
  const finished = dummiesFinished()

  if (finished >= DRILL_DUMMIES) quest.toast('That is enough. Report back to the Captain', 'info')
  else if (hits >= HITS_PER_DUMMY) quest.toast(`That dummy is done: ${dummiesLeft(finished)}`, 'info')
  else quest.toast(`Hit ${hits} of ${HITS_PER_DUMMY} on this dummy: ${left(drills())} in all`, 'info')
}

const EXPLAIN_DRILLS: readonly Page[] = [
  {
    who: 'Captain',
    text: "So you are the knight with an owl. Welcome to the Knights' Grounds. This is where a knight learns to fight well, not just to carry a sword.",
  },
  {
    who: 'Captain',
    text: `The drills are simple. Walk up to one of the practice dummies in the yard and swing your sword at it. Press Space or J. Hit each of the five dummies ${HITS_PER_DUMMY} times, then come back to me.`,
  },
  {
    who: 'Captain',
    text: 'When you are done I will vouch for you in person. That is how it works here: nobody hands you a skill because you asked. You do the drills, and I say so to the Oracle.',
  },
]

/** The Captain has seen the drills done and writes to the Oracle: the player is a swordsman. */
async function vouch() {
  const outcome = await attempt(zoneById('grounds'), 'POST', 'swordsman')

  if (outcome.kind !== 'allow') return
  quest.sendSkills({ type: 'CAPTAIN_VOUCHED' })

  quest.say(
    [
      {
        who: 'Captain',
        text: "That's every dummy done, and each one hit clean. The training has done its work.",
      },
      {
        who: 'Captain',
        text: `You are a swordsman now. I have written to the Oracle: from now on you are in the ${GROUPS.swordsmen} group.`,
      },
      {
        who: 'Captain',
        text: 'It is getting late, and the whole yard is turning in for the night. Get some rest yourself. We will get you sorted in the morning.',
      },
    ],
    () => {
      void oracleArrives(`The Captain's letter arrived. I've added ${GROUPS.swordsmen} to your groups.`)
    },
  )
}

/** The Captain, who runs the training yard: sets the drills, counts them and vouches. */
export function captainOfTheYard() {
  if (skillsStage() === 'afar') quest.sendSkills({ type: 'GROUNDS_ENTERED' })

  switch (skillsStage()) {
    case 'arrived':
      quest.say(EXPLAIN_DRILLS, () => quest.toast('Swing your sword at the practice dummies', 'info'))

      return
    case 'drilling': {
      if (dummiesFinished() >= DRILL_DUMMIES) {
        void vouch()

        return
      }

      quest.say([
        {
          who: 'Captain',
          text: `Keep going. ${dummiesFinished()} of ${DRILL_DUMMIES} dummies are done, ${left(drills())} in all. Walk up to a dummy and press Space or J.`,
        },
      ])

      return
    }

    case 'vouched':
      notASwordsman()

      return
    case 'swordsman':
      offerOwl()

      return
    case 'deedBrought':
      if (brought) presentDeed(brought)
      else offerOwl(true)

      return
    default:
      quest.say([
        {
          who: 'Captain',
          text: 'The seal is broken and the deed is yours. A swordsman needs no more from me today.',
        },
      ])
  }
}

/** The deed the owl last brought back, kept so the Captain can present it again if the player walked away. */
let brought: DeedView | null = null

const LOG_DECISION: Record<OwlOutcome['kind'], 'ALLOW' | 'DENY' | 'SIGN IN'> = {
  tools: 'ALLOW',
  result: 'ALLOW',
  refused: 'DENY',
  signin: 'SIGN IN',
  error: 'DENY',
}

/** The owl asks the Scholar's Tower for something, and the flight is logged. Null if it never got an answer. */
async function ask(call: OwlCall, what: string): Promise<OwlFlight | null> {
  const [sent] = await Promise.all([sendOwl(call), watch(FLIGHT_MS.out + FLIGHT_MS.away)])

  if (!sent.ok) {
    quest.toast(`Your owl never reached the tower: ${sent.message}`, 'deny')

    return null
  }

  const { value } = sent

  quest.log({
    decision: LOG_DECISION[value.outcome.kind],
    method: 'MCP',
    path: `tower · ${what}`,
    who: who(quest.get().identity),
  })

  return value
}

/** What the player is told when the tower turned the owl away, or never answered. */
function notAnswered(flight: OwlFlight) {
  const { outcome } = flight

  if (outcome.kind === 'refused')
    quest.toast(`The Scholar's door stayed shut to your owl: ${outcome.message}`, 'deny')
  else if (outcome.kind === 'signin') oracleSignsYouIn()
  else quest.toast('The owl lost its way to the tower. Try again.', 'deny')
}

/** The text of a result the owl read, or null if the tower said something else. */
const resultText = (flight: OwlFlight) =>
  flight.outcome.kind === 'result' && !flight.outcome.failed ? flight.outcome.text : null

/**
 * The Captain sends the owl to the Scholar's Tower: first for the roll of deeds the tower will show it
 * (`skills/list`), then, if the swordsman's deed is on the roll, for the deed itself (`skills/get`) and its text.
 * The owl carries the player's papers, so the tower shows it only what the groups in those papers allow.
 */
/** Waits for the owl's flight to be watched, unless the player has motion off, when nothing is flown. */
const watchFlight = (ms: number) =>
  matchMedia('(prefers-reduced-motion: no-preference)').matches ? watch(ms) : Promise.resolve()

/** The owl flies home from the tower with what it was given, and the story waits for it to land. */
async function flyBack(epoch: number) {
  quest.sendScholarsOwl('back')
  await watchFlight(TOWER_FLIGHT_MS.back)

  if (quest.get().epoch === epoch) quest.sendScholarsOwl(null)
}

async function flyToTheScholar() {
  // The one place every errand to the tower goes through, so no path to it skips the check.
  if (!isSwordsman()) {
    notASwordsman()

    return
  }

  const epoch = quest.get().epoch
  sfx('hoot')
  quest.toast("Your owl flies off across the grounds, to the Scholar's Tower", 'info')
  quest.sendScholarsOwl('out')

  // The calls go out while the owl is on its way, so the flight is watched to the end before they are asked.
  await watchFlight(TOWER_FLIGHT_MS.out)

  const roll = await ask({ method: 'skills/list' }, 'skills/list')

  if (!roll || quest.get().epoch !== epoch) {
    await flyBack(epoch)

    return
  }

  const listed = resultText(roll)

  if (listed === null) {
    await flyBack(epoch)
    notAnswered(roll)

    return
  }

  const deed = swordsmanDeed(rollOf(listed))

  // Nothing on the roll for this owl: its papers do not say swordsman, whatever has been vouched for since.
  if (!deed) {
    quest.sendSkills({ type: 'OWL_EMPTY_HANDED' })
    await flyBack(epoch)
    sfx('hoot')

    const view: DeedView = { roll, get: null, read: null, text: null, digest: null, sealMatches: null }

    quest.say([
      {
        who: 'Owl',
        text: "Your owl is back, empty-handed. The Scholar's roll had no deed on it for you.",
        choices: [
          { label: 'Read the roll', pick: () => quest.showDeed(view) },
          { label: 'Not now', pick: afterEmptyHanded },
        ],
      },
    ])

    return
  }

  const got = await ask({ method: 'skills/get', uri: deed.uri }, 'skills/get')

  if (!got || quest.get().epoch !== epoch) {
    await flyBack(epoch)

    return
  }

  const read = await ask({ method: 'resources/read', uri: deed.uri }, 'resources/read')

  if (!read || quest.get().epoch !== epoch) {
    await flyBack(epoch)

    return
  }

  const text = resultText(read)

  if (text === null) {
    await flyBack(epoch)
    notAnswered(read)

    return
  }

  // The host checks the seal before it trusts anything the owl fetched.
  const matches = await sealMatches(text, deed.digest)

  // The Scholar writes the deed out and ties it to the owl's leg, which the player watches before it flies home.
  quest.sendScholarsOwl('tying')
  quest.toast("The Scholar ties the deed to your owl's leg", 'info')
  sfx('itemGet')
  await watchFlight(TOWER_FLIGHT_MS.tie)

  // The owl does not go to the player first: it lands on the Captain's shoulder, the Captain takes the deed from
  // its leg, and only then does the owl hop to the player's shoulder.
  quest.sendScholarsOwl('toCaptain')
  await watchFlight(TOWER_FLIGHT_MS.toCaptain)
  quest.sendScholarsOwl('handOver')
  quest.toast('The Captain takes the deed from your owl', 'info')
  sfx('itemGet')
  await watchFlight(TOWER_FLIGHT_MS.handOver)
  quest.sendScholarsOwl('toPlayer')
  await watchFlight(TOWER_FLIGHT_MS.toPlayer)

  if (quest.get().epoch === epoch) quest.sendScholarsOwl(null)

  // A session that carries the group has caught up with the Captain's vouch, so the chapter moves on with it.
  quest.sendSkills({ type: 'SIGNED_IN', groups: quest.get().identity.groups })
  quest.sendSkills({ type: 'DEED_BROUGHT' })
  sfx('flutter')
  brought = { roll, get: got, read, text, digest: deed.digest, sealMatches: matches }
  presentDeed(brought)
}

/** What the deed says it is for, from the `description` in its frontmatter. */
const deedPurpose = (text: string | null) => /^description:\s*(.+)$/m.exec(text ?? '')?.[1]?.trim() ?? null

/**
 * The owl gives the deed to the Captain, who checks its seal and reads it before anyone else does, and then hands
 * it to the player. That is the host approving a skill before it is used.
 */
function presentDeed(deed: DeedView) {
  const intro: Page = {
    who: 'Captain',
    text: 'Your owl brought the deed to my shoulder, and I have taken it from its leg. I never trust a deed until I have checked its seal.',
  }

  if (!deed.sealMatches) {
    quest.say([
      intro,
      {
        who: 'Captain',
        text: 'The seal does not match the text. Someone has changed this deed since the Scholar sealed it, so I will not hand it over. Send your owl again.',
      },
    ])

    return
  }

  const purpose = deedPurpose(deed.text)

  quest.say([
    intro,
    {
      who: 'Captain',
      text: 'The seal matches. This is the deed the Scholar wrote, word for word. Let me read it through.',
    },
    {
      who: 'Captain',
      text: purpose
        ? `It says: "${purpose}" Good. It asks for nothing it should not, and it is made out to a swordsman.`
        : 'It is the deed of a swordsman, and it asks for nothing it should not.',
    },
    {
      who: 'Captain',
      text: "It is a swordsman's deed, the next step after the drills, and it is made out to you. Here, it is yours. Read it, and break the seal when you are ready.",
      choices: [
        { label: 'Take the deed', pick: () => quest.showDeed(deed) },
        { label: 'Not now', pick: () => undefined },
      ],
    },
  ])
}

/** What the Captain says to a player whose owl came back with nothing: the lesson of chapter one again. */
function afterEmptyHanded() {
  quest.say(
    [
      {
        who: 'Captain',
        text: 'Empty-handed? Then the Scholar had nothing to show your owl. I vouched for you, but the Scholar never heard me. The tower reads the groups in the token Pomerium signed for your session, and that token was signed before I spoke.',
      },
      {
        who: 'Captain',
        text: 'The roll shows only what your papers allow. It was empty, not an error. Wait until your session has caught up, then send your owl again.',
        links: [link('claims'), link('refresh')],
      },
    ],
    () => learn('refresh'),
  )
}

/** Closes the screen that shows what the owl brought; an empty roll is followed by the Captain's explanation. */
export function leaveDeed() {
  const view = quest.get().deed
  quest.closeDeed()

  if (view && view.get === null) afterEmptyHanded()
}

/** The player breaks the seal: the first deed is theirs, and the spin attack with it. */
/**
 * The Captain reads out what the deed says, so the spin is taught from the file the owl fetched, not from a copy
 * that could drift from it. Should the file hold no lesson, the Captain says the short version instead.
 */
function spinLesson(text: string | null): Page[] {
  const lesson = text ? lessonOf(text) : []

  if (lesson.length === 0) {
    return [
      {
        who: 'Captain',
        text: `Now the spin. With the steel sword in hand, press ${SPIN_KEY.name} (or tap C on a touch screen) and your blade sweeps all the way around you. Armoured slimes turn a plain blow aside, but a spin gets through, and it takes two.`,
      },
    ]
  }

  return [
    { who: 'Captain', text: 'Now the spin. Here is what the deed says, as the Scholar wrote it.' },
    ...lesson.map((paragraph): Page => ({ who: 'Captain', text: paragraph })),
  ]
}

export function breakSeal() {
  const view = quest.get().deed

  if (!view?.sealMatches) return
  quest.sendSkills({ type: 'SEAL_BROKEN' })
  quest.closeDeed()
  brought = null
  sfx('itemGet')

  quest.say(
    [
      {
        who: 'Captain',
        text: 'The seal is broken, and the deed is yours. The drills made you ready, and this is the last step.',
      },
      {
        who: 'Captain',
        text: 'A deed is only paper until you use it. Let me tell you what it teaches.',
      },
      ...spinLesson(view.text),
      { who: 'Captain', text: 'Now show me.' },
    ],
    () => {
      learn('claims')
      learn('mcpServer')
      learn('mcpIdentity')
      void showTheSpin()
    },
  )
}

/** The player's character spins on its own while the Captain watches, then the Captain says they have mastered it. */
async function showTheSpin() {
  const epoch = quest.get().epoch

  quest.showSpin()
  await watch(DEMO_SPIN_MS + 700)

  if (quest.get().epoch !== epoch) return
  sfx('victory')
  quest.toast('You have mastered the spin', 'info')

  quest.say([
    {
      who: 'Captain',
      text: `Clean, and quick. You have mastered it. From now on, press ${SPIN_KEY.name} (or tap C on a touch screen) with the steel sword in hand, and your blade sweeps all the way around you.`,
    },
  ])
}

/** The Captain offers to send the owl to the Scholar. */
function offerOwl(again = false) {
  if (!isSwordsman()) {
    notASwordsman()

    return
  }

  quest.say([
    {
      who: 'Captain',
      text: again
        ? 'Your owl will have to fetch the deed again. I will send it to the Scholar.'
        : 'I will send your owl to the Scholar. The Scholar keeps the tower far across the grounds, and writes the deeds. The Scholar reads the papers your owl carries, shows what you may learn, and fastens the deed to your owl, which carries it back.',
      choices: [
        { label: 'Send the owl', pick: () => void flyToTheScholar() },
        { label: 'Not now', pick: () => undefined },
      ],
    },
  ])
}

/** Whether the papers the session carries say swordsman: what the Scholar's server reads from the token. */
const isSwordsman = () => quest.get().identity.groups.includes(GROUPS.swordsmen)

/**
 * The Captain won't send an owl whose papers don't say swordsman: the Scholar would show it nothing, since
 * the server only reads the claim in the token. The Captain may have vouched already, in which case the
 * Oracle knows and Pomerium doesn't yet: the session holds the claims from when the player signed in.
 */
function notASwordsman() {
  // No session at all (Pomerium forgot it): the owl has no papers, whatever stage the save is at.
  if (!quest.get().identity.authenticated) {
    oracleSignsYouIn()

    return
  }

  const stage = skillsStage()
  const vouched = stage === 'vouched'

  // Vouched already, and the Oracle knows, but the papers the session carries don't say so: the session is new
  // (Pomerium forgot it, or it was refreshed) and the Oracle has to sign it in again.
  const lapsed = stage === 'swordsman'

  const second = new Map<string, string>([
    [
      'vouched',
      'I have written to the Oracle, but your session still holds the claims from when you signed in. Sign in again, or let the night pass, and Pomerium will have heard of it. Then come back.',
    ],
    [
      'swordsman',
      'I have vouched for you already, and the Oracle knows it. It is only your session that does not say so right now. Sign in again, and it will. Do not bother with the dummies: they are done with you.',
    ],
  ])

  quest.say(
    [
      {
        who: 'Captain',
        text: "I can't send your owl yet, because your papers don't say swordsman. The Scholar shows an owl only what its papers allow, and the owl would come back with nothing.",
        links: [link('claims')],
      },
      {
        who: 'Captain',
        text:
          second.get(stage) ??
          'Papers first. Hit each of the dummies in the yard and I will vouch for you, then sign in again so your papers say it.',
      },
    ],
    () => {
      if (vouched)
        void oracleArrives(`The Captain's letter arrived. I've added ${GROUPS.swordsmen} to your groups.`)
      else if (lapsed) oracleSignsYouIn()
    },
  )
}

/** The Scholar writes the deeds in the tower, which stands behind a wall of its own and has no door. */
export function scholar() {
  quest.say([
    {
      who: 'Scholar',
      text: 'I am the Scholar, a person who writes deeds, and nothing more. Not a group, and not a claim.',
    },
  ])
}
