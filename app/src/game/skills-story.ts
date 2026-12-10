// Chapter three's story: the Captain's training yard, and the Scholar who keeps the tower. The Captain runs the
// drills and vouches in person, as the Falconer does in chapter two; the claim is what changes first.
import { sendOwl } from './access.ts'
import { link, type Page } from './content.ts'
import { GROUPS } from './groups.ts'
import { FLIGHT_MS, type OwlCall, type OwlFlight, type OwlOutcome } from './perch.ts'
import { watch } from './owl-story.ts'
import { DRILL_QUOTA, drills, sentEmptyHanded, skillsStage } from './skills-machine.ts'
import { rollOf, sealMatches, swordsmanDeed } from './skills.ts'
import { sfx } from './sound.ts'
import { quest, type DeedView } from './store.ts'
import { attempt, learn, oracleArrives, who } from './story.ts'
import { SPIN_KEY } from './spin.ts'
import { zoneById } from './zones.ts'

/** How many strikes the Captain still wants to see, in words. */
const left = (done: number) => {
  const more = Math.max(0, DRILL_QUOTA - done)

  return more === 1 ? 'one more strike' : `${more} more strikes`
}

/** A sword lands on a practice dummy. Only a knight the Captain has set to the drills is counted. */
export function drillDummy() {
  const stage = skillsStage()

  if (stage !== 'arrived' && stage !== 'drilling') {
    quest.toast('The dummy rocks back. It only counts when the Captain has set you to the drills.', 'info')

    return
  }

  quest.sendSkills({ type: 'DRILLED' })
  const done = drills()

  quest.toast(
    done >= DRILL_QUOTA
      ? 'That is enough. Report back to the Captain'
      : `Drill ${done} of ${DRILL_QUOTA}: ${left(done)}`,
    'info',
  )
}

const EXPLAIN_DRILLS: readonly Page[] = [
  {
    who: 'Captain',
    text: "So you are the knight with an owl. Welcome to the Knights' Grounds. This is where a knight learns to fight well, not just to carry a sword.",
  },
  {
    who: 'Captain',
    text: `The drills are simple. Walk up to one of the practice dummies in the yard and swing your sword at it. Press Space or J. Strike ${DRILL_QUOTA} times, then come back to me.`,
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
      { who: 'Captain', text: "That's the fifth strike, and a clean one. I have seen enough." },
      {
        who: 'Captain',
        text: `You are a swordsman now. I have written to the Oracle: from now on you are in the ${GROUPS.swordsmen} group.`,
      },
      {
        who: 'Captain',
        text: 'Notice what changed. Not your sword, and not what you know. Your papers changed. The group is a claim about who you are, and that is all it is: it does not yet give you a single new trick.',
        links: [link('claims')],
      },
      {
        who: 'Captain',
        text: 'One catch, and you know it by now: your session still holds the claims from when you signed in. Ah, here comes the Oracle.',
      },
    ],
    () => {
      learn('claims')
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
      if (drills() >= DRILL_QUOTA) {
        void vouch()

        return
      }

      quest.say([
        {
          who: 'Captain',
          text: `Keep going. You have struck ${drills()} of ${DRILL_QUOTA}: ${left(drills())}. Walk up to a dummy and press Space or J.`,
        },
      ])

      return
    }

    case 'vouched':
      offerEmptyHandedTrial()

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
  else if (outcome.kind === 'signin')
    quest.toast('The owl has no papers to fly with. Sign in with the Oracle again.', 'deny')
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
async function flyToTheScholar() {
  const epoch = quest.get().epoch
  sfx('hoot')
  quest.toast("Your owl flies off across the grounds, to the Scholar's Tower", 'info')

  const roll = await ask({ method: 'skills/list' }, 'skills/list')

  if (!roll || quest.get().epoch !== epoch) return
  const listed = resultText(roll)

  if (listed === null) {
    notAnswered(roll)

    return
  }

  const deed = swordsmanDeed(rollOf(listed))

  // Nothing on the roll for this owl: its papers do not say swordsman, whatever has been vouched for since.
  if (!deed) {
    quest.sendSkills({ type: 'OWL_EMPTY_HANDED' })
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

  if (!got || quest.get().epoch !== epoch) return

  const read = await ask({ method: 'resources/read', uri: deed.uri }, 'resources/read')

  if (!read || quest.get().epoch !== epoch) return
  const text = resultText(read)

  if (text === null) {
    notAnswered(read)

    return
  }

  // The host checks the seal before it trusts anything the owl fetched.
  const matches = await sealMatches(text, deed.digest)

  // A session that carries the group has caught up with the Captain's vouch, so the chapter moves on with it.
  quest.sendSkills({ type: 'SIGNED_IN', groups: quest.get().identity.groups })
  quest.sendSkills({ type: 'DEED_BROUGHT' })
  sfx('flutter')
  brought = { roll, get: got, read, text, digest: deed.digest, sealMatches: matches }
  presentDeed(brought)
}

/** The Captain checks the deed's seal and hands it over, which is the host approving a skill before it is used. */
function presentDeed(deed: DeedView) {
  const intro: Page = {
    who: 'Captain',
    text: "Your owl is back from the Scholar's Tower with a deed. I never trust one until I have checked its seal.",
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

  quest.say([
    intro,
    {
      who: 'Captain',
      text: 'The seal matches. This is the deed the Scholar wrote, word for word. Read it, and break the seal when you are ready.',
      choices: [
        { label: 'Read the deed', pick: () => quest.showDeed(deed) },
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
        text: 'The seal is broken, and the deed is yours. You are a swordsman in your papers and now in practice.',
      },
      {
        who: 'Captain',
        text: 'Notice the order. The group was a claim: it said who you are. The Scholar showed your owl only what that claim allowed. And I checked the seal before I trusted the deed, because a host should never trust a skill unchecked, even from a server it likes.',
        links: [link('mcpServer'), link('mcpIdentity')],
      },
      {
        who: 'Captain',
        text: `Now the spin. With the steel sword in hand, press ${SPIN_KEY.name} (or tap C on a touch screen) and your blade sweeps all the way around you, striking every foe on the tiles beside you. It leaves you short of breath for a moment, so choose when. The armoured slimes that roam these grounds turn a plain blow aside. Only a spin gets through. Come back to the yard whenever you want to practice.`,
      },
    ],
    () => {
      learn('mcpServer')
      learn('mcpIdentity')
    },
  )
}

/** The Captain offers to send the owl to the Scholar. */
function offerOwl(again = false) {
  quest.say([
    {
      who: 'Captain',
      text: again
        ? 'Your owl will have to fetch the deed again. I will send it to the Scholar.'
        : 'I will send your owl to the Scholar. The Scholar keeps the tower far across the grounds, and writes the deeds. Your owl asks for the roll, then for the deed, and carries it back.',
      choices: [
        { label: 'Send the owl', pick: () => void flyToTheScholar() },
        { label: 'Not now', pick: () => undefined },
      ],
    },
  ])
}

/** The Captain has vouched, but the session is old: send the owl anyway to see an empty roll, or ask the Oracle. */
function offerEmptyHandedTrial() {
  if (sentEmptyHanded()) {
    quest.say(
      [
        {
          who: 'Captain',
          text: 'Your owl came back empty-handed, so your session still holds the old claims. Sign in again, or let the night pass, and the Oracle will have told Pomerium.',
        },
      ],
      () =>
        void oracleArrives(`The Captain's letter arrived. I've added ${GROUPS.swordsmen} to your groups.`),
    )

    return
  }

  quest.say([
    {
      who: 'Captain',
      text: 'I have written to the Oracle, but your session still holds the claims from when you signed in. Your owl would likely come back empty-handed. Shall I send it anyway, to see what the Scholar shows it?',
      choices: [
        { label: 'Send the owl anyway', pick: () => void flyToTheScholar() },
        { label: 'Not now', pick: () => undefined },
      ],
    },
  ])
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
