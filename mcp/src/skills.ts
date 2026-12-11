// The Scribe's Tower: the MCP server chapter three's owl visits for skills. A skill is a folder under
// mcp/skills/ whose SKILL.md frontmatter names the group allowed to see it (`access`). The Skills extension
// of the MCP SDK answers `skills/list` and `skills/get`; this file only decides, per caller, what it may
// show. Pomerium decides whether a call reaches the tower at all.
import type { Skill, SkillFiles, SkillSource } from '@modelcontextprotocol/server/ext/skills'
import { SkillCatalog, SkillsExtension } from '@modelcontextprotocol/server/ext/skills'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { Verified } from './identity.ts'

/** The group a skill's frontmatter says may see it; a skill that names none is shown to no one. */
const accessOf = (skill: Skill): string | null => {
  const access = z.string().safeParse(skill.frontmatter.access)

  return access.success ? access.data : null
}

/** The skills on the shelf, loaded once from storage with their digests checked by the SDK. */
export async function loadShelf(files: SkillFiles) {
  const catalog = await SkillCatalog.load(files, { strict: true })

  return { entries: catalog.entries, files }
}

export type Shelf = Awaited<ReturnType<typeof loadShelf>>

/** What this caller's groups let them see. Someone Pomerium didn't vouch for sees nothing. */
const visibleTo = (shelf: Shelf, verified: Verified): readonly Skill[] => {
  if (!verified.ok) return []

  const { groups } = verified.caller

  return shelf.entries.filter((skill) => {
    const access = accessOf(skill)

    return access !== null && groups.includes(access)
  })
}

const sourceFor = (shelf: Shelf, verified: Verified): SkillSource => {
  const visible = () => visibleTo(shelf, verified)
  const root = (uri: string) => uri.replace(/^skill:\/\//, '')

  return {
    list: async () => ({ skills: [...visible()] }),
    get: async (uri) => visible().find((skill) => skill.uri === uri),
    // Files are read only from skills the caller can see, so a guessed URI reveals nothing.
    read: async (uri) => {
      const skill = visible().find(
        (candidate) =>
          candidate.resources !== 'dynamic' && candidate.resources.some((file) => file.uri === uri),
      )

      if (!skill) return undefined

      const bytes = await shelf.files.read(root(uri))

      return { text: new TextDecoder().decode(bytes), mimeType: 'text/markdown' }
    },
  }
}

/** Serves the shelf's skills on `server` for one request: the catalog is built from who is asking. */
export function registerSkills(server: McpServer, shelf: Shelf, verified: Verified): void {
  new SkillsExtension({ source: sourceFor(shelf, verified) }).attach(server)
}
