// Chapter three's deed: what the owl brought back from the Scholar's Tower, told twice. In the kingdom it is the
// deed itself and its seal; in Pomerium it is the three MCP requests the owl made and who the tower showed what to.
// Nothing here decides access, and nothing here trusts the deed: the seal was checked before this opened.
import { useEffect, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { LESSONS, link, type LessonId } from '../game/content.ts'
import { TOWER_PATH, aviaryOrigin } from '../game/owl.ts'
import type { OwlFlight } from '../game/perch.ts'
import { decide } from '../game/ppl.ts'
import { breakSeal, leaveDeed } from '../game/skills-story.ts'
import { quest, useQuest, type DeedView } from '../game/store.ts'
import { zoneRouteYaml } from '../game/story.ts'
import { zoneById } from '../game/zones.ts'
import { overlay, paperCode, paperLabel, smallButton } from './Aviary.tsx'
import { PolicyLines } from './PolicyLines.tsx'
import { TabPane, TabbedScreen, switchTab } from './TabbedScreen.tsx'

/** What the deed's Pomerium tab links to. */
const DEED_DOCS: readonly LessonId[] = ['mcpServer', 'mcpIdentity', 'claims']

/** The deed screen: opens when the player asks to read what the owl brought, and steps aside for a dialog or a refusal. */
export function Deed() {
  const deed = useQuest((s) => s.deed)
  const covered = useQuest((s) => s.dialog !== null || s.deny !== null || s.signIn !== null)

  if (!deed || covered) return null

  return <DeedPanel deed={deed} />
}

/** One flight, as the owl sent it and as the tower answered. */
function Flight({ label, flight }: { readonly label: string; readonly flight: OwlFlight }) {
  return (
    <>
      <p className={paperLabel}>{label}</p>
      <pre className={paperCode}>{flight.request}</pre>
      <p className={paperLabel}>What came back{flight.status === null ? '' : ` · HTTP ${flight.status}`}</p>
      <pre className={paperCode}>{flight.response ?? 'Nothing came back.'}</pre>
    </>
  )
}

function DeedPanel({ deed }: { readonly deed: DeedView }) {
  const zone = zoneById('scribe')
  const identity = useQuest((s) => s.identity)
  const url = `${aviaryOrigin()}${TOWER_PATH}`
  const empty = deed.get === null

  // Escape leaves the screen wherever focus is.
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return

      // A menu or journal opened over the panel takes this Escape instead.
      if (quest.get().menuOpen || quest.get().journalOpen) return

      event.preventDefault()
      leaveDeed()
    }

    window.addEventListener('keydown', onEscape)

    return () => window.removeEventListener('keydown', onEscape)
  }, [])

  // The panel keeps its other keys: pressing a button must not walk the dog or open the menu.
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') event.stopPropagation()
  }

  const actions = (focus: boolean) => (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
      <button className={smallButton} type="button" autoFocus={focus && empty} onClick={leaveDeed}>
        {empty ? 'Back to the Captain' : 'Not yet'}
      </button>
      {!empty && (
        <button
          className={`${smallButton} border-lens`}
          type="button"
          autoFocus={focus}
          disabled={!deed.sealMatches}
          onClick={breakSeal}
        >
          Break the seal
        </button>
      )}
    </div>
  )

  const kingdom = (
    <TabPane
      className="rounded-tr-lg rounded-b-lg border-3 border-ink bg-night-deep"
      body="gap-3"
      actions={actions(true)}
    >
      <h2 className="m-0 font-display text-[1.4rem] text-sun" id="deed-title-kingdom">
        {empty ? "The Scholar's roll" : 'The deed of a swordsman'}
      </h2>
      {empty ? (
        <p className="m-0 text-[0.9rem]">
          Your owl flew to the Scholar's Tower and asked for the roll of deeds. The roll that came back was
          empty: the tower had nothing to show an owl carrying your papers.
        </p>
      ) : (
        <>
          <p className="m-0 text-[0.9rem]">
            The Scholar wrote this deed, and your owl carried it here. The Captain has checked its seal.
          </p>
          <pre className="m-0 overflow-x-auto rounded border border-panel-edge bg-code-bg px-3 py-2.5 text-[0.8rem] leading-[1.45] text-lens">
            {deed.text}
          </pre>
          <p className="m-0 text-[0.9rem]" role="status">
            {deed.sealMatches ? (
              <>
                <strong className="text-allow">The seal matches.</strong> The text is exactly what the Scholar
                sealed. Breaking the seal makes the deed yours.
              </>
            ) : (
              <strong className="text-deny">The seal does not match, so the deed cannot be trusted.</strong>
            )}
          </p>
        </>
      )}
      <p className="m-0 text-[0.85rem] text-muted">
        The Scholar is a person who writes deeds. It is not a group, and Pomerium never checks it. See what
        the owl asked on the{' '}
        <button className="border-0 bg-transparent p-0 text-lens underline" type="button" onClick={switchTab}>
          In Pomerium
        </button>{' '}
        tab.
      </p>
    </TabPane>
  )

  const pomerium = (
    <TabPane
      className="rounded-tr-lg rounded-b-lg border-t-6 border-lens bg-paper text-paper-ink [&_a]:text-paper-link [&_:focus-visible]:outline-paper-focus"
      body="gap-2.5"
      actions={actions(false)}
    >
      <h2 className="m-0 text-[1.25rem] font-bold" id="deed-title-pomerium">
        A skill is content the server filters by your claims
      </h2>
      <p className="m-0 text-[0.9rem]">
        The Scholar's Tower is an MCP server at <code className="wrap-anywhere">{url}</code>. Pomerium checks
        the route's policy first, and it only asks who is knocking: any knight's owl may. Then the server
        decides what to show. Each deed names the group allowed to read it, and the server reads your groups
        from the JWT Pomerium signed for your session. The claim is authorization. The skill is only content.
      </p>
      {!empty && (
        <>
          <p className={paperLabel}>How the claim got into the token</p>
          <p className="m-0 text-[0.9rem]">
            Notice what changed when the Captain vouched: not your sword, and not what you know, only your
            papers. The group is a claim about who you are, and on its own it gives no new trick. The Captain
            never spoke to Pomerium. The Captain had the Oracle, your identity provider, add you to the{' '}
            <code>swordsmen</code> group. Pomerium only heard of it when your session refreshed its claims,
            and from then on the JWT it signs for you lists the group under <code>groups</code>. The Scholar's
            Tower reads that JWT and nothing else, so a vouch only counts once the identity provider has
            recorded it and Pomerium has passed it on.
          </p>
        </>
      )}
      <p className={paperLabel}>The route the owl flew to</p>
      <pre className={paperCode}>{zoneRouteYaml(zone)}</pre>
      <Flight label="1. skills/list: the roll the owl asked for" flight={deed.roll} />
      {deed.get && <Flight label="2. skills/get: the deed's entry, with its digest" flight={deed.get} />}
      {deed.read && <Flight label="3. resources/read: the deed's text" flight={deed.read} />}
      <p className={paperLabel}>How Pomerium decided</p>
      <PolicyLines lines={decide(zone, identity, { method: 'POST', path: TOWER_PATH }).lines} />
      {empty ? (
        <p className="m-0 text-[0.9rem]">
          The roll was empty because the token the owl carried did not list the swordsmen group. It was not an
          error: a server may show different callers different content from the same route. Your session
          refreshes its claims from the Oracle every so often, so the owl needs a token signed after the
          Captain vouched.
        </p>
      ) : (
        <p className="m-0 text-[0.9rem]">
          The roll's entry carries a SHA-256 digest of the deed. The host hashed the text the owl fetched with
          Web Crypto and compared it to that digest before trusting it: {deed.digest}. Reading a skill does
          not activate it. A host should check the seal, and approve the skill, first.
        </p>
      )}
      {!empty && (
        <>
          <p className={paperLabel}>The order it happened in</p>
          <p className="m-0 text-[0.9rem]">
            First the group, a claim that said who you are. Then the Scholar's Tower showed your owl only what
            that claim allowed. Then the host checked the seal before it trusted the deed, because a host
            should never trust a skill unchecked, even from a server it likes.
          </p>
        </>
      )}
      <ul className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1.5 p-0 text-[0.85rem]">
        {DEED_DOCS.map((lesson) => (
          <li key={lesson}>
            <a href={link(lesson).href} target="_blank" rel="noreferrer">
              Docs: {LESSONS[lesson].link.label} ↗
            </a>
          </li>
        ))}
      </ul>
    </TabPane>
  )

  return (
    <div className="contents" onKeyDown={onKeyDown}>
      <TabbedScreen
        name="deed"
        label="The deed"
        showing={deed.text ?? 'empty'}
        overlay={overlay}
        role="dialog"
        kingdom={kingdom}
        pomerium={pomerium}
      />
    </div>
  )
}
