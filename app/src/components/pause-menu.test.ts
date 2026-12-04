import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test'
import { chromium, type Browser, type Page } from 'playwright'
import { createServer, type ViteDevServer } from 'vite-plus'

const VIEW = { width: 390, height: 640 }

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
    channel: 'chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  })
}, 120_000)

afterAll(async () => {
  await browser?.close()
  await server?.close()
})

async function openPausedGame(page: Page) {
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
  await page.setViewportSize(VIEW)
  await page.goto(origin, { waitUntil: 'networkidle' })
  const session = await page.context().newCDPSession(page)

  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  await session.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'any-pointer', value: 'coarse' },
      { name: 'pointer', value: 'coarse' },
      { name: 'hover', value: 'none' },
    ],
  })
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Press Enter/ }).click()
  await page.getByRole('button', { name: /^Menu/ }).click()
  await page.getByRole('dialog', { name: 'Paused' }).waitFor({ state: 'visible' })
}

describe('pause menu on a phone with on-screen controls', () => {
  it('keeps every pause action clear of the D-pad and A/B buttons', async () => {
    const page = await browser.newPage()

    try {
      await openPausedGame(page)
      expect(await page.locator('.kingdom[data-touch]').count()).toBe(1)
      expect(await page.getByLabel('Direction pad').isVisible()).toBe(true)
      expect(await page.getByLabel('Actions').isVisible()).toBe(true)

      const menu = page.getByRole('dialog', { name: 'Paused' })

      expect(await menu.evaluate((el) => el.classList.contains('sheet-drawer'))).toBe(true)

      for (const label of ACTIONS) {
        const button = menu.getByRole('button', { name: new RegExp(`^${label}`) })

        await button.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }))
        const box = await button.boundingBox()

        expect(box).toBeTruthy()

        if (!box) continue

        expect(box.y + box.height).toBeLessThanOrEqual(VIEW.height)
        expect(box.y).toBeGreaterThanOrEqual(0)

        const hit = await page.evaluate(
          ({ x, y }) => {
            const target = document.elementFromPoint(x, y)
            const hitButton = target instanceof Element ? target.closest('button') : null

            return {
              text: hitButton?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
              overControl: Boolean(
                target instanceof Element &&
                (target.closest('[aria-label="Direction pad"]') || target.closest('[aria-label="Actions"]')),
              ),
            }
          },
          { x: box.x + box.width / 2, y: box.y + box.height / 2 },
        )

        if (hit.overControl || !hit.text.startsWith(label)) {
          throw new Error(`${label} not tappable: ${JSON.stringify({ hit, box })}`)
        }
      }
    } finally {
      await page.close()
    }
  }, 120_000)
})
