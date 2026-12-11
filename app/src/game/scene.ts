// The overworld: tile map, grid movement, sword, monsters. Talking, reading and asking guards are
// delegated to story.ts; this file only moves things around and draws them.
import * as Phaser from 'phaser'
import { startPlayer } from './player-machine.ts'
import { SHEETS } from './sheets.ts'
import { sfx } from './sound.ts'
import { KNIGHT_QUOTA, defeated, hasSteel, type MonsterKind } from './quest-machine.ts'
import { houseStage, type HouseStage } from './house-machine.ts'
import { mochisOwlFound, owlAtLeast, owlStage } from './owl-machine.ts'
import { catchOwl, readAviarySign, visitCage, visitPerch } from './owl-story.ts'
import { drillDummy } from './skills-story.ts'
import {
  SPIN_COOLDOWN_MS,
  SPIN_KEY,
  DEMO_SPIN_MS,
  SPIN_MS,
  canSpin,
  spinDamage,
  spinTiles,
  swordDamage,
  turnsAside,
} from './spin.ts'
import { OWL_TOOLS } from './owl.ts'
import { CAGE_FLIGHT_MS, FLIGHT_MS, TOWER_FLIGHT_MS, type PerchPhase } from './perch.ts'
import {
  currentLetter,
  enterHouse,
  doorRefusesYou,
  lockedDoorDenied,
  readHouseSign,
  readLetter,
  readTable,
  slimeKnocks,
  travelerWelcome,
  visitorWelcome,
  youRefused,
} from './house-story.ts'
import { MAX_HP, buzz, quest, type Dir } from './store.ts'
import {
  drinkFromFountain,
  eatFish,
  enterGate,
  knockedOut,
  meetPhish,
  openChest,
  readAnvil,
  readBook,
  readSign,
  DAWN_MS,
  goToBed,
  readWorkbench,
  talk,
} from './story.ts'
import {
  BOARD_TILES,
  FALCONER_BARE_FRAME,
  GUARD_FRAME,
  HOUSE,
  MAP_HEIGHT,
  MAP_WIDTH,
  NPC_FRAME,
  PHISH_FRAME,
  PLAYER_TERRAIN,
  FOUNTAIN_FRAMES,
  TILE,
  TILE_PX,
  WALKABLE,
  isFountain,
  buildWorld,
  inGrounds,
  inHouse,
  goesToBed,
  nearestBed,
  BEDS,
  NPC_BEDS,
  regionAt,
  same,
  type Gate,
  type GateRequest,
  type NpcId,
  type Perch,
  type Point,
} from './world.ts'

const T = TILE_PX
const STEP_MS = 140
const VIEW = { width: BOARD_TILES.cols * T, height: BOARD_TILES.rows * T }

const STEP: Record<Dir, Point> = {
  down: { x: 0, y: 1 },
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  left: { x: -1, y: 0 },
}

const OPPOSITE: Record<Dir, Dir> = { down: 'up', up: 'down', right: 'left', left: 'right' }
const DOG_FRAME: Record<Dir, number> = { down: 0, up: 3, right: 6, left: 9 }

const DIR_KEYS: Record<Dir, readonly string[]> = {
  up: ['UP', 'W'],
  down: ['DOWN', 'S'],
  left: ['LEFT', 'A'],
  right: ['RIGHT', 'D'],
}

type Action = Dir | 'interact' | 'attack' | 'spin'

const KEY_ACTIONS = new Map<string, Action>([
  ['ArrowUp', 'up'],
  ['KeyW', 'up'],
  ['ArrowDown', 'down'],
  ['KeyS', 'down'],
  ['ArrowLeft', 'left'],
  ['KeyA', 'left'],
  ['ArrowRight', 'right'],
  ['KeyD', 'right'],
  ['KeyE', 'interact'],
  ['Enter', 'interact'],
  ['Space', 'attack'],
  ['KeyJ', 'attack'],
  [SPIN_KEY.code, 'spin'],
])

const DIRS: readonly Dir[] = ['down', 'up', 'right', 'left']

const SWORD_ANGLE: Record<Dir, number> = { up: 0, right: 90, down: 180, left: 270 }

/** Facing up or down, the sword pivots at its grip (row 14 of 16) and sweeps from the dog's side across the front. */
const SWORD_GRIP = 14 / 16
const SWING = { from: 100, to: -50, ms: 160 }

/** What a player hears when the game has lost their session somewhere they could only be with one. */
const LOST_SESSION = 'Something went wrong and your session was lost, so you start again in Hearth Village.'

const ITEM = {
  swordWood: 0,
  swordSteel: 1,
  owl: 7,
  owlBlink: 8,
  mochisOwl: 9,
  owlWingsUp: 10,
  owlWingsDown: 11,
  mochisOwlWingsUp: 12,
  mochisOwlWingsDown: 13,
  cage: 14,
  cageOpen: 15,
  keeperNo: 16,
  keeperYes: 17,
  deedScroll: 18,
}

/** Each kind of owl's frames: sitting, and with its wings up and down, which a flight swaps to make it flap. */
const OWL_FRAMES = {
  brown: { rest: ITEM.owl, up: ITEM.owlWingsUp, down: ITEM.owlWingsDown },
  white: { rest: ITEM.mochisOwl, up: ITEM.mochisOwlWingsUp, down: ITEM.mochisOwlWingsDown },
} as const

/** How long the owl's eyes stay shut, and the shortest and longest it waits between blinks. */
const OWL_BLINK = { shut: 140, every: [2200, 6000] } as const

/** Where the owl sits on the dog, from the dog's center, and how high above that its hop starts. */
const OWL_SEAT = { x: 5, y: -8, hop: 14 }

/** Mochi's owl rides on the dog's other side, and on the same shoulder of Mochi once it's back with them. */
const MOCHIS_OWL_SEAT = { x: -5, y: -8 }

/** Where an owl lands on the cage's roof, from the middle of the cage. */
const CAGE_ROOF = { x: 0, y: -9 }

/** The keeper's answer to an owl: where it shows above the keeper, and their nod or shake of the head. */
const KEEPER_ANSWER = { lift: 14, nod: 3, shake: 2, ms: 90 }

/** Where the Falconer's owl sits on their glove, from the middle of the Falconer. */
const FALCONERS_GLOVE = { x: -6, y: 0 }

/** Mochi's owl flies to Mochi once the dog carrying it is within this many tiles. */
const MOCHIS_OWL_REACH = 2

/** How far the Scholar leans toward the owl on the perch to tie the deed on, in the game's pixels. */
const SCHOLAR_LEAN = 5

/** The owl hops away when the player comes within this many tiles of it, and how long and high a hop is. */
const OWL_SHY = { tiles: 2, ms: 520, lift: 18 }

/** The owl's feet meet a perch's crossbar this far below the tile's center. */
const PERCH_BAR = { y: 1 }

/**
 * The owl's flights around a perch: how long it takes to hop on and to fly back to the dog's shoulder, how
 * high it arcs, how far sideways it ends up and how wide it swoops on its way off the screen, and how many
 * tiles the dog walks from the perch before the owl follows.
 */
const OWL_FLIGHT = { hopMs: 320, homeMs: 700, lift: 10, drift: 48, swoop: 46, leash: 2 }

/**
 * The point `t` of the way from one point to another, in whole pixels. The longer direction counts the
 * steps and the shorter one keeps to its line, so the two never step on different frames.
 */
function stepAlong(
  from: { readonly x: number; readonly y: number },
  to: { readonly x: number; readonly y: number },
  t: number,
) {
  const dx = Math.round(to.x) - from.x
  const dy = Math.round(to.y) - from.y
  const reach = Math.max(Math.abs(dx), Math.abs(dy))

  if (reach === 0) return from

  const steps = Math.round(reach * t)

  return { x: from.x + Math.round((dx * steps) / reach), y: from.y + Math.round((dy * steps) / reach) }
}

/** How long each beat of the owl's wings lasts while it flies. */
const WINGBEAT_MS = 90

/** Rows of the dog's frame left above the waterline while swimming: head and collar. */
const SWIM_DEPTH = 11

/** Shaking dry after a swim: a pause, then this many swings, each shifting the dog up to `reach` pixels. */
const SHAKE = { delayMs: 250, swings: 9, swingMs: 55, reach: 2 }

/** A monster's bite takes a full heart (health counts half hearts). */
const HIT_DAMAGE = 2

/** Fish swim in each pond, at most FISH_MAX at a time; a new one arrives FISH_RESPAWN_MS after one is eaten. */
const PONDS: readonly Pond[] = [
  { x0: 2, y0: 25, x1: 4, y1: 27 },
  { x0: 2, y0: 5, x1: 5, y1: 7 },
]

const FISH_MAX = 2
const FISH_RESPAWN_MS = 30_000
const FISH_FRAME = 5

/** A phish within `reach` steps calls out to the player, at most once every `ms`. */
const PHISH_CALL = { reach: 3, ms: 20_000 }

/** Monsters never leave the fields. */
const FIELDS = { x0: 1, y0: 1, x1: 15, y1: 16 }

/** How often a slime on the doorstep may try the player's door. */
const SLIME_KNOCK_MS = 15_000

/** Where a slime Pomerium lets in appears, just inside the door: here, or failing that the next one. */
const SLIME_IN: readonly Point[] = [
  { x: 5, y: 13 },
  { x: 6, y: 12 },
]

/** The traveler roams the fields and, every so often, tries the player's door to get at the bread. */
const TRAVELER = {
  stepMs: 300,
  /** Roaming, a pause of between one and two of these before each step. */
  roamMs: 900,
  /** The first visit comes soon after the game starts; after that, one a minute, counted from setting out. */
  firstVisitMs: 15_000,
  visitMs: 60_000,
  biteMs: 1_200,
  /** Bites to finish each quarter of the loaf. */
  bitesPerPiece: 2,
  /** How long the traveler looks at an empty table before giving up. */
  emptyTableMs: 1_500,
  /** How many times a blocked step is tried again before the traveler finds another way. */
  patience: 4,
}

/** The table as the loaf goes, by how many quarters are left. */
const LOAF: readonly number[] = [
  TILE.tableCrumbs,
  TILE.tableHeel,
  TILE.tableHalf,
  TILE.tableBitten,
  TILE.tableBread,
]

const WHOLE_LOAF = LOAF.length - 1

/**
 * Crumbs in the loaf's colors: 1 crust, 2 crumb, 3 the pale inside. Each is a chunky pixel shape, so
 * they read as bread at the game's scale.
 */
const CRUMBS: readonly (readonly string[])[] = [['32', '21'], ['3', '2'], ['23'], ['.3', '21'], ['2']]

const CRUMB_PALETTE = new Map([
  ['1', '#8a5a24'],
  ['2', '#c98a3c'],
  ['3', '#e3b06a'],
])

const CRUMB_LINGER_MS = 4_000

/** A bite of the loaf on its way to the traveler's mouth: crust round a pale inside, in CRUMBS' colors. */
const MORSEL: readonly string[] = ['.11.', '1332', '1322', '.21.']

/** How a bite goes: up from the table to the mouth, held there while it's chewed. */
const MORSEL_LIFT_MS = 200
const MORSEL_CHEW_MS = 450

/** Most bites go down whole; this share of them drops a crumb. */
const CRUMB_CHANCE = 0.35

/** How long after the last of the loaf is eaten until a fresh one is on the table. */
const NEW_LOAF_MS = 90_000

/** A crumb hops out and falls in this many jerky steps, like a sprite on old hardware. */
const CRUMB_FRAMES = 5

/** Each kind's first frame in items.png (two frames each), hit points and name. */
/** Chapter three's armoured slime is the bot slime in steel grey. It isn't a chapter-one kind, so it never counts for the Captain. */
type MonsterType = MonsterKind | 'armoured'

const MONSTER: Record<
  MonsterType,
  { readonly frame: number; readonly hp: number; readonly name: string; readonly tint?: number }
> = {
  bot: { frame: 3, hp: 2, name: 'Bot slime' },
  armoured: { frame: 3, hp: 4, name: 'Armoured slime', tint: 0x8fa3b8 },
}

/**
 * What the traveler is doing: roaming the fields, walking to the doorstep, asking Pomerium to let them
 * in, walking to the table, eating, walking back out, or being shown out by a guard.
 */
type TravelerPlan = 'roam' | 'visit' | 'knock' | 'enter' | 'eat' | 'leave' | 'escorted'

interface Traveler {
  plan: TravelerPlan
  /** The steps left to where the plan takes them. */
  path: Point[]
  moving: boolean
  nextMoveAt: number
  /** Unset until the first frame, since the scene's clock doesn't start at zero. */
  nextVisitAt: number | undefined
  nextBiteAt: number
  bites: number
  blocked: number
}

interface Pond {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

interface Fish {
  readonly sprite: Phaser.GameObjects.Sprite
  readonly pond: Pond
  x: number
  y: number
  nextMoveAt: number
  moving: boolean
}

interface Monster {
  readonly kind: MonsterType
  /** Field monsters roam the fields, armoured ones the Knights' Grounds; one Pomerium let into the player's house stays inside it. */
  home: 'fields' | 'grounds' | 'house'
  readonly sprite: Phaser.GameObjects.Sprite
  x: number
  y: number
  hp: number
  nextMoveAt: number
  moving: boolean
  /** Being led out of the house by a guard, so it doesn't wander off on its own. */
  held: boolean
}

/**
 * A guard stands at `post`, the tile in front of its gate, until Pomerium allows the player; then they
 * step aside and stand at `spot` until the player is through.
 */
interface Guard {
  readonly gate: Gate
  readonly post: Point
  readonly sprite: Phaser.GameObjects.Sprite
  spot: Point
}

/** A phish stands still, dressed as the Oracle; `index` is its place in the world's list. */
interface Phish {
  readonly index: number
  readonly sprite: Phaser.GameObjects.Sprite
  readonly x: number
  readonly y: number
  calledAt: number
}

const center = (tile: number) => tile * T + T / 2
const keyOf = (p: Point) => `${p.x},${p.y}`
const inFields = (p: Point) => p.x >= FIELDS.x0 && p.x <= FIELDS.x1 && p.y >= FIELDS.y0 && p.y <= FIELDS.y1
const isDoorstep = (p: Point) => same(p, HOUSE.doorstep)
const isSeat = (p: Point) => same(p, HOUSE.seat)

/** Where the traveler eats: their spot above the table, or failing that any tile beside it. */
const atTable = (p: Point) =>
  inHouse(p) && (same(p, HOUSE.seat) || Math.abs(p.x - HOUSE.table.x) + Math.abs(p.y - HOUSE.table.y) === 1)

/** A new game's loaf is whole, unless the bread letter has already said the traveler ate it. */
const loafFor = (stage: HouseStage) => (stage === 'unowned' || stage === 'slimes' ? WHOLE_LOAF : 0)

/** Anything that walks from tile to tile: a townsperson, a monster, a guard. */
interface Body {
  x: number
  y: number
  readonly sprite: Phaser.GameObjects.Sprite
}

/** Someone the door no longer lets in, and what to do with them once they're outside. */
interface Intruder {
  readonly body: Body
  readonly name: string
  /** How the guard's toast refers to them; the player hears it from the guard instead. */
  readonly pronoun: 'it' | 'them' | 'you'
  readonly release: () => void
  /** Called before each step they're led, to face and animate it. */
  readonly stepping?: (to: Point) => void
}

/** How long the Captain stays when they drop by. */
const CAPTAIN_STAYS_MS = 40_000

/** Where the Captain stands while visiting, just inside the door, to say hello. */
const CAPTAIN_SPOT = { x: 5, y: 11 }

/** Where a guard leaves an intruder: the path just past the doorstep. */
const OUTSIDE = { x: HOUSE.doorstep.x + 1, y: HOUSE.doorstep.y }

interface NpcSprite {
  readonly npcId: NpcId
  x: number
  y: number
  /** Gone from the map for the night: they are game data, so they walked off rather than going home. */
  away?: boolean
  /** Asleep in their own bed in their building for the night. */
  inBed?: boolean
  /** Sent off for the night, from the moment they start; cleared when they are back at their post. */
  retired?: boolean
  /** The Zs rising over them while they sleep. */
  zs?: Phaser.GameObjects.Text[] | undefined
  readonly sprite: Phaser.GameObjects.Sprite
}

export class KingdomScene extends Phaser.Scene {
  private readonly world = buildWorld()
  private map: Phaser.Tilemaps.Tilemap | undefined
  private player: Phaser.GameObjects.Sprite | undefined
  private sword: Phaser.GameObjects.Image | undefined
  private keys: Record<string, Phaser.Input.Keyboard.Key> = {}
  private pos: Point = { x: 0, y: 0 }
  /** Where the player was before their last step, to tell when they walk into the house. */
  private previous: Point = { x: 0, y: 0 }
  private dir: Dir = 'down'
  private readonly mode = startPlayer()
  private openGate: Guard | undefined
  private guards: Guard[] = []
  /** An item shown rising out of a chest until the player closes its dialog. */
  private shownItem: Phaser.GameObjects.Image | undefined
  private owl: Phaser.GameObjects.Image | undefined
  /** How far above its seat the owl is, while it hops onto the dog's shoulder. */
  private owlHop = 0
  /** Which of the world's owl spots the owl waits at, until it's caught. */
  private owlAt = 0
  /** The part of an errand the owl has been moved for, so each part starts once. */
  private owlPhase: PerchPhase | null = null
  /** The perch the owl is on, or flying an errand from, until it is back on the dog's shoulder. */
  private owlPerch: Perch | undefined
  /** Mochi's owl has flown from the dog to Mochi, where it stays. */
  private mochisOwlHome = false
  /** The perch the player last walked into, until they let go of the key or step away. */
  private bumpedPerch: Perch | undefined
  /** The owl is in the air, beating its wings, so it doesn't blink. */
  private owlFlapping = false
  /** The latest flight each bird was sent on, so an older one still under way gives up. */
  private flights = new Map<Phaser.GameObjects.Image, number>()
  /**
   * What the view follows on its way to the cage and back. It isn't the bird, whose swoop and wingbeats
   * would shake the whole map: it is a point on the straight line there, see `pan`.
   */
  private readonly lens = { x: 0, y: 0 }
  private panning: Phaser.Tweens.Tween | undefined
  /** The owl is off the dog's shoulder: flying an errand, or on a perch until the dog walks away. */
  private owlAloft = false
  private mochisOwl: Phaser.GameObjects.Image | undefined
  /** Mochi's owl is flying from its cage to the dog, so it isn't on the dog's back yet. */
  private mochisOwlAloft = false
  /** The cage Mochi's owl is kept in: shut over the owl, then open and empty. */
  private cage: Phaser.GameObjects.Image | undefined
  /** The Falconer's owl in flight. On the glove it is part of the Falconer's own picture. */
  private falconersOwl: Phaser.GameObjects.Image | undefined
  /** The swordsman's deed, tied to the Captain's owl's leg once the Scholar has written it, until it is home. */
  private deedScroll: Phaser.GameObjects.Image | undefined
  /** How far the Falconer's owl's errand had got when the scene last looked. */
  private cagePhase: 'out' | 'opening' | 'back' | 'done' | null = null
  /** Which way the Captain's owl is flying to or from the Scholar's Tower, as the scene last saw it. */
  private scholarPhase: 'out' | 'tying' | 'toCaptain' | 'handOver' | 'toPlayer' | 'back' | null = null
  private monsters: Monster[] = []
  /** The armoured slimes appear once the spin is learned; see spawnArmoured. */
  private armouredSpawned = false
  private fish: Fish[] = []
  private phish: Phish[] = []
  private shake: Phaser.Time.TimerEvent | undefined
  private seen = { interact: 0, attack: 0, spin: 0 }

  /** The scene's clock time from which the next spin is allowed. */
  private spinReadyAt = 0
  /** How many of the Captain's "show me" spins the scene has done, and whether the last frame had a spin ready. */
  private spinsShown = 0
  private spinWasReady: boolean | null = null
  /** Set while the character turns through all four ways during a spin, so standing idle doesn't undo it. */
  private turning = false

  /** While the dog sleeps in a bed: where, the night's dimming and the Zs above them. */
  private sleepers: { bed: Point; zs: Phaser.GameObjects.Text[] } | undefined

  /** The night's dimming, while the game waits for Pomerium to hear of new claims. */
  private nightDim: Phaser.GameObjects.Rectangle | undefined
  private pending = new Set<Action>()
  private lastArmourHint = 0
  private lastRockHint = 0
  /** The Oracle, appearing beside the player to sign them in again with new claims. */
  private visitingOracle: Phaser.GameObjects.Sprite | undefined
  /** Townsfolk, where they stand now. Only the traveler moves: around the fields and into the house. */
  private npcs: NpcSprite[] = []
  /** Counts nights, so a retiring townsperson can tell their night has already ended. */
  private nightId = 0
  private traveler: Traveler = {
    plan: 'roam',
    path: [],
    moving: false,
    nextMoveAt: 0,
    nextVisitAt: undefined,
    nextBiteAt: 0,
    bites: 0,
    blocked: 0,
  }
  /** The guard who shows unwelcome visitors out of the house, and waits by the nearest gate between times. */
  private houseGuard: Body | undefined
  private escorting = false
  /** New rules came in while the guard was busy, so they check the house again once they're done. */
  private recheckAgain = false
  /** The Captain, a knight, drops by when new door rules let knights in: at the guild, on the way, or in. */
  private captain: 'guild' | 'visiting' | 'inside' | 'shownOut' = 'guild'
  /** Whether the door let the Captain in last time the house checked, so they only visit when that changes. */
  private captainWasWelcome = false
  /** Quarters of the loaf left on the table. */
  private bread = 0
  /** When a fresh loaf turns up, once the last one is gone. */
  private newLoafAt: number | undefined
  /** The tile the player is stepping onto, until they arrive. */
  private walkingTo: Point | undefined
  /** A slime is asking Pomerium to let it into the player's house, or did so recently. */
  private slimeKnockedAt = -Infinity
  private stopWatching: (() => void) | undefined

  constructor() {
    super('kingdom')
  }

  preload() {
    const frames = { frameWidth: T, frameHeight: T }
    this.load.spritesheet('dog', SHEETS.dog, frames)
    this.load.spritesheet('items', SHEETS.items, frames)
    this.load.spritesheet('npcs', SHEETS.npcs, frames)
    this.load.image('tiles', SHEETS.tiles)
  }

  create() {
    const { progress, controls } = quest.get()
    this.pos = { x: progress.x, y: progress.y }
    this.previous = this.pos
    this.dir = progress.dir
    this.seen = { interact: controls.interact, attack: controls.attack, spin: controls.spin }

    for (const rock of progress.brokenRocks) {
      const [x = 0, y = 0] = rock.split(',').map(Number)
      this.setTile({ x, y }, TILE.cobble, false)
    }

    if (hasSteel()) this.setTile(this.world.chest, TILE.chestOpen, false)

    // A game saved where an older version of the Aviary's grounds had a room resumes just inside the keep.
    if (regionAt(this.pos) === 'The Aviary' && !this.standable(this.pos)) {
      this.pos = this.world.aviaryEntry
      this.previous = this.pos
      quest.progress({ x: this.pos.x, y: this.pos.y })
    }

    const map = this.make.tilemap({ data: this.world.tiles, tileWidth: T, tileHeight: T })
    const tileset = map.addTilesetImage('tiles')

    if (!tileset) throw new Error('tileset failed to load')
    map.createLayer(0, tileset, 0, 0)
    this.map = map
    this.animateFountain()
    this.animateOwl()

    this.npcs = this.world.npcs.map((npc) => ({
      ...npc,
      // Above the crumbs on the floor.
      sprite: this.add.sprite(center(npc.x), center(npc.y), 'npcs', NPC_FRAME[npc.npcId]).setDepth(1),
    }))

    this.bread = loafFor(houseStage())
    this.dressHouse()

    this.guards = this.world.gates.map((gate) => {
      const post = this.postOf(gate)

      return {
        gate,
        post,
        spot: post,
        sprite: this.add.sprite(center(post.x), center(post.y), 'npcs', GUARD_FRAME),
      }
    })

    // A game saved mid-gateway resumes with that gate open and its guard already aside.
    const passing = this.guards.find((guard) => same(guard.gate, this.pos) || same(guard.post, this.pos))

    if (passing) this.letThrough(passing, false)

    for (const [kind, { frame }] of Object.entries(MONSTER))
      this.anims.create({
        key: kind,
        frames: this.anims.generateFrameNumbers('items', { frames: [frame, frame + 1] }),
        frameRate: 3,
        repeat: -1,
      })

    this.monsters = this.world.bots.map((spot) => this.spawnMonster('bot', spot))

    // The armoured slimes wait for the spin, since a plain sword can't hurt them: a knight who hasn't learned it
    // must never meet one while training.
    this.armouredSpawned = false
    this.spawnArmoured()

    this.phish = this.world.phish.flatMap((spot, index) =>
      progress.phishTurnedAway.includes(index)
        ? []
        : [
            {
              index,
              sprite: this.add.sprite(center(spot.x), center(spot.y), 'npcs', PHISH_FRAME),
              x: spot.x,
              y: spot.y,
              calledAt: -Infinity,
            },
          ],
    )

    this.anims.create({
      key: 'fish',
      frames: this.anims.generateFrameNumbers('items', { frames: [FISH_FRAME, FISH_FRAME + 1] }),
      frameRate: 4,
      repeat: -1,
    })

    for (const pond of PONDS) for (let i = 0; i < FISH_MAX; i++) this.spawnFish(pond)

    for (const dir of DIRS) {
      const base = DOG_FRAME[dir]
      this.anims.create({
        key: `walk-${dir}`,
        frames: this.anims.generateFrameNumbers('dog', { frames: [base + 1, base, base + 2, base] }),
        frameRate: 12,
        repeat: -1,
      })
    }

    this.player = this.add
      .sprite(center(this.pos.x), center(this.pos.y), 'dog', DOG_FRAME[this.dir])
      .setDepth(10)
    this.swim(this.tileAt(this.pos) === TILE.water)
    this.sword = this.add.image(0, 0, 'items', ITEM.swordWood).setVisible(false).setDepth(9)
    // Until it's caught, the owl waits out in the open; after that it rides on the dog's shoulder.
    const [roost = this.pos] = this.world.owlSpots
    this.owl = this.add.image(center(roost.x), center(roost.y), 'items', ITEM.owl).setDepth(12)

    const lost = this.world.mochisOwl
    this.mochisOwl = this.add.image(center(lost.x), center(lost.y), 'items', ITEM.mochisOwl).setDepth(12)
    // The cage is drawn over the owl in it. Once the owl is out, the cage stands open and empty.
    this.cage = this.add
      .image(center(lost.x), center(lost.y), 'items', mochisOwlFound() ? ITEM.cageOpen : ITEM.cage)
      .setDepth(13)
    this.falconersOwl = this.add.image(0, 0, 'items', ITEM.owl).setDepth(14).setVisible(false)
    // Over the owl that carries it, which flies at depth 12.
    this.deedScroll = this.add.image(0, 0, 'items', ITEM.deedScroll).setDepth(13).setVisible(false)
    this.perchOwl()
    // A game saved beside Mochi, or after chapter two's end, starts with their owl already back with them.
    this.homeMochisOwl({ fly: false })

    this.cameras.main.setBounds(0, 0, MAP_WIDTH * T, MAP_HEIGHT * T)
    this.cameras.main.startFollow(this.player, true)
    this.cameras.main.setRoundPixels(true)

    const keyboard = this.input.keyboard

    if (keyboard) {
      // SAFETY: addKeys with a comma list returns an object keyed by those names.
      this.keys = keyboard.addKeys('UP,DOWN,LEFT,RIGHT,W,A,S,D,E,ENTER,SPACE,J', false) as Record<
        string,
        Phaser.Input.Keyboard.Key
      >
      // Phaser handles these keys first, then stops the browser from scrolling the page.
      // (A page-level preventDefault would hide them from Phaser altogether.)
      keyboard.addCapture('UP,DOWN,LEFT,RIGHT,SPACE')
      // Queue presses as events so a tap shorter than a frame still counts. A press while the game waits
      // belongs to what it waits on: the board hears keys before the window's dialog handler does, so
      // without this the Enter that closes a dialog would also start the next interaction.
      keyboard.on('keydown', (event: KeyboardEvent) => {
        const action = KEY_ACTIONS.get(event.code)

        if (action && !event.repeat && !quest.isPaused()) this.pending.add(action)
      })

      // Keys are only heard while the board has focus, so a key let go after focus moved on is never
      // heard let go: release them all rather than walk on.
      const board = this.game.canvas.parentElement
      const letGo = () => keyboard.resetKeys()

      board?.addEventListener('focusout', letGo)
      this.events.once('destroy', () => board?.removeEventListener('focusout', letGo))
    }

    quest.setRegion(regionAt(this.pos))

    // A game saved inside the house resumes with the house standing and its visitors in place.
    if (inHouse(this.pos)) void this.cameHome()

    this.stopWatching = this.watchHouse()
    this.events.once('destroy', () => {
      this.mode.stop()
      this.stopWatching?.()
    })
  }

  /** Once caught, the owl rides on the dog's shoulder, and Mochi's owl, once found, on the other side. */
  private carryBirds() {
    const { owl, mochisOwl, player } = this

    if (!player) return

    if (owl && owlAtLeast('fledged') && !this.owlAloft)
      owl.setPosition(player.x + OWL_SEAT.x, player.y + OWL_SEAT.y - this.owlHop)

    if (mochisOwl && mochisOwlFound() && !this.mochisOwlHome && !this.mochisOwlAloft)
      mochisOwl.setPosition(player.x + MOCHIS_OWL_SEAT.x, player.y + MOCHIS_OWL_SEAT.y)
  }

  /**
   * Mochi's owl knows its own: once the dog carrying it comes near Mochi, it flies over and settles on
   * their shoulder. It stays there, since it only ever rode with the dog to get home.
   */
  private homeMochisOwl({ fly }: { readonly fly: boolean }) {
    const { mochisOwl } = this
    const mochi = this.world.npcs.find((npc) => npc.npcId === 'friend')

    if (!mochisOwl || !mochi || this.mochisOwlHome || !mochisOwlFound()) return

    const away = Math.max(Math.abs(mochi.x - this.pos.x), Math.abs(mochi.y - this.pos.y))

    if (away > MOCHIS_OWL_REACH && owlStage() !== 'reunited') return

    const seat = { x: center(mochi.x) + MOCHIS_OWL_SEAT.x, y: center(mochi.y) + MOCHIS_OWL_SEAT.y }

    this.mochisOwlHome = true

    if (!fly) {
      mochisOwl.setPosition(seat.x, seat.y)

      return
    }

    sfx('flutter')
    this.glide(mochisOwl, () => seat, OWL_FLIGHT.homeMs, { lift: OWL_FLIGHT.lift, sway: -OWL_FLIGHT.lift })
  }

  /** Where the owl waits while it's still to be caught: a tile the player can't walk onto. */
  private owlSpot(): Point | undefined {
    return owlAtLeast('fledged') ? undefined : this.world.owlSpots[this.owlAt]
  }

  /**
   * Flies the Falconer's owl as its errand to the cage goes: off the glove and away to the cage with the
   * request, then back to the glove once the cage is open, while Mochi's owl flies from the cage to the dog.
   * The flights are motion, so they are opt-in: without it each bird is simply where it ends up.
   */
  private syncCageErrand() {
    const phase = quest.get().falconersErrand?.phase ?? null

    if (phase === this.cagePhase) return

    const before = this.cagePhase
    this.cagePhase = phase

    const falconer = this.npcs.find((npc) => npc.npcId === 'falconer')
    const { falconersOwl, mochisOwl, cage, player } = this

    if (!falconer || !falconersOwl || !mochisOwl || !cage || !player) return

    const glove = { x: falconer.sprite.x + FALCONERS_GLOVE.x, y: falconer.sprite.y + FALCONERS_GLOVE.y }
    const curve = { lift: OWL_FLIGHT.lift, sway: OWL_FLIGHT.swoop }

    const moving = matchMedia('(prefers-reduced-motion: no-preference)').matches

    // Back on the glove, the owl is part of the Falconer's picture again, and the game looks at the dog.
    const land = () => {
      falconersOwl.setVisible(false)
      falconer.sprite.setFrame(NPC_FRAME.falconer)
      this.follow()
    }

    if (phase === 'out') {
      falconer.sprite.setFrame(FALCONER_BARE_FRAME)
      falconersOwl.setPosition(glove.x, glove.y).setVisible(true)

      // The game follows the owl to the cage, to see the keeper answer it.
      if (moving) this.pan(() => this.cageRoof(), CAGE_FLIGHT_MS.out)

      this.glide(falconersOwl, () => this.cageRoof(), CAGE_FLIGHT_MS.out, curve)
    } else if (phase === 'opening') {
      cage.setFrame(ITEM.cageOpen)
      this.keeperAnswers(true)
    } else if (phase === 'back' || (phase === 'done' && before !== 'back')) {
      // With motion off nothing waits between the owls setting off and landing, so a phase can go unseen.
      cage.setFrame(ITEM.cageOpen)
      this.mochisOwlAloft = true

      if (moving) this.pan(() => player, CAGE_FLIGHT_MS.back)

      this.glide(falconersOwl, () => glove, CAGE_FLIGHT_MS.back, curve, land)
      this.glide(
        mochisOwl,
        () => ({ x: player.x + MOCHIS_OWL_SEAT.x, y: player.y + MOCHIS_OWL_SEAT.y }),
        CAGE_FLIGHT_MS.back,
        { lift: curve.lift, sway: -curve.sway },
        () => {
          this.mochisOwlAloft = false
        },
      )
    } else if (phase === null && (before === 'out' || before === 'opening')) {
      // The errand came to nothing, so the owl comes back to the glove alone.
      if (moving) this.pan(() => player, OWL_FLIGHT.homeMs)

      this.glide(falconersOwl, () => glove, OWL_FLIGHT.homeMs, curve, land)
    }
  }

  /**
   * Flies the player's owl to the Scholar's Tower when the Captain sends it, and back to the dog's shoulder once
   * the deed is on it. The game follows the owl there and back. The flight is motion, so it is opt-in: without it
   * the owl stays on the dog's shoulder, and the story simply doesn't wait.
   */
  private syncScholarsOwl() {
    const phase = quest.get().scholarsOwl

    if (phase === this.scholarPhase) return
    this.scholarPhase = phase

    const { owl, player } = this

    if (!owl || !player || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return

    // The perch beside the Scholar, inside the tower, where the owl sits while the deed is written.
    const perch = () => this.barOf(this.world.scholarsPerch)
    const curve = { lift: OWL_FLIGHT.lift, sway: OWL_FLIGHT.swoop }

    if (phase === 'out') {
      this.owlAloft = true
      this.pan(perch, TOWER_FLIGHT_MS.out)
      this.glide(owl, perch, TOWER_FLIGHT_MS.out, curve)
    } else if (phase === 'tying') {
      this.tieDeedOn(owl)
    } else if (phase === 'toCaptain') {
      // To the Captain's shoulder, where the owl waits while the Captain takes the deed from its leg.
      const captain = this.npcs.find((npc) => npc.npcId === 'yardCaptain')

      const shoulder = () => ({
        x: (captain?.sprite.x ?? player.x) + OWL_SEAT.x,
        y: (captain?.sprite.y ?? player.y) + OWL_SEAT.y,
      })

      this.pan(shoulder, TOWER_FLIGHT_MS.toCaptain)
      this.glide(owl, shoulder, TOWER_FLIGHT_MS.toCaptain, { ...curve, sway: -curve.sway })
    } else if (phase === 'handOver') {
      this.deedScroll?.setVisible(false)
    } else if (phase === 'toPlayer') {
      this.pan(() => player, TOWER_FLIGHT_MS.toPlayer)

      this.glide(
        owl,
        () => ({ x: player.x + OWL_SEAT.x, y: player.y + OWL_SEAT.y }),
        TOWER_FLIGHT_MS.toPlayer,
        { lift: curve.lift / 2, sway: 0 },
        () => {
          this.owlAloft = false
        },
      )
    } else if (phase === 'back') {
      this.pan(() => player, TOWER_FLIGHT_MS.back)

      this.glide(
        owl,
        () => ({ x: player.x + OWL_SEAT.x, y: player.y + OWL_SEAT.y }),
        TOWER_FLIGHT_MS.back,
        { ...curve, sway: -curve.sway },
        () => {
          this.owlAloft = false
          this.deedScroll?.setVisible(false)
        },
      )
    } else {
      // Home, or the errand came to nothing: the owl is back on the shoulder and the view is on the dog.
      this.owlAloft = false
      this.deedScroll?.setVisible(false)
      this.follow()
    }
  }

  /**
   * The Scholar leans over to the owl on the perch and ties the deed to its leg: the Scholar nods in to the owl
   * and back, and the scroll pops onto the leg. It stays there, and the owl carries it all the way home.
   */
  private tieDeedOn(owl: Phaser.GameObjects.Image) {
    const scroll = this.deedScroll
    const scholar = this.npcs.find((npc) => npc.npcId === 'scholar')

    if (!scroll) return

    scroll.setPosition(owl.x, owl.y).setVisible(true).setScale(0)
    this.tweens.add({
      targets: scroll,
      scale: 1,
      duration: TOWER_FLIGHT_MS.tie / 2,
      delay: TOWER_FLIGHT_MS.tie / 4,
    })

    if (!scholar) return

    const home = center(scholar.x)

    this.tweens.add({
      targets: scholar.sprite,
      x: home + SCHOLAR_LEAN,
      duration: TOWER_FLIGHT_MS.tie / 4,
      yoyo: true,
      hold: TOWER_FLIGHT_MS.tie / 4,
      onComplete: () => scholar.sprite.setX(home),
    })
  }

  /**
   * Flies a bird to a point in the game's pixels. The path curves: it rises `lift` pixels and swings
   * `sway` pixels to one side on the way, and the bird bobs with each wingbeat. The point is asked for on
   * every frame, so a bird can fly to the dog while the dog walks. Motion is opt-in: without it the bird is
   * simply there.
   */
  private glide(
    bird: Phaser.GameObjects.Image,
    to: () => { readonly x: number; readonly y: number },
    ms: number,
    { lift = 0, sway = 0 }: { readonly lift?: number; readonly sway?: number } = {},
    onDone?: () => void,
  ) {
    // A newer flight takes over from one still under way, whose callbacks then do nothing.
    const flight = (this.flights.get(bird) ?? 0) + 1
    this.flights.set(bird, flight)

    const current = () => this.flights.get(bird) === flight
    const isOwl = bird === this.owl
    const frames = bird === this.mochisOwl ? OWL_FRAMES.white : OWL_FRAMES.brown

    const land = () => {
      if (!current()) return
      const end = to()

      bird.setPosition(end.x, end.y)
      bird.setFrame(frames.rest)

      if (isOwl) this.owlFlapping = false

      onDone?.()
    }

    if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      land()

      return
    }

    const from = { x: bird.x, y: bird.y }
    const along = { t: 0 }
    const started = this.time.now

    if (isOwl) this.owlFlapping = true

    this.tweens.add({
      targets: along,
      t: 1,
      duration: ms,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        if (!current()) return
        const end = to()
        const { t } = along
        // A curve through a point above and to one side of the straight line, so the bird swoops.
        const bend = 2 * (1 - t) * t
        const beat = Math.floor((this.time.now - started) / WINGBEAT_MS)

        bird.setPosition(
          from.x + (end.x - from.x) * t + bend * sway,
          from.y + (end.y - from.y) * t - bend * lift * 2 + (beat % 2 === 0 ? 0 : 1),
        )

        bird.setFrame(beat % 2 === 0 ? frames.up : frames.down)
      },
      onComplete: land,
    })
  }

  /** The owl hops to its next spot when the player comes close, until it's too tired to. */
  private startleOwl(poked = false) {
    const spot = this.owlSpot()
    const next = this.world.owlSpots[this.owlAt + 1]

    if (owlStage() !== 'seeking' || !spot || !next || !this.owl) return

    const far = Math.max(Math.abs(spot.x - this.pos.x), Math.abs(spot.y - this.pos.y)) > OWL_SHY.tiles

    if (far && !poked) return

    this.owlAt += 1
    sfx('flutter')
    this.glide(this.owl, () => ({ x: center(next.x), y: center(next.y) }), OWL_SHY.ms, { lift: OWL_SHY.lift })

    quest.toast(
      this.owlTired()
        ? 'The owl lands, out of breath. It is too tired to hop again'
        : 'The owl hops away before you can reach it',
      'info',
    )
  }

  /** The owl has hopped as far as it will: it waits at its last spot to be picked up. */
  private owlTired() {
    return this.owlAt >= this.world.owlSpots.length - 1
  }

  /**
   * Moves the owl as an errand at a perch goes: off the screen with the request, away while it is
   * answered, then back to the perch. The flight is motion, so it is opt-in: without it the owl stays put.
   */
  private syncFlight() {
    const perch = quest.get().perch
    const phase = perch?.phase ?? null

    if (phase === this.owlPhase) return
    this.owlPhase = phase

    const owl = this.owl
    const spot = this.world.perches.find((candidate) => candidate.tool === perch?.tool)

    // Whatever became of a flight the game followed, it looks at the dog again once the errand is over.
    if (phase === null || phase === 'done') this.follow()

    if (!owl || !spot || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return

    const bar = this.barOf(spot)

    if (spot.tool === OWL_TOOLS.openCage) {
      this.flyToCage(phase, owl, bar)

      return
    }

    if (phase === 'out') {
      // Up and away, past the top of what the player can see.
      const top = this.cameras.main.worldView.y - T
      const away = { x: bar.x + OWL_FLIGHT.drift, y: Math.min(top, bar.y - T) }

      // It swings out to one side as it climbs, and comes back in from the other.
      this.glide(owl, () => away, FLIGHT_MS.out, { sway: -OWL_FLIGHT.swoop })
    } else if (phase === 'back') {
      this.glide(owl, () => bar, FLIGHT_MS.back, { sway: OWL_FLIGHT.swoop })
    }
  }

  /**
   * The cage is a place in the grounds, so the owl sent to open it is seen all the way: the game follows it
   * to the cage's roof, the keeper shakes their head, and it flies back to its perch.
   */
  private flyToCage(phase: PerchPhase | null, owl: Phaser.GameObjects.Image, bar: { x: number; y: number }) {
    const curve = { lift: OWL_FLIGHT.lift, sway: OWL_FLIGHT.swoop }

    if (phase === 'out') {
      this.pan(() => this.cageRoof(), CAGE_FLIGHT_MS.out)
      this.glide(owl, () => this.cageRoof(), CAGE_FLIGHT_MS.out, { ...curve, sway: -curve.sway })
    } else if (phase === 'turned') {
      this.keeperAnswers(false)
    } else if (phase === 'back') {
      this.pan(() => this.player ?? bar, CAGE_FLIGHT_MS.back)
      this.glide(owl, () => bar, CAGE_FLIGHT_MS.back, curve)
    }
  }

  /** Where an owl lands on the cage, in the game's pixels. */
  private cageRoof() {
    const at = this.world.mochisOwl

    return { x: center(at.x) + CAGE_ROOF.x, y: center(at.y) + CAGE_ROOF.y }
  }

  /** Points the game's view back at the dog, whatever it was watching. */
  private follow() {
    this.panning?.stop()
    this.panning = undefined

    if (this.player) this.cameras.main.startFollow(this.player, true)
  }

  /**
   * Slides the game's view from where it is to a point in the game's pixels, and to the dog again once it
   * gets there if that is where it was going. The view moves in a straight line and in whole pixels, with
   * both directions stepping on the same frame: following a bird's swoop, or rounding each direction on
   * its own, shakes the whole map.
   */
  private pan(to: () => { readonly x: number; readonly y: number }, ms: number) {
    this.panning?.stop()

    const view = this.cameras.main
    const from = { x: Math.round(view.midPoint.x), y: Math.round(view.midPoint.y) }
    const along = { t: 0 }

    Object.assign(this.lens, from)
    view.startFollow(this.lens, true)

    const pan = this.tweens.add({
      targets: along,
      t: 1,
      duration: ms,
      ease: 'Sine.easeInOut',
      onUpdate: () => Object.assign(this.lens, stepAlong(from, to(), along.t)),
      onComplete: () => {
        if (this.panning === pan && to() === this.player) this.follow()
      },
    })

    this.panning = pan
  }

  /**
   * The keeper answers an owl at the cage: a nod and a tick, or a shake of the head and a cross. It is
   * motion, so it is only shown to players who have asked for motion.
   */
  private keeperAnswers(yes: boolean) {
    const keeper = this.npcs.find((npc) => npc.npcId === 'keeper')

    if (!keeper || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return

    const home = { x: center(keeper.x), y: center(keeper.y) }

    const answer = this.add
      .image(home.x, home.y - KEEPER_ANSWER.lift, 'items', yes ? ITEM.keeperYes : ITEM.keeperNo)
      .setDepth(20)

    this.time.delayedCall(CAGE_FLIGHT_MS.keeper, () => answer.destroy())

    this.tweens.add({
      targets: keeper.sprite,
      ...(yes ? { y: home.y + KEEPER_ANSWER.nod } : { x: home.x + KEEPER_ANSWER.shake }),
      duration: KEEPER_ANSWER.ms,
      yoyo: true,
      repeat: 2,
      onComplete: () => keeper.sprite.setPosition(home.x, home.y),
    })
  }

  /** Where the owl's feet meet a perch's crossbar, in the game's pixels. */
  private barOf(perch: Point) {
    return { x: center(perch.x), y: center(perch.y) + PERCH_BAR.y }
  }

  /** The perch the player is standing right beside, if any. */
  private perchBeside(p: Point) {
    return this.world.perches.find((perch) => Math.abs(perch.x - p.x) + Math.abs(perch.y - p.y) === 1)
  }

  /** Coming up beside a perch is enough: the owl hops onto it without being asked. */
  private perchOwl() {
    const perch = this.perchBeside(this.pos)

    if (!perch || !this.owl || !owlAtLeast('fledged')) return

    if (this.owlAloft && this.owlPerch === perch) return

    this.owlAloft = true
    this.owlPerch = perch
    this.glide(this.owl, () => this.barOf(perch), OWL_FLIGHT.hopMs, { lift: OWL_FLIGHT.lift })
  }

  /**
   * The owl waits on its perch until the dog is a couple of tiles away, then flies after it and lands on
   * its shoulder, wherever the dog has got to by then.
   */
  private callOwl() {
    const { owl, player, owlPerch } = this

    if (!owl || !player || !owlPerch || quest.get().perch) return

    const away = Math.max(Math.abs(owlPerch.x - this.pos.x), Math.abs(owlPerch.y - this.pos.y))

    if (away < OWL_FLIGHT.leash) return

    this.owlPerch = undefined
    this.glide(
      owl,
      () => ({ x: player.x + OWL_SEAT.x, y: player.y + OWL_SEAT.y }),
      OWL_FLIGHT.homeMs,
      { lift: OWL_FLIGHT.lift, sway: OWL_FLIGHT.lift },
      () => {
        this.owlAloft = false
      },
    )
  }

  override update(time: number) {
    this.syncFlight()
    this.syncCageErrand()
    this.syncScholarsOwl()
    this.syncSpinShow(time)

    if (this.deedScroll?.visible && this.owl) this.deedScroll.setPosition(this.owl.x, this.owl.y)

    this.carryBirds()
    const { controls, inputResumesAt } = quest.get()
    const pending = this.pending
    this.pending = new Set()
    const interact = pending.has('interact') || controls.interact > this.seen.interact
    const attack = pending.has('attack') || controls.attack > this.seen.attack
    const spin = pending.has('spin') || controls.spin > this.seen.spin
    const tapped = DIRS.find((dir) => pending.has(dir))
    this.seen = { interact: controls.interact, attack: controls.attack, spin: controls.spin }
    this.syncOracle()
    this.syncNight()

    if (quest.isPaused() || performance.now() < inputResumesAt) {
      this.idle()

      return
    }

    this.updateMonsters(time)
    this.updateTraveler(time)
    this.bakeBread(time)
    this.updateFish(time)
    this.callOutPhish(time)
    this.dismissItem()

    if (!this.mode.idle()) {
      // Keep a tap made mid-step so it happens when the step ends.
      for (const action of pending) this.pending.add(action)

      return
    }

    if (spin && this.trySpin(time)) return

    if (attack) {
      this.swing()

      return
    }

    if (interact) {
      this.interact()

      return
    }

    const dir = this.heldDir() ?? tapped

    if (dir) this.tryMove(dir)
    else {
      this.bumpedPerch = undefined
      this.idle()
    }
  }

  private heldDir(): Dir | undefined {
    const held = DIRS.find((dir) => DIR_KEYS[dir].some((name) => this.keys[name]?.isDown))

    return held ?? quest.get().controls.dir ?? undefined
  }

  private idle() {
    if (this.mode.walking() || this.turning) return
    this.player?.anims.stop()
    this.player?.setFrame(DOG_FRAME[this.dir])
  }

  private tileAt(p: Point) {
    return this.world.tiles[p.y]?.[p.x] ?? TILE.tree
  }

  /** Steps the fountain's four tiles through its frames, unless the player prefers less motion. */
  private animateFountain() {
    // Motion is opt-in: animate only when the player hasn't asked for less (or the browser can't say).
    if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) return
    const { x, y } = this.world.fountain
    let frame = 0

    this.time.addEvent({
      delay: 180,
      loop: true,
      callback: () => {
        frame = (frame + 1) % FOUNTAIN_FRAMES
        const first = TILE.fountainTopLeft + frame * 4

        this.map?.putTileAt(first, x, y)
        this.map?.putTileAt(first + 1, x + 1, y)
        this.map?.putTileAt(first + 2, x, y + 1)
        this.map?.putTileAt(first + 3, x + 1, y + 1)
      },
    })
  }

  /** The owl blinks now and then, unless the player prefers less motion. */
  private animateOwl() {
    // Motion is opt-in: the owl stares, unblinking, for anyone who hasn't said they want it.
    if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) return

    const [soonest, latest] = OWL_BLINK.every

    const wait = () =>
      this.time.delayedCall(soonest + Math.random() * (latest - soonest), () => {
        if (!this.owlFlapping) this.owl?.setFrame(ITEM.owlBlink)

        this.time.delayedCall(OWL_BLINK.shut, () => {
          if (!this.owlFlapping) this.owl?.setFrame(ITEM.owl)

          wait()
        })
      })

    wait()
  }

  private setTile(p: Point, tile: number, draw = true) {
    const row = this.world.tiles[p.y]

    if (row) row[p.x] = tile

    if (draw) this.map?.putTileAt(tile, p.x, p.y)
  }

  /** Whether the player can stand on a tile: open ground, or a gate they may be passing through. */
  private standable(p: Point) {
    return PLAYER_TERRAIN.has(this.tileAt(p)) || this.world.gates.some((gate) => same(gate, p))
  }

  private front(): Point {
    const step = STEP[this.dir]

    return { x: this.pos.x + step.x, y: this.pos.y + step.y }
  }

  private occupied(p: Point) {
    return (
      this.standing().some((npc) => same(npc, p)) ||
      this.monsters.some((monster) => same(monster, p)) ||
      this.guards.some((guard) => same(guard.spot, p)) ||
      this.fish.some((fish) => same(fish, p)) ||
      this.phish.some((phish) => same(phish, p)) ||
      this.birdAt(p) ||
      Boolean(this.houseGuard && same(this.houseGuard, p))
    )
  }

  /** Whether the owl, still to be caught, sits on a tile, or the cage stands on it. */
  private birdAt(p: Point) {
    const owl = this.owlSpot()

    return Boolean(owl && same(owl, p)) || same(this.world.mochisOwl, p)
  }

  private face(dir: Dir) {
    this.dir = dir

    if (!this.mode.walking()) this.player?.setFrame(DOG_FRAME[dir])
  }

  private tryMove(dir: Dir) {
    this.face(dir)
    const target = this.front()

    if (
      this.standing().some((npc) => same(npc, target)) ||
      (this.houseGuard && same(this.houseGuard, target))
    )
      return

    if (this.phish.some((phish) => same(phish, target)) || this.birdAt(target)) return

    const guard = this.guards.find((candidate) => same(candidate.spot, target))

    if (guard) {
      // Once a guard has stepped aside for the player, there's nothing more to ask them.
      if (this.openGate !== guard) this.askGuard(guard, target, guard.gate)

      return
    }

    const fish = this.fish.find((candidate) => same(candidate, target))

    if (fish) {
      this.catchFish(fish)

      return
    }

    if (this.monsters.some((monster) => same(monster, target))) {
      this.hurt(OPPOSITE[dir])

      return
    }

    const tile = this.tileAt(target)

    // Walking into a perch is how the player asks about its errand; no other key is needed.
    const perch = this.world.perches.find((candidate) => same(candidate, target))

    if (perch) {
      // A key still held after the question was answered must not ask it again.
      if (this.bumpedPerch !== perch) {
        this.bumpedPerch = perch
        this.perchOwl()
        visitPerch(perch.tool)
      }

      return
    }

    if (tile === TILE.gateClosed) {
      // From inside, the gate itself stands between the player and the guard outside. Walking out puts
      // the player back in the zone beyond, so the guard checks they still meet its rule.
      const gateGuard = this.guards.find((candidate) => same(candidate.gate, target))
      const beyond = gateGuard?.gate.exitZoneId

      if (gateGuard && beyond)
        this.askGuard(gateGuard, target, { zoneId: beyond, method: 'GET', action: 'enter' }, true)
      else if (gateGuard) this.letOut(gateGuard, target)

      return
    }

    if (tile === TILE.rock) {
      this.rockHint()

      return
    }

    if (tile === TILE.doorLocked) {
      this.lockedHint()

      return
    }

    // From outside, the house's own rules decide whether its door opens for the player.
    if (same(target, HOUSE.door) && !inHouse(this.pos) && quest.get().progress.houseRules) {
      this.askDoor(target)

      return
    }

    if (tile === TILE.doorClosed) {
      this.openDoor()
      this.walk(target)

      return
    }

    if (PLAYER_TERRAIN.has(tile) || tile === TILE.gateOpen) this.walk(target)
  }

  private walk(target: Point) {
    const player = this.player

    if (!player) return
    this.mode.send({ type: 'WALK' })
    this.walkingTo = target
    this.bumpedPerch = undefined

    if (this.tileAt(target) === TILE.water) sfx(this.tileAt(this.pos) === TILE.water ? 'paddle' : 'splash')
    this.swim(this.tileAt(target) === TILE.water)
    player.anims.play(`walk-${this.dir}`, true)
    this.tweens.add({
      targets: player,
      x: center(target.x),
      y: center(target.y),
      duration: STEP_MS,
      onComplete: () => this.arrive(target),
    })
  }

  private arrive(target: Point) {
    this.mode.send({ type: 'ARRIVED' })
    const leftWater = this.tileAt(this.pos) === TILE.water && this.tileAt(target) !== TILE.water
    this.pos = target
    this.walkingTo = undefined
    this.closeDoorBehind()

    if (leftWater) this.shakeOff()

    const passing = this.openGate

    if (passing && !same(passing.gate, target) && !same(passing.post, target)) {
      this.closeGate()
      sfx('gateClose')
    }

    const cameIn = !inHouse(this.previous) && inHouse(target)
    this.previous = target
    quest.progress({ x: target.x, y: target.y, dir: this.dir })
    quest.setRegion(regionAt(target))
    this.startleOwl()
    this.callOwl()
    this.perchOwl()
    this.homeMochisOwl({ fly: true })

    if (cameIn) void this.cameHome()
  }

  /** A guard's post is the tile in front of their gate, on the outside, where the gate's sign stands. */
  private postOf(gate: Gate): Point {
    const sign = this.world.signs.find((candidate) => candidate.signId === gate.signId) ?? gate
    const roadRunsAcross = PLAYER_TERRAIN.has(this.tileAt({ x: gate.x - 1, y: gate.y }))

    if (roadRunsAcross) return { x: sign.x < gate.x ? gate.x - 1 : gate.x + 1, y: gate.y }

    return { x: gate.x, y: sign.y > gate.y ? gate.y + 1 : gate.y - 1 }
  }

  /**
   * Where a guard steps to let the player by: to one side of their post, away from the sign so it stays
   * in view, or the other side, or back along the road if the player is standing beside them.
   */
  private asideOf(guard: Guard): Point {
    const { gate, post } = guard
    const across = { x: post.y - gate.y, y: post.x - gate.x }
    const sign = this.world.signs.find((candidate) => candidate.signId === gate.signId) ?? post
    const awayFromSign = (sign.x - post.x) * across.x + (sign.y - post.y) * across.y > 0 ? -1 : 1

    const choices = [
      { x: post.x + across.x * awayFromSign, y: post.y + across.y * awayFromSign },
      { x: post.x - across.x * awayFromSign, y: post.y - across.y * awayFromSign },
      { x: post.x * 2 - gate.x, y: post.y * 2 - gate.y },
    ]

    const free = (p: Point) => WALKABLE.has(this.tileAt(p)) && !this.occupied(p) && !same(p, this.pos)

    return choices.find(free) ?? post
  }

  /** Asks Pomerium on the player's behalf; if it allows them, the guard steps aside and they walk on. */
  /** Asks Pomerium on the player's behalf; if it allows them, the guard steps aside and they walk on. */
  private askGuard(guard: Guard, target: Point, request: GateRequest, leaving = false) {
    this.mode.send({ type: 'GATE' })
    void enterGate(request, leaving).then((outcome) => {
      if (outcome !== 'allow') {
        this.mode.send({ type: 'GATE_DENIED' })

        // Only a player who was let in can be inside, so having no session there means the game lost it.
        if (leaving && outcome === 'signin') this.respawn(LOST_SESSION)

        return
      }

      sfx('gateOpen')
      const stepMs = this.letThrough(guard, true)
      this.time.delayedCall(stepMs, () => this.walk(target))
    })
  }

  /** Knocks on the player's own door as them; Pomerium either opens it or turns them away. */
  private askDoor(target: Point) {
    this.mode.send({ type: 'GATE' })
    void youRefused().then((refused) => {
      if (refused) {
        this.mode.send({ type: 'GATE_DENIED' })
        doorRefusesYou()

        return
      }

      this.openDoor()
      this.walk(target)
    })
  }

  /** Opens a gate for a player on its inside, who walks out once the guard has stepped aside. */
  private letOut(guard: Guard, target: Point) {
    this.mode.send({ type: 'GATE' })
    sfx('gateOpen')
    const stepMs = this.letThrough(guard, true)
    this.time.delayedCall(stepMs, () => this.walk(target))
  }

  /** Opens a gate and moves its guard aside; returns how long the guard takes to step out of the way. */
  private letThrough(guard: Guard, animate: boolean) {
    this.setTile(guard.gate, TILE.gateOpen)
    this.openGate = guard

    return this.moveGuard(guard, this.asideOf(guard), animate)
  }

  /** Closes the open gate behind the player, and its guard steps back to their post. */
  private closeGate() {
    const guard = this.openGate

    if (!guard) return
    this.openGate = undefined
    this.setTile(guard.gate, TILE.gateClosed)
    this.moveGuard(guard, guard.post, true)
  }

  /** A guard's short step, or a jump straight there when the player prefers less motion. */
  private moveGuard(guard: Guard, to: Point, animate: boolean) {
    guard.spot = to
    this.tweens.killTweensOf(guard.sprite)
    const motion = animate && matchMedia('(prefers-reduced-motion: no-preference)').matches

    if (!motion) {
      guard.sprite.setPosition(center(to.x), center(to.y))

      return 0
    }

    this.tweens.add({ targets: guard.sprite, x: center(to.x), y: center(to.y), duration: STEP_MS })

    return STEP_MS
  }

  private interact() {
    const target = this.front()
    const npc = this.standing().find((candidate) => same(candidate, target))

    if (npc) {
      if (npc.inBed) quest.toast("Zzz. They're fast asleep. Come back in the morning.", 'info')
      else talk(npc.npcId)

      return
    }

    const phish = this.phish.find((candidate) => same(candidate, target))

    if (phish) {
      meetPhish(() => this.turnAway(phish))

      return
    }

    const fish = this.fish.find((candidate) => same(candidate, target))

    if (fish) {
      this.catchFish(fish)

      return
    }

    if (same(target, HOUSE.sign)) {
      readHouseSign()

      return
    }

    const owl = this.owlSpot()

    if (owl && same(owl, target)) {
      // A poke sends an owl with hops left in it on its way; a tired one lets itself be picked up.
      if (owlStage() === 'seeking' && !this.owlTired()) this.startleOwl(true)
      else if (catchOwl() && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
        this.owlHop = OWL_SEAT.hop
        this.tweens.add({ targets: this, owlHop: 0, duration: 420, ease: 'Bounce.easeOut' })
      }

      return
    }

    if (same(this.world.mochisOwl, target)) {
      visitCage()

      return
    }

    // A sign beside a gate shows the route that gate asks. The Aviary's shows the MCP server's route and
    // its list of tools.
    const sign = this.world.signs.find((candidate) => same(candidate, target))

    if (sign?.signId === 'aviary') {
      void readAviarySign()

      return
    }

    if (sign) {
      const signGate = this.world.gates.find((candidate) => candidate.signId === sign.signId)
      readSign(signGate ?? { signId: sign.signId, zoneId: sign.signId })

      return
    }

    const perch = this.world.perches.find((candidate) => same(candidate, target))

    if (perch) {
      visitPerch(perch.tool)

      return
    }

    // Ask a guard (or face their gate from inside) and they recite the rule on the sign beside them.
    const guard = this.guards.find(
      (candidate) => same(candidate.spot, target) || same(candidate.gate, target),
    )

    if (guard) {
      readSign(guard.gate)

      return
    }

    const tile = this.tileAt(target)

    if (tile === TILE.chest && openChest()) {
      this.setTile(target, TILE.chestOpen)
      this.raiseItem(target, ITEM.swordSteel)
    }

    if (tile === TILE.shelf) void readBook(target.x)

    if (isFountain(tile)) drinkFromFountain()

    if (tile === TILE.anvil) readAnvil()

    if (tile === TILE.workbench) readWorkbench()

    // A letter waiting on the desk is read first, then the door rules open.
    if (tile === TILE.desk || tile === TILE.deskLetter) readLetter(() => quest.openHouseEditor())

    if (LOAF.includes(tile)) readTable(this.bread, WHOLE_LOAF)

    // Only the player's beds: an NPC's bed, like the sage's, is theirs to retire onto.
    if (tile === TILE.bed && Object.values(BEDS).some((bed) => same(bed, target))) {
      void goToBed({ lieDown: () => this.lieDown(target), wakeUp: () => this.wakeUp() })
    }

    if (tile === TILE.doorLocked) this.lockedHint()
  }

  /** A trail of Zs above a sleeper at (x, y); they only drift when the player has asked for motion. */
  private drawZs(x: number, y: number) {
    const zs = ['z', 'Z', 'Z'].map((letter, i) =>
      this.add
        .text(x + 4 + i * 5, y - 6 - i * 6, letter, {
          fontFamily: 'monospace',
          fontSize: `${8 + i * 2}px`,
          color: '#f1ede4',
          stroke: '#241a2e',
          strokeThickness: 2,
        })
        .setDepth(41),
    )

    if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) return zs

    for (const [i, z] of zs.entries())
      this.tweens.add({
        targets: z,
        y: z.y - 8,
        alpha: { from: 1, to: 0.2 },
        duration: 1400,
        delay: i * 450,
        repeat: -1,
      })

    return zs
  }

  /** The dog curls up on the bed, and a trail of Zs rises while they sleep. */
  private lieDown(bed: Point) {
    const player = this.player

    if (!player || this.sleepers) return
    const x = center(bed.x)
    const y = center(bed.y)
    player.anims.stop()
    player.setFrame(DOG_FRAME.down)
    this.sleepers = { bed, zs: [] }

    // The bed is a tile away: step onto it, so the camera glides rather than jumps.
    if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      player.setAngle(90).setPosition(x, y + 1)
      this.sleepers.zs = this.drawZs(x, y)

      return
    }

    this.tweens.add({
      targets: player,
      x,
      y: y + 1,
      angle: 90,
      duration: 250,
      onComplete: () => {
        // Morning may have come, or the player have woken, before they finished lying down.
        if (this.sleepers?.bed === bed) this.sleepers.zs = this.drawZs(x, y)
      },
    })
  }

  /** Morning: the dog gets up beside the bed, as they were. */
  private wakeUp() {
    const sleepers = this.sleepers

    if (!sleepers) return
    this.sleepers = undefined

    for (const z of sleepers.zs) {
      this.tweens.killTweensOf(z)
      z.destroy()
    }

    const player = this.player

    if (!player) return
    this.tweens.killTweensOf(player)
    player.setFrame(DOG_FRAME[this.dir])

    if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      player.setAngle(0).setPosition(center(this.pos.x), center(this.pos.y))

      return
    }

    this.tweens.add({
      targets: player,
      x: center(this.pos.x),
      y: center(this.pos.y),
      angle: 0,
      duration: 250,
    })
  }

  private swing() {
    const sword = this.sword

    if (!sword) return
    this.mode.send({ type: 'SWING' })
    sfx(hasSteel() ? 'swingSteel' : 'swing')
    const target = this.front()
    const step = STEP[this.dir]
    const base = SWORD_ANGLE[this.dir]
    const frame = hasSteel() ? ITEM.swordSteel : ITEM.swordWood
    this.tweens.killTweensOf(sword)
    this.lunge(step)

    if (step.x !== 0) {
      // Facing sideways, a straight thrust in front of the dog reads well. Facing left, the sword is mirrored
      // rather than only turned, so its lit edge stays on top and the blade is as bright as it is facing right.
      sword
        .setFrame(frame)
        .setFlip(this.dir === 'left', false)
        .setOrigin(0.5, 0.5)
        .setAngle(base)
        .setPosition(center(this.pos.x) + step.x * 11, center(this.pos.y))
        .setDepth(9)
        .setVisible(true)
      this.time.delayedCall(180, () => sword.setVisible(false))
    } else {
      // Facing up or down, the hand sits off to the side and the blade sweeps across the front,
      // so it never points out of the dog's middle.
      sword
        .setFrame(frame)
        .setFlip(false, false)
        .setOrigin(0.5, SWORD_GRIP)
        .setAngle(base + SWING.from)
        .setPosition(center(this.pos.x) - step.y * 6, center(this.pos.y) + step.y * 3)
        .setDepth(this.dir === 'up' ? 9 : 11)
        .setVisible(true)
      this.tweens.add({
        targets: sword,
        angle: { from: base + SWING.from, to: base + SWING.to },
        duration: SWING.ms,
        ease: 'Quad.easeOut',
        onComplete: () => this.time.delayedCall(40, () => sword.setVisible(false)),
      })
    }

    const monster = this.monsters.find((candidate) => same(candidate, target))

    if (monster) {
      if (turnsAside(monster.kind === 'armoured', false)) this.turnAside(monster)
      else this.hitMonster(monster, swordDamage(hasSteel()))

      return
    }

    if (this.phish.some((phish) => same(phish, target))) {
      quest.toast(
        "The robed figure steps back from your swing, smiling. You can't fight a phish, only refuse it.",
        'info',
      )

      return
    }

    if (this.tileAt(target) === TILE.dummy) {
      this.strikeDummy(target)

      return
    }

    if (this.tileAt(target) !== TILE.rock) return

    if (!hasSteel()) {
      sfx('clang')
      quest.toast('Clang. The wooden sword bounces off the cracked rock.', 'info')

      return
    }

    this.setTile(target, TILE.cobble)
    sfx('smash')
    this.shatterRock(target)
    quest.progress({ brokenRocks: [...quest.get().progress.brokenRocks, keyOf(target)] })
    quest.toast('The steel sword splits the rock.', 'info')
  }

  /** Starts a spin if the player may: the skill learned, the steel sword in hand and the last spin long past. */
  private trySpin(time: number) {
    const unlocked = quest.get().spinUnlocked

    if (!canSpin({ unlocked, steel: hasSteel(), now: time, readyAt: this.spinReadyAt })) return false
    this.spin(time)

    return true
  }

  /** The sword sweeps a full circle and strikes every foe on the eight tiles around the player. */
  private spin(time: number, demo = false) {
    const sword = this.sword

    if (!sword) return
    this.spinReadyAt = time + SPIN_COOLDOWN_MS
    const ms = demo ? DEMO_SPIN_MS : SPIN_MS
    this.mode.send({ type: 'SWING' })
    sfx('spin')
    this.tweens.killTweensOf(sword)
    const centerX = center(this.pos.x)
    const centerY = center(this.pos.y)

    if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      sword
        .setFrame(ITEM.swordSteel)
        .setFlip(false, false)
        .setOrigin(0.5, SWORD_GRIP)
        .setAngle(0)
        .setPosition(centerX, centerY)
        .setDepth(11)
        .setVisible(true)
      this.tweens.add({
        targets: sword,
        angle: 360,
        duration: ms,
        onComplete: () => sword.setVisible(false),
      })
      this.turnAround(ms)
    } else {
      // No sweep: the blade stands out on all four sides for a moment instead.
      for (const dir of DIRS) {
        const step = STEP[dir]

        const blade = this.add
          .image(centerX + step.x * 11, centerY + step.y * 11, 'items', ITEM.swordSteel)
          .setAngle(SWORD_ANGLE[dir])
          .setFlipX(dir === 'left')
          .setDepth(11)

        this.time.delayedCall(ms, () => blade.destroy())
      }
    }

    // The Captain's demonstration is for show: it strikes nothing.
    if (demo) return

    const reach = spinTiles(this.pos)

    for (const monster of this.monsters.filter((candidate) => reach.some((tile) => same(tile, candidate))))
      this.hitMonster(monster, spinDamage(true), false)
  }

  /** The character puts their weight into a swing: a quick step toward the blow and back, with a small dip. */
  private lunge(step: Point) {
    const player = this.player

    if (!player || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return
    const home = { x: center(this.pos.x), y: center(this.pos.y) }
    this.tweens.killTweensOf(player)

    this.tweens.add({
      targets: player,
      x: home.x + step.x * 4,
      y: home.y + step.y * 4 + 1,
      duration: 70,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => player.setPosition(home.x, home.y),
    })
  }

  /** The character turns through all four ways, a quarter of the spin each, and ends facing the way they began. */
  private turnAround(ms: number) {
    const player = this.player

    if (!player) return
    const order: readonly Dir[] = ['up', 'right', 'down', 'left']
    const start = order.indexOf(this.dir)
    this.turning = true

    order.forEach((_, i) => {
      const dir = order[(start + i) % order.length] ?? this.dir

      this.time.delayedCall((i * ms) / order.length, () => player.setFrame(DOG_FRAME[dir]))
    })

    this.time.delayedCall(ms, () => {
      this.turning = false
      player.setFrame(DOG_FRAME[this.dir])
    })
  }

  /** A quick white sparkle by the sword hand: the blade is ready to spin, or is about to. */
  private glint() {
    if (!this.player || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return

    const star = this.add
      .star(center(this.pos.x) + 6, center(this.pos.y) - 2, 4, 1, 5, 0xffffff)
      .setDepth(12)
      .setScale(0.2)

    this.tweens.add({
      targets: star,
      scale: 1.4,
      alpha: 0,
      angle: 90,
      duration: 350,
      onComplete: () => star.destroy(),
    })
  }

  /**
   * Spins the player on their own when the Captain asks to be shown, and glints whenever a spin becomes ready
   * again: the moment the skill is learned and after each cooldown, but not on the first frame after a load.
   */
  private syncSpinShow(time: number) {
    const shown = quest.get().spinShow

    if (shown !== this.spinsShown) {
      this.spinsShown = shown
      this.glint()
      this.time.delayedCall(300, () => this.spin(this.time.now, true))
    }

    const ready = canSpin({
      unlocked: quest.get().spinUnlocked,
      steel: hasSteel(),
      now: time,
      readyAt: this.spinReadyAt,
    })

    if (ready && this.spinWasReady === false) this.glint()
    this.spinWasReady = ready
  }

  /** The armour turns a plain blow aside: a clang, and the slime isn't hurt. */
  private turnAside(monster: Monster) {
    sfx('clang')
    monster.sprite.setTint(0xffffff)
    this.time.delayedCall(80, () => monster.sprite.setTint(MONSTER[monster.kind].tint ?? 0xffffff))

    if (performance.now() - this.lastArmourHint < 3000) return
    this.lastArmourHint = performance.now()
    quest.toast(
      'Clang. The sword glances off the armoured slime. A spin might get through, but it will take two.',
      'info',
    )
  }

  /** A sword lands on a practice dummy: it rocks back for a moment, when the player has motion on, and the drill counts. */
  private strikeDummy(target: Point) {
    sfx('thud')
    drillDummy(`${target.x},${target.y}`)

    if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) return
    this.setTile(target, TILE.dummyHit)
    this.time.delayedCall(160, () => this.setTile(target, TILE.dummy))
  }

  /** Night falls while the store says so, and fades back to day once the session carries the new claims. */
  private syncNight() {
    const night = quest.get().night
    const dim = this.nightDim

    if (night === Boolean(dim)) return
    const animated = matchMedia('(prefers-reduced-motion: no-preference)').matches

    if (night) {
      const bed = nearestBed(this.world.tiles, this.pos, houseStage() !== 'unowned')

      quest.toast(
        bed
          ? `It's late and the townsfolk have gone to bed, but the guards and the Oracle stay awake. The nearest bed is ${bed}. Sleep there, or walk around until morning.`
          : "It's late and the townsfolk have gone to bed, but the guards and the Oracle stay awake. There is no bed nearby, so walk around until morning.",
        'info',
      )

      const added = this.add
        .rectangle(0, 0, this.scale.width * 4, this.scale.height * 4, 0x0b1026)
        .setScrollFactor(0)
        .setDepth(40)
        .setAlpha(animated ? 0 : 0.5)

      this.nightDim = added
      void this.townGoesToBed()

      if (animated) this.tweens.add({ targets: added, alpha: 0.5, duration: 1500 })

      return
    }

    this.nightDim = undefined
    void this.townWakes()

    if (!dim) return

    if (!animated) {
      dim.destroy()

      return
    }

    this.tweens.add({ targets: dim, alpha: 0, duration: DAWN_MS, onComplete: () => dim.destroy() })
  }

  /** Everyone who is not in the middle of something. */
  private standing() {
    return this.npcs.filter((npc) => !npc.away)
  }

  /** At night the guards stay, but the townsfolk go: the keepers into their own beds, the rest off the map. */
  private async townGoesToBed() {
    const occupied = (npc: NpcSprite) =>
      (npc.npcId === 'traveler' && (this.traveler.moving || this.traveler.plan !== 'roam')) ||
      (npc.npcId === 'captain' && this.captain !== 'guild')

    const night = ++this.nightId

    // Anyone mid-errand turns in as soon as they are done, if this same night is still on.
    const retireWhenFree = async (npc: NpcSprite) => {
      while (this.stillNight(night) && occupied(npc)) await this.pause(500)

      if (this.stillNight(night) && !npc.retired) await this.retire(npc, night)
    }

    await Promise.all(
      this.npcs.filter((npc) => !npc.retired && goesToBed(npc.npcId)).map((npc) => retireWhenFree(npc)),
    )
  }

  /** Whether the night that sent them to bed is still on: a short night can end while they are on the way. */
  private stillNight(night: number) {
    return night === this.nightId && quest.get().night
  }

  private async retire(npc: NpcSprite, night: number) {
    const bed = NPC_BEDS[npc.npcId]
    npc.retired = true

    if (bed) {
      await this.vanish(npc)

      if (!this.stillNight(night)) return
      npc.x = bed.x
      npc.y = bed.y
      npc.sprite.setPosition(center(bed.x), center(bed.y)).setAngle(90)
      npc.inBed = true
      await this.appear(npc)

      if (!this.stillNight(night)) return
      npc.zs = this.drawZs(center(bed.x), center(bed.y))

      return
    }

    // They walk off away from the player, then are gone from the map until morning.
    const dx = Math.sign(npc.x - this.pos.x) || 1
    const far = { x: center(npc.x + dx * 12), y: center(npc.y) }
    npc.away = true

    if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      await new Promise<void>((resolve) =>
        this.tweens.add({
          targets: npc.sprite,
          x: far.x,
          y: far.y,
          alpha: 0,
          duration: 2500,
          onComplete: () => resolve(),
          onStop: () => resolve(),
        }),
      )
    }

    if (this.stillNight(night)) npc.sprite.setVisible(false)
  }

  /** Morning: everyone is back at their post, even anyone still on the way to bed. */
  private async townWakes() {
    this.nightId++

    await Promise.all(
      this.npcs
        .filter((npc) => npc.retired)
        .map(async (npc) => {
          const home = this.world.npcs.find((candidate) => candidate.npcId === npc.npcId)

          if (!home) return
          this.tweens.killTweensOf(npc.sprite)
          npc.sprite.setAngle(0).setAlpha(0).setVisible(true)
          npc.x = home.x
          npc.y = home.y
          npc.away = false
          npc.inBed = false
          npc.retired = false

          for (const z of npc.zs ?? []) {
            this.tweens.killTweensOf(z)
            z.destroy()
          }

          npc.zs = undefined
          npc.sprite.setPosition(center(home.x), center(home.y))
          await this.appear(npc)
        }),
    )
  }

  /** Fades the Oracle in beside the player when the store asks for him, and out again after. */
  private syncOracle() {
    const wanted = quest.get().oracleBeside
    const shown = this.visitingOracle

    if (wanted && !shown) {
      // Let the dog finish the step they are on, so he appears beside where they stop, not on their way.
      if (this.walkingTo) return

      // Already face to face with the Oracle: a second one beside him would be two of the same.
      const host = this.standing().find((npc) => npc.npcId === 'oracle')

      if (host && Math.abs(host.x - this.pos.x) <= 1 && Math.abs(host.y - this.pos.y) <= 1) return
      const spot = this.besidePlayer()

      const oracle = this.add
        .sprite(center(spot.x), center(spot.y) + 4, 'npcs', NPC_FRAME.oracle)
        .setDepth(10)
        .setAlpha(0)

      this.visitingOracle = oracle
      this.tweens.add({ targets: oracle, alpha: 1, y: center(spot.y), duration: 600, ease: 'Sine.easeOut' })

      return
    }

    if (!wanted && shown) {
      this.visitingOracle = undefined
      this.tweens.add({
        targets: shown,
        alpha: 0,
        y: shown.y - 6,
        duration: 500,
        onComplete: () => shown.destroy(),
      })
    }
  }

  /** A free tile next to the player, preferring their sides so the Oracle stands beside them. */
  private besidePlayer(): Point {
    const order: readonly Dir[] = ['right', 'left', 'down', 'up']

    for (const dir of order) {
      const spot = { x: this.pos.x + STEP[dir].x, y: this.pos.y + STEP[dir].y }

      if (!this.occupied(spot) && PLAYER_TERRAIN.has(this.tileAt(spot)) && this.tileAt(spot) !== TILE.water)
        return spot
    }

    return { x: this.pos.x + 1, y: this.pos.y }
  }

  /** The "item get" moment: the item rises out of the chest and hovers there. */
  private raiseItem(chest: Point, frame: number) {
    this.shownItem?.destroy()
    const item = this.add.image(center(chest.x), center(chest.y) - 2, 'items', frame).setDepth(11)

    this.shownItem = item
    this.tweens.add({ targets: item, y: center(chest.y) - 18, duration: 420, ease: 'Back.easeOut' })
    this.tweens.add({ targets: item, alpha: { from: 0, to: 1 }, duration: 200 })
  }

  /** Once the chest's dialog has been read, the item fades away. */
  private dismissItem() {
    const item = this.shownItem

    if (!item) return
    this.shownItem = undefined
    this.tweens.add({
      targets: item,
      alpha: 0,
      y: item.y - 6,
      duration: 300,
      onComplete: () => item.destroy(),
    })
  }

  /**
   * A wet dog's shake: a beat after climbing out, a fast side-to-side twist that builds and fades,
   * each swing flinging droplets the way he twists. The twist shifts the sprite's origin by whole
   * pixels, so it stays crisp and never fights a step that starts mid-shake.
   */
  private shakeOff() {
    this.shake?.remove()
    this.shake = this.time.delayedCall(SHAKE.delayMs, () => {
      const player = this.player

      if (!player || this.tileAt(this.pos) === TILE.water) return
      let swing = 0

      const next = () => {
        if (swing >= SHAKE.swings || this.tileAt(this.pos) === TILE.water) {
          player.setOrigin(0.5, 0.5).setScale(1)

          return
        }

        const side = swing % 2 === 0 ? 1 : -1
        // Strongest in the middle of the shake, gentle at the start and end.
        const strength = Math.sin(((swing + 1) / (SHAKE.swings + 1)) * Math.PI)
        swing++
        player.setOrigin(0.5 - (side * Math.round(SHAKE.reach * strength)) / T, 0.5)
        player.setScale(1 - 0.12 * strength, 1)
        sfx('shake')
        this.flingDroplets(side, strength)
        this.time.delayedCall(SHAKE.swingMs, next)
      }

      next()
    })
  }

  /** Droplets thrown off one swing of a shake: up and out to that side, then down to a tiny splash. */
  private flingDroplets(side: number, strength: number) {
    const player = this.player

    if (!player) return

    for (let i = 0; i < 2 + Math.round(strength * 3); i++) {
      const x = player.x + side * Phaser.Math.Between(2, 5)
      const y = player.y + Phaser.Math.Between(-5, 3)
      const color = Math.random() < 0.3 ? 0xffffff : Math.random() < 0.5 ? 0xbfe3ff : 0x5d9be0
      const drop = this.add.rectangle(x, y, 1, 1, color).setDepth(11)
      const dx = side * Phaser.Math.FloatBetween(6, 16) * (0.5 + strength)
      const fall = Phaser.Math.Between(4, 8)
      // y(t) = (1 + lift)t² − lift·t: flies up first, then gravity brings it down `fall` pixels below.
      const lift = Phaser.Math.FloatBetween(0.6, 1.4)

      this.tweens.add({
        targets: drop,
        x: { value: x + dx, ease: 'Quad.easeOut' },
        y: { value: y + fall, ease: (t: number) => (1 + lift) * t * t - lift * t },
        duration: Phaser.Math.Between(260, 380),
        onComplete: () => {
          drop.destroy()

          const splash = this.add
            .rectangle(x + dx, y + fall, 2, 1, 0x5d9be0)
            .setDepth(1)
            .setAlpha(0.8)

          this.tweens.add({ targets: splash, alpha: 0, duration: 250, onComplete: () => splash.destroy() })
        },
      })
    }
  }

  /** Bursts a broken rock into a handful of chunks that arc outward, tumble and fade. */
  private shatterRock(at: Point) {
    const colors = [0x9a9ca6, 0x7b7d86, 0x565862, 0xc3c5cd, 0x7b7d86]
    const pieces = 5

    this.cameras.main.shake(90, 0.002)

    for (let i = 0; i < pieces; i++) {
      const angle = -Math.PI / 2 + (i - (pieces - 1) / 2) * 0.75 + Phaser.Math.FloatBetween(-0.2, 0.2)
      const size = Phaser.Math.Between(3, 5)
      const x = center(at.x) + Phaser.Math.Between(-3, 3)
      const y = center(at.y) + Phaser.Math.Between(-2, 2)
      const color = colors[i % colors.length] ?? 0x7b7d86
      const chunk = this.add.rectangle(x, y, size, size, color).setStrokeStyle(1, 0x2d2e35).setDepth(11)
      const dx = Math.cos(angle) * Phaser.Math.Between(10, 16)
      // y(t) = (1 + a)t² − at: pops up, then gravity pulls it 6px below where it started.
      const lift = Phaser.Math.FloatBetween(3, 6)

      this.tweens.add({
        targets: chunk,
        x: { value: x + dx, ease: 'Quad.easeOut' },
        y: { value: y + 6, ease: (t: number) => (1 + lift) * t * t - lift * t },
        angle: Phaser.Math.Between(-200, 200),
        alpha: { value: 0, ease: 'Quad.easeIn' },
        duration: Phaser.Math.Between(350, 450),
        onComplete: () => chunk.destroy(),
      })
    }
  }

  /**
   * The house as its story stands: locked until the deed, then shut unless someone is in the doorway,
   * as much of the loaf as is left, and a letter on the desk until it's read.
   */
  private dressHouse() {
    const stage = houseStage()
    const bread = LOAF[this.bread] ?? TILE.tableCrumbs
    let door: number = this.inDoorway() ? TILE.door : TILE.doorClosed

    if (stage === 'unowned') door = TILE.doorLocked

    if (this.tileAt(HOUSE.door) !== door) this.setTile(HOUSE.door, door, Boolean(this.map))

    if (this.tileAt(HOUSE.table) !== bread) this.setTile(HOUSE.table, bread, Boolean(this.map))
    const letter = stage !== 'unowned' && !quest.get().letterRead && currentLetter()
    const desk = letter ? TILE.deskLetter : TILE.desk

    if (this.tileAt(HOUSE.desk) !== desk) this.setTile(HOUSE.desk, desk, Boolean(this.map))
  }

  /** Whether the player or the traveler is in the doorway, or stepping into it. */
  private inDoorway() {
    const traveler = this.travelerNpc()
    const player = this.walkingTo ?? this.pos

    return (
      same(player, HOUSE.door) ||
      same(this.pos, HOUSE.door) ||
      Boolean(traveler && same(traveler, HOUSE.door)) ||
      Boolean(this.houseGuard && same(this.houseGuard, HOUSE.door)) ||
      this.monsters.some((monster) => same(monster, HOUSE.door))
    )
  }

  /** The door opens for whoever walks through it. */
  private openDoor() {
    if (this.tileAt(HOUSE.door) !== TILE.doorClosed) return
    this.setTile(HOUSE.door, TILE.door)

    if (this.canSee(HOUSE.door)) sfx('doorOpen')
  }

  /** Once nobody is in the doorway, the door swings shut behind them. */
  private closeDoorBehind() {
    if (this.tileAt(HOUSE.door) !== TILE.door || this.inDoorway()) return
    this.setTile(HOUSE.door, TILE.doorClosed)

    if (this.canSee(HOUSE.door)) sfx('doorClose')
  }

  /** Whether a tile is on screen, so the player only hears what they can see. */
  private canSee(p: Point) {
    return this.cameras.main.worldView.contains(center(p.x), center(p.y))
  }

  /** Follows the house's story and its door rules: new rules mean the traveler may come or go. */
  private watchHouse() {
    let { houseStage: stage, progress, letterRead } = quest.get()
    let rules = progress.houseRules
    let live = quest.get().house?.live ? quest.get().house?.version : undefined

    return quest.subscribe(() => {
      const next = quest.get()

      if (next.houseStage !== stage) {
        stage = next.houseStage

        // The bread letter says the traveler ate the loaf, so it's gone when the letter arrives.
        if (stage === 'bread') this.bread = 0
        this.dressHouse()
      }

      if (next.letterRead !== letterRead) {
        letterRead = next.letterRead
        this.dressHouse()
      }

      // Saving rules is when the traveler finds out if they're welcome.
      if (next.progress.houseRules !== rules) {
        rules = next.progress.houseRules
        void this.recheckHouse()
      }

      // Once Pomerium enforces new rules, the guard checks the house again.
      // The rules the game loaded with only matter if the player is already inside.
      const nowLive = next.house?.live ? next.house.version : undefined

      if (nowLive && nowLive !== live) {
        const first = live === undefined
        live = nowLive

        if (next.progress.houseRules && (!first || inHouse(this.pos))) void this.recheckHouse()
      }
    })
  }

  /** Walking in puts the house up as a route; then whoever Pomerium allows is inside. */
  private async cameHome() {
    const house = await enterHouse()

    if (!house) return

    // A public house has a slime in it already: one walked in with no session at all.
    if (house.version === 'public' && !this.monsters.some((monster) => monster.home === 'house')) {
      if (await slimeKnocks()) this.letSlimeIn()
    }
  }

  private travelerNpc() {
    return this.npcs.find((npc) => npc.npcId === 'traveler')
  }

  /**
   * The traveler roams the fields. Every so often they walk to the player's door and knock: a real
   * request through Pomerium. If it lets them in, they sit down and eat the bread, then wander off again.
   */
  private updateTraveler(time: number) {
    const traveler = this.travelerNpc()
    const plan = this.traveler

    if (!traveler || traveler.away || plan.moving || plan.plan === 'knock' || plan.plan === 'escorted') return
    plan.nextVisitAt ??= time + TRAVELER.firstVisitMs

    if (plan.plan === 'eat') {
      this.eatBread(traveler, time)

      return
    }

    if (time < plan.nextMoveAt) return
    plan.nextMoveAt = time + (plan.plan === 'roam' ? TRAVELER.roamMs * (1 + Math.random()) : 0)

    // The house has to be up as a route before there's a door to knock on.
    if (plan.plan === 'roam' && time >= plan.nextVisitAt && houseStage() !== 'unowned' && quest.get().house) {
      plan.nextVisitAt = time + TRAVELER.visitMs
      this.planTraveler('visit', this.pathFor(traveler, isDoorstep))
    }

    if (plan.plan === 'roam') {
      this.roam(traveler)

      return
    }

    const next = plan.path[0]

    if (!next) {
      this.travelerArrived(time)

      return
    }

    if (!this.travelerCanEnter(next)) {
      this.travelerBlocked(traveler, time)

      return
    }

    plan.path.shift()
    plan.blocked = 0
    this.stepTraveler(traveler, next)
  }

  private planTraveler(plan: TravelerPlan, path: Point[] = []) {
    this.traveler.plan = plan
    this.traveler.path = path
    this.traveler.blocked = 0
  }

  /** A random step around the fields, staying out of the house and the water. */
  private roam(traveler: NpcSprite) {
    const dir = DIRS[Math.floor(Math.random() * DIRS.length)] ?? 'down'
    const target = { x: traveler.x + STEP[dir].x, y: traveler.y + STEP[dir].y }

    if (!inFields(target) || inHouse(target) || !WALKABLE.has(this.tileAt(target))) return

    if (this.travelerCanEnter(target)) this.stepTraveler(traveler, target)
  }

  /** Something is in the way: wait a moment, then look for another way round. */
  private travelerBlocked(traveler: Point, time: number) {
    const plan = this.traveler
    const goal = plan.path.at(-1)
    plan.nextMoveAt = time + 500
    plan.blocked++

    if (plan.blocked < TRAVELER.patience || !goal) return
    plan.blocked = 0
    const throughDoor = plan.plan !== 'visit'
    const goalTest = plan.plan === 'enter' ? atTable : (p: Point) => same(p, goal)
    const around = this.pathFor(traveler, goalTest, { throughDoor, avoid: true })

    if (around.length > 0) plan.path = around
    // Nowhere to sit: they leave rather than stand in the player's way.
    else if (plan.plan === 'enter')
      this.planTraveler('leave', this.pathFor(traveler, isDoorstep, { throughDoor }))
    else if (plan.plan === 'visit') this.planTraveler('roam')
  }

  private travelerArrived(time: number) {
    const plan = this.traveler.plan

    if (plan === 'visit') void this.travelerKnocks()

    if (plan === 'enter') {
      this.planTraveler('eat')
      this.traveler.bites = 0
      this.traveler.nextBiteAt = time + (this.bread > 0 ? 0 : TRAVELER.emptyTableMs)
    }

    if (plan === 'leave') this.planTraveler('roam')
  }

  /** On the doorstep, the traveler knocks: Pomerium decides whether they come in. */
  private async travelerKnocks() {
    this.planTraveler('knock')
    const welcome = await travelerWelcome()
    const traveler = this.travelerNpc()

    if (!traveler || this.traveler.plan !== 'knock') return

    if (welcome) {
      this.planTraveler('enter', this.pathFor(traveler, isSeat, { throughDoor: true }))

      return
    }

    this.planTraveler('roam')

    if (this.near(HOUSE.door))
      quest.toast(
        'The traveler tries your door. No rule matches them, so Pomerium says no, and they wander off.',
        'allow',
      )
  }

  /**
   * New door rules: the guard checks everyone in the house and shows out whoever Pomerium turns away.
   * Rules that change mid-check get a check of their own.
   */
  private async recheckHouse() {
    if (this.escorting) {
      this.recheckAgain = true

      return
    }

    this.escorting = true

    do {
      this.recheckAgain = false
      await this.clearHouse()
    } while (this.recheckAgain)

    this.escorting = false
  }

  /** Knocks as whoever is inside, through Pomerium, and the guard shows out anyone it refuses. */
  private async clearHouse() {
    const intruders: Intruder[] = []
    const slimes = this.monsters.filter((monster) => monster.home === 'house')

    if (slimes.length > 0 && !(await slimeKnocks()))
      for (const slime of slimes) {
        // Stay put until the guard comes.
        slime.held = true
        intruders.push({
          body: slime,
          name: 'a slime',
          pronoun: 'it',
          release: () => {
            slime.home = 'fields'
            slime.held = false
          },
        })
      }

    const traveler = this.travelerNpc()
    const inside = this.traveler.plan === 'enter' || this.traveler.plan === 'eat'

    if (traveler && inside && !(await travelerWelcome())) {
      // Put the bread down and wait for the guard.
      this.planTraveler('escorted')
      intruders.push({
        body: traveler,
        name: 'the traveler',
        pronoun: 'them',
        release: () => {
          // Shown out, they don't come straight back.
          this.planTraveler('roam')
          this.traveler.nextVisitAt = this.time.now + TRAVELER.visitMs
        },
      })
    }

    const captain = this.npcs.find((npc) => npc.npcId === 'captain')
    const captainWelcome = await visitorWelcome('captain')

    const captainIn = this.captain === 'inside' || this.captain === 'visiting'

    if (captain && captainIn && !captainWelcome) {
      // Stop where they are, on the way in or inside, and wait for the guard.
      this.captain = 'shownOut'
      intruders.push({
        body: captain,
        name: 'the Captain',
        pronoun: 'them',
        release: () => void this.captainGoesHome(captain),
      })
    }

    for (const intruder of intruders) await this.showOut(intruder)

    await this.guardGoesBack()

    // Door rules of the player's own now let knights in: the Captain comes to say hello.
    const ownRules = quest.get().progress.houseRules !== null

    if (captain && ownRules && captainWelcome && !this.captainWasWelcome && this.captain === 'guild')
      void this.captainVisits(captain)

    this.captainWasWelcome = captainWelcome
  }

  /** The Captain appears on the path outside, comes in, says hello, and goes back to the guild in a while. */
  private async captainVisits(captain: NpcSprite) {
    this.captain = 'visiting'
    await this.waitUntilFree(OUTSIDE)
    await this.vanish(captain)
    captain.x = OUTSIDE.x
    captain.y = OUTSIDE.y
    captain.sprite.setPosition(center(OUTSIDE.x), center(OUTSIDE.y))
    await this.appear(captain)

    for (const step of this.pathFor(captain, (p) => same(p, CAPTAIN_SPOT), { throughDoor: true })) {
      await this.waitUntilFree(step)

      // New rules could have turned them away on the way in.
      if (this.captain !== 'visiting') return
      await this.walkBody(captain, step)
    }

    this.captain = 'inside'

    if (inHouse(this.pos) || this.near(HOUSE.door))
      quest.toast(
        'The Captain drops by: "Hello! Your door lets knights in, so I thought I\'d say hello."',
        'allow',
      )

    await this.pause(CAPTAIN_STAYS_MS)

    // Shown out by a guard in the meantime, or still here and ready to go.
    if (this.captain !== 'inside' || this.escorting) return

    for (const step of this.pathFor(captain, (p) => same(p, OUTSIDE), { throughDoor: true })) {
      await this.waitUntilFree(step)
      await this.walkBody(captain, step)
    }

    await this.captainGoesHome(captain)
  }

  /** Back to the Captain's post at the guild. */
  private async captainGoesHome(captain: NpcSprite) {
    const home = this.world.npcs.find((npc) => npc.npcId === 'captain')

    if (!home) return
    await this.vanish(captain)
    captain.x = home.x
    captain.y = home.y
    captain.sprite.setPosition(center(home.x), center(home.y))
    await this.appear(captain)
    this.captain = 'guild'
  }

  /** A short fade out, or straight away when the player prefers less motion. */
  private vanish(body: Body) {
    return this.fadeTo(body, 0)
  }

  private appear(body: Body) {
    return this.fadeTo(body, 1)
  }

  private fadeTo(body: Body, alpha: number) {
    if (!matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      body.sprite.setAlpha(alpha)

      return Promise.resolve()
    }

    return new Promise<void>((resolve) =>
      this.tweens.add({ targets: body.sprite, alpha, duration: 250, onComplete: () => resolve() }),
    )
  }

  /**
   * A guard comes in through the door, walks up to someone the door no longer lets in, and leads them
   * out, one step behind.
   */
  private async showOut(intruder: Intruder) {
    const { body } = intruder

    // Let them finish the step they're on. Anyone already outside needs no guard.
    while (this.traveler.moving && body === this.travelerNpc()) await this.pause(100)

    for (const monster of this.monsters) while (monster === body && monster.moving) await this.pause(100)

    if (!inHouse(body) && !same(body, HOUSE.door)) {
      intruder.release()

      return
    }

    const guard = this.houseGuard ?? this.callGuard()
    const beside = (p: Point) => Math.abs(p.x - body.x) + Math.abs(p.y - body.y) === 1

    for (const step of this.pathFor(guard, beside, { throughDoor: true })) {
      await this.waitUntilFree(step)
      await this.walkBody(guard, step)
    }

    if (this.near(HOUSE.door) && intruder.pronoun !== 'you')
      quest.toast(
        `A guard shows ${intruder.name} out. Your new door rules don't let ${intruder.pronoun} in.`,
        'allow',
      )

    // Out the door, with the intruder following in the guard's footsteps.
    for (const step of this.pathFor(guard, (p) => same(p, OUTSIDE), { throughDoor: true })) {
      await this.waitUntilFree(step)
      const behind = { x: guard.x, y: guard.y }

      intruder.stepping?.(behind)
      await Promise.all([this.walkBody(guard, step), this.walkBody(body, behind)])
    }

    intruder.release()
    this.closeDoorBehind()
  }

  /** The gate nearest the house, which the house's guard waits beside. */
  private nearestGate() {
    const distance = (guard: Guard) =>
      Math.abs(guard.gate.x - HOUSE.doorstep.x) + Math.abs(guard.gate.y - HOUSE.doorstep.y)

    return this.guards.reduce<Guard | undefined>(
      (best, guard) => (!best || distance(guard) < distance(best) ? guard : best),
      undefined,
    )
  }

  /** Where the house's guard waits: on the grass just inside the nearest gate, out of the road. */
  private guardPost(): Point {
    const gate = this.nearestGate()

    if (!gate) return OUTSIDE

    const beside = (p: Point) =>
      Math.max(Math.abs(p.x - gate.gate.x), Math.abs(p.y - gate.gate.y)) === 1 &&
      (this.tileAt(p) === TILE.grass || this.tileAt(p) === TILE.flowers) &&
      this.travelerCanEnter(p)

    return this.pathFor(HOUSE.doorstep, beside).at(-1) ?? OUTSIDE
  }

  /** The first time the house needs a guard, one comes through the nearest gate. */
  private callGuard(): Body {
    const post = this.guardPost()
    const sprite = this.add.sprite(center(post.x), center(post.y), 'npcs', GUARD_FRAME).setDepth(1)
    const guard = { ...post, sprite }

    this.houseGuard = guard

    if (matchMedia('(prefers-reduced-motion: no-preference)').matches)
      this.tweens.add({ targets: sprite, alpha: { from: 0, to: 1 }, duration: 300 })

    return guard
  }

  /** Once everyone unwelcome is outside, the guard walks back to wait by the gate. */
  private async guardGoesBack() {
    const guard = this.houseGuard

    if (!guard) return
    const post = this.guardPost()

    for (const step of this.pathFor(guard, (p) => same(p, post))) {
      await this.waitUntilFree(step)
      await this.walkBody(guard, step)
    }
  }

  /** One step for anyone, opening the door on the way through and shutting it after. */
  private walkBody(body: Body, to: Point) {
    body.x = to.x
    body.y = to.y

    if (same(to, HOUSE.door)) this.openDoor()

    return new Promise<void>((resolve) =>
      this.tweens.add({
        targets: body.sprite,
        x: center(to.x),
        y: center(to.y),
        duration: TRAVELER.stepMs,
        onComplete: () => {
          this.closeDoorBehind()
          resolve()
        },
      }),
    )
  }

  /** Waits a little while for a tile to clear, then goes ahead regardless, so nobody waits forever. */
  private async waitUntilFree(p: Point) {
    for (let tries = 0; tries < 20 && !this.travelerCanEnter(p); tries++) await this.pause(300)
  }

  private pause(ms: number) {
    return new Promise<void>((resolve) => this.time.delayedCall(ms, () => resolve()))
  }

  /**
   * At the table, a bite every so often: a piece of the loaf goes up to the traveler's mouth and is
   * chewed, now and then dropping a crumb. The loaf gets smaller every few bites, and once it's gone
   * (or if it already was) the traveler leaves.
   */
  private eatBread(traveler: NpcSprite, time: number) {
    const plan = this.traveler

    if (time < plan.nextBiteAt) return

    if (this.bread === 0) {
      this.planTraveler('leave', this.pathFor(traveler, isDoorstep, { throughDoor: true }))

      return
    }

    plan.nextBiteAt = time + TRAVELER.biteMs * (0.8 + Math.random() * 0.4)
    plan.bites++

    if (plan.bites % TRAVELER.bitesPerPiece === 0) {
      this.bread--
      this.dressHouse()
    }

    if (!this.canSee(traveler)) return
    sfx('munch')
    this.takeBite(traveler)

    if (Math.random() < CRUMB_CHANCE) this.dropCrumb(traveler)
  }

  /** A bite lifts off the loaf to the traveler's mouth, and they chew it out of sight. */
  private takeBite(traveler: NpcSprite) {
    const motion = matchMedia('(prefers-reduced-motion: no-preference)').matches
    const mouth = { x: center(traveler.x), y: center(traveler.y) + 2 }
    const morsel = this.add.image(mouth.x, mouth.y, this.pixelTexture('morsel', MORSEL)).setDepth(11)

    if (!motion) {
      this.time.delayedCall(MORSEL_CHEW_MS, () => morsel.destroy())

      return
    }

    // In a few whole steps, like the crumbs.
    const step = (t: number) => Math.round(t * CRUMB_FRAMES) / CRUMB_FRAMES

    morsel.setPosition(center(HOUSE.table.x), center(HOUSE.table.y) - 3)
    this.tweens.add({
      targets: morsel,
      x: { value: mouth.x, ease: step },
      y: { value: mouth.y, ease: step },
      duration: MORSEL_LIFT_MS,
      onComplete: () => {
        // Chewing: the traveler bobs twice, and the bite is gone.
        this.tweens.add({
          targets: traveler.sprite,
          y: center(traveler.y) - 1,
          duration: MORSEL_CHEW_MS / 4,
          yoyo: true,
          repeat: 1,
          ease: step,
          // Unless a guard has started leading them out mid-chew.
          onComplete: () => {
            if (this.traveler.plan === 'eat') traveler.sprite.setY(center(traveler.y))
          },
        })
        this.time.delayedCall(MORSEL_CHEW_MS / 2, () => morsel.destroy())
      },
    })
  }

  /** Once the loaf is gone, a fresh one turns up on the table a while later. */
  private bakeBread(time: number) {
    if (this.bread > 0 || houseStage() === 'unowned') {
      this.newLoafAt = undefined

      return
    }

    this.newLoafAt ??= time + NEW_LOAF_MS

    if (time < this.newLoafAt) return
    this.bread = WHOLE_LOAF
    this.dressHouse()

    if (inHouse(this.pos)) quest.toast('A fresh loaf of bread is on your table.', 'info')
  }

  /** Makes the crumb textures, once: each a few pixels in the loaf's colors. */
  private crumbTextures() {
    return CRUMBS.map((rows, i) => this.pixelTexture(`crumb-${i}`, rows))
  }

  /** A tiny texture drawn from rows of CRUMB_PALETTE keys, made once and then reused by its key. */
  private pixelTexture(key: string, rows: readonly string[]) {
    if (this.textures.exists(key)) return key
    const width = Math.max(...rows.map((row) => row.length))
    const canvas = this.textures.createCanvas(key, width, rows.length)
    const ctx = canvas?.getContext()

    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const color = CRUMB_PALETTE.get(row.charAt(x))

        if (!ctx || !color) continue
        ctx.fillStyle = color
        ctx.fillRect(x, y, 1, 1)
      }
    })
    canvas?.refresh()

    return key
  }

  /**
   * A crumb falls from the traveler's mouth in jerky steps, lies on the floor a while, then blinks
   * out, the way an old console would show it.
   */
  private dropCrumb(at: Point) {
    const motion = matchMedia('(prefers-reduced-motion: no-preference)').matches
    const keys = this.crumbTextures()

    const key = keys[Phaser.Math.Between(0, keys.length - 1)] ?? 'crumb-0'
    const x = center(at.x) + Phaser.Math.Between(-2, 2)
    const y = center(at.y) - 3
    const landX = x + Phaser.Math.Between(-6, 6)
    const landY = center(at.y) + Phaser.Math.Between(5, 7)
    const crumb = this.add.image(motion ? x : landX, motion ? y : landY, key).setDepth(11)
    const linger = CRUMB_LINGER_MS + Phaser.Math.Between(0, 1_000)

    if (!motion) {
      crumb.setDepth(0.5)
      this.time.delayedCall(linger, () => crumb.destroy())

      return
    }

    // y(t) = (1 + lift)t² − lift·t: a little hop out of the mouth, then down to the floor, drawn in
    // a few whole steps rather than smoothly.
    const lift = Phaser.Math.FloatBetween(0.3, 0.8)
    const step = (t: number) => Math.round(t * CRUMB_FRAMES) / CRUMB_FRAMES

    this.tweens.add({
      targets: crumb,
      x: { value: landX, ease: (t: number) => step(t) },
      y: { value: landY, ease: (t: number) => (1 + lift) * step(t) ** 2 - lift * step(t) },
      duration: Phaser.Math.Between(240, 320),
      onComplete: () => {
        // On the floor now, so whoever stands there is drawn over it.
        crumb.setDepth(0.5)
        this.blinkOut(crumb, linger)
      },
    })
  }

  /** After a while, blinks a crumb a few times and removes it. */
  private blinkOut(crumb: Phaser.GameObjects.Image, after: number) {
    this.time.delayedCall(after, () =>
      this.time.addEvent({
        delay: 90,
        repeat: 5,
        callback: () => crumb.setVisible(!crumb.visible),
      }),
    )
    this.time.delayedCall(after + 90 * 7, () => crumb.destroy())
  }

  private stepTraveler(traveler: NpcSprite, to: Point) {
    const plan = this.traveler
    plan.moving = true
    traveler.x = to.x
    traveler.y = to.y

    if (same(to, HOUSE.door)) this.openDoor()

    this.tweens.add({
      targets: traveler.sprite,
      x: center(to.x),
      y: center(to.y),
      duration: TRAVELER.stepMs,
      onComplete: () => {
        plan.moving = false
        this.closeDoorBehind()
      },
    })
  }

  /** A free tile the traveler could step onto: no one there, and the player isn't stepping onto it. */
  private travelerCanEnter(p: Point) {
    return !this.occupied(p) && !same(p, this.pos) && !(this.walkingTo && same(p, this.walkingTo))
  }

  /**
   * The traveler's shortest walk around the fields to a tile `goal` accepts, or none. Only on their way
   * in, once Pomerium has let them, or back out, do they go through the door.
   */
  private pathFor(
    from: Point,
    goal: (p: Point) => boolean,
    { throughDoor = false, avoid = false }: { throughDoor?: boolean; avoid?: boolean } = {},
  ): Point[] {
    const passable = (p: Point) => {
      const tile = this.tileAt(p)
      const door = throughDoor && (tile === TILE.door || tile === TILE.doorClosed)

      return inFields(p) && (WALKABLE.has(tile) || door) && (!avoid || this.travelerCanEnter(p))
    }

    const cameFrom = new Map<string, Point | null>([[keyOf(from), null]])
    const queue: Point[] = [from]

    for (let here = queue.shift(); here; here = queue.shift()) {
      if (goal(here)) {
        const path: Point[] = []

        for (
          let step: Point | null | undefined = here;
          step && !same(step, from);
          step = cameFrom.get(keyOf(step))
        )
          path.unshift(step)

        return path
      }

      for (const dir of DIRS) {
        const next = { x: here.x + STEP[dir].x, y: here.y + STEP[dir].y }

        if (cameFrom.has(keyOf(next)) || !passable(next)) continue
        cameFrom.set(keyOf(next), here)
        queue.push(next)
      }
    }

    return []
  }

  private near(p: Point, reach = 6) {
    return Math.abs(this.pos.x - p.x) + Math.abs(this.pos.y - p.y) <= reach
  }

  /** A field slime on the doorstep tries the door: a real request with no session. */
  private async slimeAtDoor(monster: Monster) {
    const now = performance.now()

    if (houseStage() === 'unowned' || now - this.slimeKnockedAt < SLIME_KNOCK_MS) return

    if (this.monsters.some((candidate) => candidate.home === 'house')) return
    this.slimeKnockedAt = now

    if (!quest.get().house) return

    if (await slimeKnocks()) {
      monster.sprite.destroy()
      this.monsters = this.monsters.filter((candidate) => candidate !== monster)
      this.letSlimeIn()

      if (inHouse(this.pos)) quest.toast('A slime squeezes in through your public door.', 'deny')

      return
    }

    if (Math.abs(this.pos.x - HOUSE.door.x) + Math.abs(this.pos.y - HOUSE.door.y) <= 6)
      quest.toast('A slime bounces off your door. With no session, it matches none of your rules.', 'allow')
  }

  /** A slime Pomerium let in appears just inside the door, and stays in the house. */
  private letSlimeIn() {
    const free = (p: Point) => !this.occupied(p) && !same(p, this.pos)
    const spot = SLIME_IN.find(free) ?? HOUSE.doorstep

    this.monsters.push({
      kind: 'bot',
      home: 'house',
      sprite: this.add.sprite(center(spot.x), center(spot.y), 'items', MONSTER.bot.frame).play('bot'),
      x: spot.x,
      y: spot.y,
      hp: MONSTER.bot.hp,
      nextMoveAt: 0,
      moving: false,
      held: false,
    })
  }

  private lockedHint() {
    if (performance.now() - this.lastRockHint < 2000) return
    this.lastRockHint = performance.now()
    lockedDoorDenied()
  }

  private rockHint() {
    if (performance.now() - this.lastRockHint < 2000) return
    this.lastRockHint = performance.now()
    quest.toast('A cracked rock blocks the way. A stronger sword might break it.', 'info')
  }

  /** A blow takes hit points off; a sword's knocks the monster back a tile, a spin's doesn't (it hits from every side). */
  private hitMonster(monster: Monster, damage: number, knockback = true) {
    monster.hp -= damage
    buzz(15)
    sfx(monster.hp > 0 ? 'slimeHit' : 'slimePop')
    monster.sprite.setTint(0xffffff)
    this.time.delayedCall(120, () => monster.sprite.setTint(MONSTER[monster.kind].tint ?? 0xffffff))

    if (monster.hp > 0) {
      // A spin cracks the armour but doesn't break it, and the player is told to go again.
      if (monster.kind === 'armoured' && !knockback)
        quest.toast('The spin cracks its armour. One more spin.', 'info')

      if (!knockback) return
      const back = { x: monster.x + STEP[this.dir].x, y: monster.y + STEP[this.dir].y }

      if (this.monsterCanEnter(monster, back)) this.moveMonster(monster, back)

      return
    }

    monster.sprite.destroy()
    this.monsters = this.monsters.filter((candidate) => candidate !== monster)

    // An open house would be an endless supply of slimes, so the ones inside don't count for the Captain.
    if (monster.home === 'house') {
      quest.toast(
        quest.get().progress.houseRules
          ? 'Slime defeated. Your door rules keep the rest out.'
          : 'Slime defeated. But your door is public, so the next slime can walk right in.',
        'info',
      )

      return
    }

    // The armoured slimes are chapter three's: they never count toward the Captain's quota.
    if (monster.kind === 'armoured') {
      quest.toast('Armoured slime defeated.', 'info')

      return
    }

    quest.send({ type: 'MONSTER_DEFEATED', kind: monster.kind })
    const count = Math.min(defeated()[monster.kind], KNIGHT_QUOTA)
    quest.toast(
      `${MONSTER[monster.kind].name} defeated (${count} of ${KNIGHT_QUOTA} for the Captain)`,
      'info',
    )
  }

  /** Bot slimes walk the fields and stay out of the water; one let into the house stays inside. Armoured ones keep to the grounds. */
  private monsterCanEnter(monster: Monster, p: Point) {
    const areas = new Map<Monster['home'], boolean>([
      ['house', inHouse(p)],
      ['grounds', inGrounds(p)],
      ['fields', inFields(p) && !inHouse(p)],
    ])

    const area = areas.get(monster.home)

    return area && WALKABLE.has(this.tileAt(p)) && !this.occupied(p) && !same(p, this.pos)
  }

  private moveMonster(monster: Monster, target: Point) {
    monster.moving = true
    monster.x = target.x
    monster.y = target.y
    this.tweens.add({
      targets: monster.sprite,
      x: center(target.x),
      y: center(target.y),
      duration: 220,
      onComplete: () => {
        monster.moving = false
      },
    })
  }

  /** Each monster drifts at random, or heads for the player when near; stepping into the player bites. */
  /** One monster on a tile: the bot slimes of the fields or an armoured slime of the grounds. */
  private spawnMonster(kind: MonsterType, spot: Point): Monster {
    return {
      kind,
      sprite: this.add
        .sprite(center(spot.x), center(spot.y), 'items', MONSTER[kind].frame)
        .play(kind)
        .setTint(MONSTER[kind].tint ?? 0xffffff),
      home: kind === 'armoured' ? ('grounds' as const) : ('fields' as const),
      x: spot.x,
      y: spot.y,
      hp: MONSTER[kind].hp,
      nextMoveAt: 0,
      moving: false,
      held: false,
    }
  }

  /** Puts the armoured slimes in the grounds, once, when the player has learned the spin that can hurt them. */
  private spawnArmoured() {
    if (this.armouredSpawned || !quest.get().spinUnlocked) return
    this.armouredSpawned = true
    this.monsters.push(...this.world.armoured.map((spot) => this.spawnMonster('armoured', spot)))
  }

  private updateMonsters(time: number) {
    this.spawnArmoured()

    for (const monster of this.monsters) {
      if (monster.held || monster.moving || time < monster.nextMoveAt) continue
      monster.nextMoveAt = time + 600 + Math.random() * 700
      const dx = this.pos.x - monster.x
      const dy = this.pos.y - monster.y
      const chase = Math.abs(dx) + Math.abs(dy) <= 5 && Math.random() < 0.6

      const dir: Dir = chase
        ? Math.abs(dx) > Math.abs(dy)
          ? dx > 0
            ? 'right'
            : 'left'
          : dy > 0
            ? 'down'
            : 'up'
        : (DIRS[Math.floor(Math.random() * DIRS.length)] ?? 'down')

      const target = { x: monster.x + STEP[dir].x, y: monster.y + STEP[dir].y }

      if (same(target, this.pos) && !this.mode.walking()) {
        this.hurt(dir)
        continue
      }

      if (this.monsterCanEnter(monster, target)) this.moveMonster(monster, target)

      if (monster.home === 'fields' && same(monster, HOUSE.doorstep)) void this.slimeAtDoor(monster)
    }
  }

  private inPond(p: Point, pond: Pond) {
    const inside = p.x >= pond.x0 && p.x <= pond.x1 && p.y >= pond.y0 && p.y <= pond.y1

    return inside && this.tileAt(p) === TILE.water && !this.occupied(p) && !same(p, this.pos)
  }

  /** Puts a fish on a free pond tile; if the dog and the other fish fill the pond, tries again shortly. */
  private spawnFish(pond: Pond) {
    const free: Point[] = []

    for (let y = pond.y0; y <= pond.y1; y++)
      for (let x = pond.x0; x <= pond.x1; x++) if (this.inPond({ x, y }, pond)) free.push({ x, y })
    const spot = free[Math.floor(Math.random() * free.length)]

    if (!spot) {
      this.time.delayedCall(2000, () => this.spawnFish(pond))

      return
    }

    const sprite = this.add.sprite(center(spot.x), center(spot.y), 'items', FISH_FRAME).play('fish')
    this.fish.push({ sprite, pond, x: spot.x, y: spot.y, nextMoveAt: 0, moving: false })
  }

  private catchFish(fish: Fish) {
    if (!eatFish()) return
    fish.sprite.destroy()
    this.fish = this.fish.filter((candidate) => candidate !== fish)
    this.time.delayedCall(FISH_RESPAWN_MS, () => this.spawnFish(fish.pond))
  }

  /** Fish drift around the pond at random, turning to face the way they swim. */
  private updateFish(time: number) {
    for (const fish of this.fish) {
      if (fish.moving || time < fish.nextMoveAt) continue
      fish.nextMoveAt = time + 800 + Math.random() * 1200
      const dir = DIRS[Math.floor(Math.random() * DIRS.length)] ?? 'left'
      const target = { x: fish.x + STEP[dir].x, y: fish.y + STEP[dir].y }

      if (!this.inPond(target, fish.pond)) continue

      if (dir === 'left' || dir === 'right') fish.sprite.setFlipX(dir === 'right')
      fish.moving = true
      fish.x = target.x
      fish.y = target.y
      this.tweens.add({
        targets: fish.sprite,
        x: center(target.x),
        y: center(target.y),
        duration: 400,
        onComplete: () => {
          fish.moving = false
        },
      })
    }
  }

  /** A phish the player refused gives up: it fades away and doesn't come back. */
  private turnAway(phish: Phish) {
    this.phish = this.phish.filter((candidate) => candidate !== phish)
    quest.progress({ phishTurnedAway: [...quest.get().progress.phishTurnedAway, phish.index] })
    this.tweens.add({
      targets: phish.sprite,
      alpha: 0,
      y: phish.sprite.y - 6,
      duration: 500,
      onComplete: () => phish.sprite.destroy(),
    })
  }

  /** A phish that spots the player nearby beckons them over, like a lure in the dark. */
  private callOutPhish(time: number) {
    for (const phish of this.phish) {
      const near = Math.abs(phish.x - this.pos.x) + Math.abs(phish.y - this.pos.y) <= PHISH_CALL.reach

      if (!near || time - phish.calledAt < PHISH_CALL.ms) continue
      phish.calledAt = time
      quest.toast('A robed figure waves you over: "Psst! Your session is about to expire!"', 'info')
    }
  }

  /** Takes a hit coming from `dir` (the direction the attacker was moving). */
  private hurt(dir: Dir) {
    if (this.mode.invulnerable() || !this.player) return
    this.mode.send({ type: 'HIT' })
    const hp = quest.get().hp - HIT_DAMAGE
    this.tweens.add({ targets: this.player, alpha: 0.2, duration: 90, yoyo: true, repeat: 4 })

    if (hp <= 0) {
      sfx('faint')
      knockedOut()

      return
    }

    sfx('bite')
    quest.setHp(hp)
    const back = { x: this.pos.x + STEP[dir].x, y: this.pos.y + STEP[dir].y }

    if (this.mode.idle() && PLAYER_TERRAIN.has(this.tileAt(back)) && !this.occupied(back)) {
      const facing = this.dir
      this.walk(back)
      this.dir = facing
    }
  }

  /** In water only the dog's head and collar show above the surface. */
  private swim(swimming: boolean) {
    if (swimming) this.player?.setCrop(0, 0, T, SWIM_DEPTH)
    else this.player?.setCrop()
  }

  private respawn(message: string) {
    this.closeGate()
    this.pos = this.world.spawn
    this.player?.setPosition(center(this.pos.x), center(this.pos.y))
    this.closeDoorBehind()
    this.swim(false)
    quest.setHp(MAX_HP)
    quest.progress({ x: this.pos.x, y: this.pos.y })
    quest.setRegion(regionAt(this.pos))
    quest.toast(message, 'info')
  }
}

declare global {
  var __quest: { readonly game: Phaser.Game; readonly quest: typeof quest } | undefined
}

export function startGame(parent: HTMLElement) {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    // Keys reach the game only while its board has focus, so a focused button keeps its Enter and Space.
    input: { keyboard: { target: parent } },
    width: VIEW.width,
    height: VIEW.height,
    pixelArt: true,
    // sound.ts makes every sound itself; Phaser would only open a second, unused AudioContext.
    audio: { noAudio: true },
    backgroundColor: '#14111f',
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [KingdomScene],
  })

  // Handy for poking at state from devtools, and used by the integration tests.
  globalThis.__quest = { game, quest }

  return game
}

/** Shows this many game pixels across and down: the board's size, in tiles, times the tile size. */
export function resizeGame(game: Phaser.Game, view: { readonly width: number; readonly height: number }) {
  // Measure the board first: Phaser checks its size on a timer, which may not have caught this change yet.
  game.scale.getParentBounds()
  game.scale.setGameSize(view.width, view.height)
}
