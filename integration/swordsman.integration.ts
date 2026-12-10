import { createHash } from 'node:crypto'

import { beforeAll, describe, expect, it } from 'vite-plus/test'

import { SWORDSMAN_SKILL, SWORDSMAN_URI } from '../app/src/game/skills.ts'
import { GROUPS, type Player, becomeCitizen, field, newPlayer, reachTheKeep, until } from './support.ts'

let player: Player

/** The tower's roll as the owl reads it: the JSON array of skills in the answer's text, or the raw answer. */
const roll = async () => field((await player.perch({ method: 'skills/list' })).body, 'outcome.text')

const rollHas = (text: string) => text.includes(SWORDSMAN_SKILL)

/** Asks for the roll until it lists the swordsman skill, since new claims take a moment to reach Pomerium. */
const rollUntilListed = () => until(roll, (text) => rollHas(text), 45, 2000)

// A citizen, who has none of the claims chapter three asks for yet.
beforeAll(async () => {
  player = await newPlayer('swordsman')
  await becomeCitizen(player)
})

describe("The Knights' Grounds and the Scholar's Tower (MCP)", () => {
  it('refuses the grounds and the owl to a citizen who is no knight', async () => {
    expect(await player.status('/zones/grounds/enter')).toBe(403)
    expect((await player.perch({ method: 'skills/list' })).status).toBe(403)
  })

  it("refuses the grounds to a knight who isn't a falconer", async () => {
    await reachTheKeep(player)
    expect(await player.status('/zones/grounds/enter')).toBe(403)
  })

  it('has the Falconer vouch for the player, and the grounds open to a knight who is a falconer', async () => {
    const vouched = await player.send('POST', '/zones/keep/falconer')

    expect(vouched.body).toContain(`"granted":"${GROUPS.falconers}"`)
    await player.refreshed(/"falconers"/)
    expect(await player.gateUntilOpen('/zones/grounds/enter')).toBe(200)
  })

  // The tower's route admits any knight; what the owl is shown is up to the tower, by the groups in its token.
  it("shows the owl an empty roll before the Captain's grant", async () => {
    const before = await roll()

    expect(field((await player.perch({ method: 'skills/list' })).body, 'outcome.kind')).toBe('result')
    expect(JSON.parse(before)).toEqual([])
  })

  it('has the Captain add swordsmen', async () => {
    const granted = await player.send('POST', '/zones/grounds/swordsman')

    expect(granted.body).toContain(`"granted":"${GROUPS.swordsmen}"`)
  })

  it('still shows an empty roll (the session holds old claims)', async () => {
    expect(rollHas(await roll())).toBe(false)
  })

  it('lists the swordsman skill once the session carries swordsmen', async () => {
    await player.refreshed(/"swordsmen"/)

    const listed = await rollUntilListed()

    expect(field(listed, '0.frontmatter.name')).toBe(SWORDSMAN_SKILL)
    expect(field(listed, '0.uri')).toBe(SWORDSMAN_URI)
  })

  it('gets the skill with its entry and digest', async () => {
    const got = field((await player.perch({ method: 'skills/get', uri: SWORDSMAN_URI })).body, 'outcome.text')

    expect(field(got, 'uri')).toBe(SWORDSMAN_URI)
    expect(field(got, 'resources.0.digest')).toMatch(/^sha256:[0-9a-f]{64}$/)
  })

  it("reads the skill's file, which is sealed with the digest the roll promised", async () => {
    const listed = await roll()
    const digest = field(listed, '0.resources.0.digest')

    const text = field(
      (await player.perch({ method: 'resources/read', uri: SWORDSMAN_URI })).body,
      'outcome.text',
    )

    expect(text).toContain('swordsman')
    expect(`sha256:${createHash('sha256').update(text).digest('hex')}`).toBe(digest)
  })

  it('takes swordsmen back with a restart, and the grounds shut again', async () => {
    expect(await player.status('/zones/oracle/reset', 'POST')).toBe(200)
    expect(await player.refreshed(/"deed":null/)).toBe('refreshed')
    expect(await player.get('/zones/oracle/')).not.toContain('"swordsmen"')

    const shut = await until(
      () => player.status('/zones/grounds/enter'),
      (code) => code === 403,
      45,
      2000,
    )

    expect(shut).toBe(403)
  })
})
