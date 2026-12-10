import { describe, expect, it } from 'vite-plus/test'
import { SWORDSMAN_URI, rollOf, sealMatches, sealOf, swordsmanDeed } from './skills.ts'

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
