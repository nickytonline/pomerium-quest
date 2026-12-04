import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { createServer, type ViteDevServer } from 'vite-plus'

const PORTRAIT = { width: 390, height: 640 }
const LANDSCAPE = { width: 844, height: 390 }

const ACTIONS = [
  'Resume',
  'Journal',
  'Save game',
  'Music',
  'Sound effects',
  'Restart',
  'Quit to title',
] as const

let server: ViteDevServer
let browser: Browser
let origin: string

beforeAll(async () => {
  process.env['QUEST_AVIARY_ORIGIN'] ??= 'https://aviary.localhost.pomerium.io'
  server = await createServer({
    root: new URL('../..', import.meta.url).pathname,
    configFile: new URL('../../vite.config.ts', import.meta.url).pathname,
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  })
  await server.listen()
  const address = server.httpServer?.address()

  if (!(address instanceof Object) || !('port' in address)) throw new Error('dev server has no address')
  origin = `http://127.0.0.1:${address.port}`
  browser = await chromium.launch({
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  })
}, 120_000)

afterAll(async () => {
  await browser?.close()
  await server?.close()
})

async function emulateTouch(page: Page) {
  const session = await page.context().newCDPSession(page)

  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  // Skip the sheet's slide-in so hit-testing runs against the settled layout.
  await session.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'any-pointer', value: 'coarse' },
      { name: 'pointer', value: 'coarse' },
      { name: 'hover', value: 'none' },
      { name: 'prefers-reduced-motion', value: 'reduce' },
    ],
  })
}

async function openPausedGame(page: Page, view: { readonly width: number; readonly height: number }) {
  await page.addInitScript(() => {
    localStorage.setItem('pomerium-quest/progress/v1', JSON.stringify({ playedBefore: true }))
    const original = window.fetch.bind(window)

    window.fetch = async (input, init) => {
      const url = new Request(input, init).url

      if (url.includes('/zones/oracle')) {
        return new Response('{}', { status: 401, headers: { 'content-type': 'application/json' } })
      }

      return original(input, init)
    }
  })
  await page.setViewportSize(view)
  await page.goto(origin, { waitUntil: 'networkidle' })
  await emulateTouch(page)
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Press Enter/ }).click()
  await page.getByRole('button', { name: /^Menu/ }).click()
  await page.getByRole('dialog', { name: 'Paused' }).waitFor({ state: 'visible' })
}

async function assertPauseActionsClearOfControls(
  page: Page,
  view: { readonly width: number; readonly height: number },
) {
  expect(await page.locator('.kingdom[data-touch]').count()).toBe(1)
  expect(await page.getByLabel('Direction pad').count()).toBe(1)
  expect(await page.getByLabel('Actions').count()).toBe(1)

  const menu = page.getByRole('dialog', { name: 'Paused' })

  expect(await menu.evaluate((el) => el.classList.contains('sheet-drawer'))).toBe(true)

  const stacking = await page.evaluate(() => {
    const sheet = document.querySelector('.sheet-drawer')
    const dpad = document.querySelector('[aria-label="Direction pad"]')
    const actions = document.querySelector('[aria-label="Actions"]')
    const z = (el: Element | null) => (el ? Number.parseFloat(getComputedStyle(el).zIndex) || 0 : 0)

    return { sheet: z(sheet), dpad: z(dpad), actions: z(actions) }
  })

  expect(stacking.sheet).toBeGreaterThan(stacking.dpad)
  expect(stacking.sheet).toBeGreaterThan(stacking.actions)

  const overlap = await page.evaluate(() => {
    const sheet = document.querySelector('.sheet-drawer')?.getBoundingClientRect()
    const dpad = document.querySelector('[aria-label="Direction pad"]')?.getBoundingClientRect()
    const actions = document.querySelector('[aria-label="Actions"]')?.getBoundingClientRect()

    const hits = (a?: DOMRect, b?: DOMRect) =>
      Boolean(a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)

    return { dpad: hits(sheet, dpad), actions: hits(sheet, actions) }
  })

  // Portrait: the bottom sheet covers the pad. Landscape: the side sheet covers A/B.
  expect(overlap.dpad || overlap.actions).toBe(true)

  for (const label of ACTIONS) {
    const button = menu.getByRole('button', { name: new RegExp(`^${label}`) })

    await button.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
    const box = await button.boundingBox()

    expect(box).toBeTruthy()

    if (!box) continue

    const x = Math.min(Math.max(box.x + box.width / 2, 0), view.width - 1)
    const y = Math.min(Math.max(box.y + box.height / 2, 0), view.height - 1)

    expect(x).toBeGreaterThanOrEqual(0)
    expect(x).toBeLessThan(view.width)
    expect(y).toBeGreaterThanOrEqual(0)
    expect(y).toBeLessThan(view.height)

    const hit = await page.evaluate(
      ({ x, y }) => {
        const target = document.elementFromPoint(x, y)
        const hitButton = target instanceof Element ? target.closest('button') : null

        const overControl = Boolean(
          target instanceof Element &&
          (target.closest('[aria-label="Direction pad"]') || target.closest('[aria-label="Actions"]')),
        )

        const inSheet = Boolean(target instanceof Element && target.closest('.sheet-drawer'))

        return {
          text: hitButton?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
          overControl,
          inSheet,
        }
      },
      { x, y },
    )

    if (hit.overControl || !hit.inSheet || !hit.text.startsWith(label)) {
      throw new Error(`${label} not tappable: ${JSON.stringify({ hit, box, view })}`)
    }
  }
}

async function withPage(
  run: (page: Page) => Promise<void>,
  view: { readonly width: number; readonly height: number },
) {
  const context: BrowserContext = await browser.newContext({
    viewport: view,
    hasTouch: true,
    isMobile: true,
  })

  const page = await context.newPage()

  try {
    await run(page)
  } finally {
    await context.close()
  }
}

describe('pause menu on a phone with on-screen controls', () => {
  it('keeps every pause action clear of the D-pad and A/B buttons in portrait', async () => {
    await withPage(async (page) => {
      await openPausedGame(page, PORTRAIT)
      await assertPauseActionsClearOfControls(page, PORTRAIT)
    }, PORTRAIT)
  }, 120_000)

  it('keeps every pause action clear of the side controls in landscape', async () => {
    await withPage(async (page) => {
      await openPausedGame(page, LANDSCAPE)
      await assertPauseActionsClearOfControls(page, LANDSCAPE)
    }, LANDSCAPE)
  }, 120_000)
})
