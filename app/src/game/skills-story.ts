// Chapter three's story: the Captain's training yard, and the Scholar who keeps the tower. The Captain runs the
// drills and vouches in person, as the Falconer does in chapter two; the claim is what changes first.
import { attempt, learn, oracleArrives } from './story.ts'
import { link, type Page } from './content.ts'
import { GROUPS } from './groups.ts'
import { DRILL_QUOTA, drills, skillsStage } from './skills-machine.ts'
import { quest } from './store.ts'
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

    default:
      quest.say([{ who: 'Captain', text: 'You are a swordsman. Well done.' }])
  }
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
