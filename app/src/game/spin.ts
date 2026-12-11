// The spin attack's rules, kept apart from the scene so they can be tested without Phaser.

/** The key that spins the sword once the player has learned how. The deed, the hint and the intro name it. */
export const SPIN_KEY = { code: 'KeyK', label: 'K', name: 'the K key' } as const

/** A spin must wait this long after the last one, so holding the key down doesn't spin forever. */
export const SPIN_COOLDOWN_MS = 800

/** How long the sword takes to sweep a full circle. */
export const SPIN_MS = 200

/** The Captain's "show me" spin is slower, so the player can see their character turn all the way round. */
export const DEMO_SPIN_MS = 700

interface Point {
  readonly x: number
  readonly y: number
}

/** The eight tiles around a position: a spin reaches all of them at once. */
export function spinTiles(at: Point): Point[] {
  const tiles: Point[] = []

  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) if (dx !== 0 || dy !== 0) tiles.push({ x: at.x + dx, y: at.y + dy })

  return tiles
}

/** A sword blow takes this many hit points off a monster. */
export const swordDamage = (steel: boolean) => (steel ? 2 : 1)

/** A spin hits one harder than the same sword's plain blow. */
export const spinDamage = (steel: boolean) => swordDamage(steel) + 1

interface SpinState {
  /** The player has learned the spin. */
  readonly unlocked: boolean
  readonly steel: boolean
  readonly now: number
  /** The time from which the next spin is allowed. */
  readonly readyAt: number
}

/** Whether a spin starts now: learned, with the steel sword (the wooden one is too light), and rested. */
export const canSpin = ({ unlocked, steel, now, readyAt }: SpinState) => unlocked && steel && now >= readyAt

/** Armour turns a plain sword blow aside; only a spin gets through it. */
export const turnsAside = (armoured: boolean, spinning: boolean) => armoured && !spinning
