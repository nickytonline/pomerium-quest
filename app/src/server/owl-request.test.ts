import { describe, expect, it } from 'vite-plus/test'
import { OWL_TOOLS, TOWER_PATH, MCP_PATH } from '../game/owl.ts'
import { read } from './perch.ts'
import { owlTarget } from './owl-request.ts'

describe('the owl’s requests', () => {
  it('keep tool flights on the Aviary’s path, as they were', () => {
    expect(owlTarget({ method: 'tools/list' })).toEqual({
      path: MCP_PATH,
      rpc: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    })
    expect(owlTarget({ method: 'tools/call', tool: OWL_TOOLS.whoami }).rpc).toMatchObject({
      params: { name: 'whoami', arguments: {} },
    })
  })

  it('send skills requests to the Scribe’s Tower', () => {
    expect(owlTarget({ method: 'skills/list' }).path).toBe(TOWER_PATH)
    expect(owlTarget({ method: 'skills/get', uri: 'skill://swordsman/SKILL.md' })).toMatchObject({
      path: TOWER_PATH,
      rpc: { method: 'skills/get', params: { uri: 'skill://swordsman/SKILL.md' } },
    })
    expect(owlTarget({ method: 'resources/read', uri: 'skill://swordsman/SKILL.md' })).toMatchObject({
      path: TOWER_PATH,
      rpc: { method: 'resources/read', params: { uri: 'skill://swordsman/SKILL.md' } },
    })
  })
})

describe('what the owl reads back', () => {
  const url = 'https://aviary.example/library'

  it('shows the roll of skills, empty or not, as a result', () => {
    expect(read(200, JSON.stringify({ result: { skills: [] } }), url)).toEqual({
      kind: 'result',
      text: '[]',
      failed: false,
    })
    expect(
      read(200, JSON.stringify({ result: { skill: { uri: 'skill://a/SKILL.md' } } }), url),
    ).toMatchObject({
      kind: 'result',
      text: expect.stringContaining('skill://a/SKILL.md'),
    })
  })

  it('hands back a skill file’s text untouched, so its digest can be checked', () => {
    const text = '---\nname: swordsman\n---\n\nLet it be known.\n'

    expect(
      read(200, JSON.stringify({ result: { contents: [{ uri: 'skill://a/SKILL.md', text }] } }), url),
    ).toEqual({
      kind: 'result',
      text,
      failed: false,
    })
  })

  it('still reads a refusal from Pomerium', () => {
    expect(read(200, JSON.stringify({ error: { message: 'forbidden' } }), url)).toMatchObject({
      kind: 'refused',
    })
  })
})
