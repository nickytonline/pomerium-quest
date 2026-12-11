// What the owl reads from the Scholar's Tower, and the check the host makes before it trusts a deed. Pure
// logic, so it is tested apart from the story that tells it.
import { Option, Schema } from 'effect'

/** The swordsman's deed: its SKILL.md, by the URI the tower lists it under. */
export const SWORDSMAN_SKILL = 'swordsman'
export const SWORDSMAN_URI = 'skill://swordsman/SKILL.md'

/** One deed on the tower's roll, with the seal the tower promises its text carries. */
export interface RollEntry {
  readonly name: string
  readonly uri: string
  /** `sha256:` and the hex digest of the deed's bytes. */
  readonly digest: string
  readonly size: number
}

const Roll = Schema.Array(
  Schema.Struct({
    uri: Schema.String,
    frontmatter: Schema.Struct({ name: Schema.String }),
    resources: Schema.Array(
      Schema.Struct({ uri: Schema.String, digest: Schema.String, size: Schema.optional(Schema.Number) }),
    ),
  }),
)

/**
 * The deeds on a `skills/list` answer, as the perch hands it back (the JSON of its `skills` array). A deed with
 * no digest for its own file has no seal to check, so it is left off the roll rather than trusted unchecked.
 */
export function rollOf(text: string): readonly RollEntry[] {
  const roll = Option.getOrElse(Schema.decodeUnknownOption(Schema.fromJsonString(Roll))(text), () => [])

  return roll.flatMap((skill) => {
    const file = skill.resources.find((resource) => resource.uri === skill.uri)

    return file
      ? [{ name: skill.frontmatter.name, uri: skill.uri, digest: file.digest, size: file.size ?? 0 }]
      : []
  })
}

/** The roll's entry for the swordsman's deed, if the tower showed it to this owl. */
export const swordsmanDeed = (roll: readonly RollEntry[]) =>
  roll.find((entry) => entry.name === SWORDSMAN_SKILL && entry.uri === SWORDSMAN_URI)

/** The digest of a deed's text, in the form the roll lists it: `sha256:` and hex. */
export async function sealOf(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  const hex = [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('')

  return `sha256:${hex}`
}

/** Whether the text the owl fetched is the text the roll promised: the host's check before it trusts a skill. */
export const sealMatches = async (text: string, digest: string) => (await sealOf(text)) === digest

/**
 * What a deed teaches, as plain paragraphs: the first `##` section of its SKILL.md, with each paragraph or list
 * on one line. The game has the Captain read these out, so a player is told what the file says and a real MCP
 * client reads the very same file.
 */
export function lessonOf(markdown: string): readonly string[] {
  const body = markdown.replace(/^---\n[\s\S]*?\n---\n/, '')
  const lesson = body.split(/^## .*$/m)[1]

  if (!lesson) return []

  return lesson
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) =>
      block
        .split('\n')
        .map((line) => line.trim())
        .join(' '),
    )
}
