# PRD: Chapter three, the Knights' Library (skills over MCP)

Status: plan only, nothing built. Working title; "Knight in training" is the other candidate.

Chapter two taught that an MCP server is a Pomerium route, and that the route's policy decides which owl gets
in and which tools it may call. Chapter three teaches the next idea: an MCP server can hand an agent _skills_,
which are guidance and abilities, and which skills it gets depends on who Pomerium says is asking.

## What stays as it is

Chapter one's steel sword is an item. It breaks the rocks because it is stronger than the wooden sword, and no
skill is involved. Chapter three starts with the player armed, a knight, and holding the owl from chapter two.

## The parallel to real MCP

The game follows how skills over MCP really work, so what the player does is what an agent does:

1. The owl asks the library what skills it has (`list_skills`, or `skills/list` for clients that support the
   Skills extension).
2. The catalog depends on the caller's verified groups, from the same Pomerium JWT chapter two's Aviary
   already checks. No groups, an empty catalog.
3. The owl fetches a skill (`get_skill`, or `skills/get`). Reading a skill does not activate it: the host
   checks the skill's seal (the digest the manifest carries) and approves it first. In the game the player
   breaks the seal.
4. The skill changes what the player can do.

## The second server

The library is a second MCP server, so the owl now visits two. It is a new path on the Aviary's Node process
(for example `/library`), with its own Pomerium route and policy, not a second deployment. The Aviary's
route admits falconers' owls; the library's admits any signed-in owl and shows each only its own skills, so
the two routes have different jobs.

Both layers apply. The server filters the catalog by group, ported from `group-skills-mcp` (a `SKILL.md`
frontmatter `access:` names the group). The route's policy can still deny a skill by name.

The owl is still the client: `app/src/server/perch.ts` already sends the requests, and `list_skills` and
`get_skill` are plain `tools/call` requests, so the owl needs no SDK support for the Skills extension.

## Places and people

Each job has its own messenger. The Captain does the in-person parts, the owl goes where distance matters, and
the Scholar holds the lessons. An owl fetching something for a player in the same room would be silly, so the
server is somewhere the player can't just walk to.

- **The Knights' Grounds** lie beyond the Eyrie, chapter two's last gate, so chapter three comes after chapter
  two and the player is a knight with an owl, a keyholder and Mochi's friend. The grounds' gate asks what the
  Eyrie asks (the keep's checks, falconers and keyholders). The yard, the barracks and the tower are inside.
- **The Champion's Gate** closes the grounds at their far end and ends the quest, as the keep and the Eyrie end
  their chapters: one rule, every check must pass. It asks for everything both chapters earn, and swordsmen.
  It asks for the claim, not the spin attack, so the gate and the skill stay separate. Passing it plays the
  celebration. Chapter two's reunion with Mochi no longer ends the quest.
- **The Knights' Guild** is chapter one's: the Captain runs it and knights the player. It stays as it is.
- **The training yard** is new. It has practice dummies for the drills, and the Captain is here. When a drill
  is done the Captain vouches in person and the Oracle adds the player to the skill's group (as in chapter
  one). The Captain says it aloud: "You are a swordsman now." That is the claim: it changes who the player
  is, not yet what they can do.
- **The Scholar's Tower** is new, and it is the skills server, the second MCP route. It stands in the Knights'
  Grounds, far from the yard, at the end of the road. The Scholar, a person who writes every deed (not the `scholars` group, and not a Pomerium claim), keeps it. The tower's door is
  the Pomerium route, and the Scholar reads out only the deeds the owl's token allows.
- **The Captain dispatches the owl:** "I'll send your owl to the Scholar." The player doesn't operate a perch.
  The owl flies to the tower, where the Scholar reads its token, shows the roll (`skills/list`) and fastens one
  deed (`skills/get`) to the owl, which flies back with it. These are reads, not errands. In the story the
  Scholar gives and the owl carries; the calls are the owl's, and the Pomerium tab shows them as that.
- **The Captain presents the deed** to the player, who is now a swordsman. The Captain checks the seal and
  hands it over, which is the host approving the skill before it activates. The player reads it and the
  skill unlocks.
- If the session still holds the old claims, the Scholar has no deed on the roll for the owl. The owl returns
  empty-handed and the player refreshes their session, as in chapter one.

## How many skills

Three, shipped one at a time. Each is a different kind of ability, so the chapter isn't only fighting, and
each is earned by its own deed and its own group claim. That keeps every skill a real lesson in groups:

| Skill       | Kind      | What changes                                            | Earned by (sketch)                             | Group       |
| ----------- | --------- | ------------------------------------------------------- | ---------------------------------------------- | ----------- |
| Spin attack | Combat    | A sweeping hit that fells something bigger than a slime | Training with the dummies in the Knights' yard | swordsmen   |
| Swimming    | Traversal | Water tiles become walkable, opening a new area         | A lifeguard vouches after a task               | swimmers    |
| Scroll lore | Knowledge | Signs and runes the player couldn't read now show text  | The scholars' test                             | lorekeepers |

Names, deeds and groups are placeholders. The order is the build order: spin attack first, because it needs a
bigger monster to prove itself on, then swimming, which only changes tile rules, then scroll lore.

## How a skill is acquired

The same loop chapter two already runs for `deliver_letter`:

1. The player does the deed in the game.
2. The Oracle adds them to the skill's group.
3. The player refreshes their session so the token carries the new `groups` claim.
4. The owl lists the library: the new skill is now in the catalog.
5. The owl fetches it, the player approves the seal, and the skill activates.

Quest progress for the chapter is an XState machine like `owl-machine.ts`: add stages and events there, not
flags in the store.

## What each piece costs

- **Spin attack:** the one real engine change. A new input on keyboard and touch, an animation, a sound, a
  bigger monster, and updates to the in-game hint, the intro text in `content.ts` and the README together.
- **Swimming:** water tiles and a new area in `scene.ts`; no new input.
- **Scroll lore:** content in `content.ts`; no engine change.
- **Library server:** a second path, a `skills/` folder, the catalog filter, and a route in `zones.ts` and
  `render.ts`. After changing `mcp/`, run `./quest deploy`, then `./quest test`.

## Later: tasks and events

The owl is really a long-running errand: you send it off and it comes back later. MCP tasks fit that (start a
call, get a handle, check on it, fetch the result), and MCP events fit things the server announces on its
own, like a bell. Both are separate ideas, SDK support is thin, and neither belongs in this chapter. Check
the current spec before planning either.

## Open questions

- Is the spin attack bound to a new key, or does it replace the plain swing's second press?
- Does a non-knight ever see the library, or is the route closed to them? (The plan above shows them an empty
  catalog, which is the better lesson.)
- Does losing a group (starting over) take the skills back? It should, since the catalog is computed per
  request.

## Arcs

Chapter three is several arcs, each repeating the loop above and changing one thing. Build them in order; the
chapter can ship after the first.

1. **The swordsman** (build first): the whole loop. Drill in the yard, the Captain vouches, the owl flies to
   the Scholar's Tower, the Captain presents the deed, the player breaks the seal and the spin attack unlocks.
   A first visit before the session refreshes comes back empty-handed.
2. **The swimmer** (tabled): chapter one's ponds taught wading. A coach teaches swimming, and it takes about
   five tries, with rests; the player never drowns but only gets so far each time. It opens deep water and
   a new catalog entry, and the catalog shows only what the player's claims allow.
3. **The lorekeeper**: a skill that needs two claims at once, to show policy combining conditions.
4. **The forbidden skill**: the route denies one skill by name to all but a distinguished knight, like the
   Aviary's `open_` tools.
