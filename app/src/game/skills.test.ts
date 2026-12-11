import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vite-plus/test'
import { GROUPS } from './groups.ts'
import { SPIN_KEY } from './spin.ts'
import { SWORDSMAN_URI, lessonOf, rollOf, sealMatches, sealOf, swordsmanDeed } from './skills.ts'

const text = '---\nname: swordsman\n---\n\nLet it be known.\n'

const listing = async (digest?: string) =>
  JSON.stringify([
    {
      uri: SWORDSMAN_URI,
      frontmatter: { name: 'swordsman', description: 'x' },
      resources: [{ uri: SWORDSMAN_URI, digest: digest ?? (await sealOf(text)), size: text.length }],
    },
  ])

describe('the roll', () => {
  it('lists a deed with the seal on its own file', async () => {
    const roll = rollOf(await listing())

    expect(roll).toHaveLength(1)
    expect(swordsmanDeed(roll)?.digest).toBe(await sealOf(text))
  })

  it('is empty when the tower showed the owl nothing, or something that is not a roll', () => {
    expect(rollOf('[]')).toEqual([])
    expect(rollOf('not json')).toEqual([])
    expect(rollOf('{"skills": []}')).toEqual([])
    expect(swordsmanDeed([])).toBeUndefined()
  })

  it('leaves off a deed with no seal for its own file', () => {
    const bare = JSON.stringify([{ uri: SWORDSMAN_URI, frontmatter: { name: 'swordsman' }, resources: [] }])

    expect(rollOf(bare)).toEqual([])
  })
})

describe('the seal', () => {
  it('matches the text it was made from, and no other', async () => {
    const seal = await sealOf(text)

    expect(seal).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(await sealMatches(text, seal)).toBe(true)
    expect(await sealMatches(`${text} tampered`, seal)).toBe(false)
  })

  it('agrees with the digest the tower computes over the real deed', async () => {
    const { readFileSync } = await import('node:fs')
    const { createHash } = await import('node:crypto')
    const file = readFileSync(new URL('../../../mcp/skills/swordsman/SKILL.md', import.meta.url))

    expect(await sealOf(file.toString('utf8'))).toBe(
      `sha256:${createHash('sha256').update(file).digest('hex')}`,
    )
  })
})

describe("the swordsman's deed, the file the tower serves", () => {
  const file = readFileSync(new URL('../../../mcp/skills/swordsman/SKILL.md', import.meta.url), 'utf8')

  it('is shown only to swordsmen, by the group the policy and the Oracle use', () => {
    expect(file).toMatch(new RegExp(`^access: ${GROUPS.swordsmen}$`, 'm'))
    expect(file).toMatch(/^name: swordsman$/m)
  })

  it('teaches the spin from its first section, which the Captain reads out in the game', () => {
    const lesson = lessonOf(file)

    expect(lesson.length).toBeGreaterThanOrEqual(3)
    expect(lesson.join(' ')).toContain(SPIN_KEY.name)
    expect(lesson.join(' ')).toContain('steel sword')
    expect(lesson.every((paragraph) => !paragraph.includes('\n'))).toBe(true)
  })

  it('leaves the front matter and the certificate out of what is read out', () => {
    const lesson = lessonOf(file).join(' ')

    expect(lesson).not.toContain('access:')
    expect(lesson).not.toContain('Let it be known')
    expect(lessonOf('no headings at all')).toEqual([])
  })
})
