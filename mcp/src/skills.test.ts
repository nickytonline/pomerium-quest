import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport, McpServer } from '@modelcontextprotocol/server'
import { nodeSkillFiles } from '@modelcontextprotocol/server/ext/skills/node'
import { z } from 'zod'
import { afterEach, describe, expect, it } from 'vite-plus/test'
import { GROUPS } from '../../app/src/game/groups.ts'
import type { Verified } from './identity.ts'
import { loadShelf, registerSkills } from './skills.ts'

const SKILLS = fileURLToPath(new URL('../skills/', import.meta.url))
const SWORDSMAN_URI = 'skill://swordsman/SKILL.md'

const as = (...groups: string[]): Verified => ({ ok: true, caller: { email: 'nick@example.org', groups } })

const closers: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const close of closers.splice(0)) await close()
})

const shelf = await loadShelf(nodeSkillFiles(SKILLS))

/** An owl connected in memory to the Scribe's Tower, asking as `verified`. */
async function owlFor(verified: Verified) {
  const server = new McpServer({ name: 'test-tower', version: '0.0.0' })
  registerSkills(server, shelf, verified)

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test-owl', version: '0.0.0' })
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  closers.push(
    () => client.close(),
    () => server.close(),
  )

  // The Skills extension's methods are not in the client's typed request set, so each call names its schema.
  const ask = <T extends z.ZodType>(method: string, schema: T, params: { uri?: string } = {}) =>
    client.request({ method, params }, schema)

  return { ask }
}

const Listed = z.looseObject({
  skills: z.array(
    z.looseObject({
      uri: z.string(),
      frontmatter: z.looseObject({ name: z.string() }),
      resources: z.array(z.object({ uri: z.string(), digest: z.string(), size: z.number() })),
    }),
  ),
})

const Got = z.looseObject({ skill: z.looseObject({ uri: z.string() }) })

const Read = z.looseObject({ contents: z.array(z.looseObject({ text: z.string() })) })

const skillsFor = async (verified: Verified) =>
  (await (await owlFor(verified)).ask('skills/list', Listed)).skills

describe('the Scribe’s Tower', () => {
  it('shows an empty catalog to someone with no groups, or only the knights’', async () => {
    expect(await skillsFor(as())).toEqual([])
    expect(await skillsFor(as(GROUPS.citizens, GROUPS.knights))).toEqual([])
  })

  it('shows nothing to a call that did not come through Pomerium', async () => {
    expect(await skillsFor({ ok: false, reason: 'no Pomerium JWT' })).toEqual([])
  })

  it('lists the swordsman deed, with its digest and size, for a swordsman', async () => {
    const skills = await skillsFor(as(GROUPS.citizens, GROUPS.knights, GROUPS.swordsmen))
    const bytes = readFileSync(`${SKILLS}swordsman/SKILL.md`)

    expect(skills.map((skill) => skill.uri)).toEqual([SWORDSMAN_URI])
    expect(skills[0]?.frontmatter.name).toBe('swordsman')
    expect(skills[0]?.resources).toEqual([
      {
        uri: SWORDSMAN_URI,
        digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
        size: bytes.length,
      },
    ])
  })

  it('hands a swordsman the deed’s text, and refuses a get for a skill the caller cannot see', async () => {
    const swordsman = await owlFor(as(GROUPS.swordsmen))
    const knight = await owlFor(as(GROUPS.knights))

    const got = await swordsman.ask('skills/get', Got, { uri: SWORDSMAN_URI })
    const file = await swordsman.ask('resources/read', Read, { uri: SWORDSMAN_URI })

    expect(got.skill.uri).toBe(SWORDSMAN_URI)
    expect(file.contents[0]?.text).toContain('Let it be known that this knight is a swordsman.')

    await expect(knight.ask('skills/get', Got, { uri: SWORDSMAN_URI })).rejects.toThrow()
    await expect(knight.ask('resources/read', Read, { uri: SWORDSMAN_URI })).rejects.toThrow()
  })
})
