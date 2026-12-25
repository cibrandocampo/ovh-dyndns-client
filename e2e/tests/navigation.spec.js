import { test, expect } from '@playwright/test'
import { openDashboard, goToSection } from './helpers.js'

const SECTIONS = ['status', 'hosts', 'history', 'settings']

const mainNav = (page) => page.getByRole('navigation', { name: 'Main' })

// Waits for the pill and the labels to stop moving.
const settled = (page) =>
  expect.poll(() => page.locator('.nav-links').evaluate(ul => ul.getAnimations({ subtree: true }).length)).toBe(0)

// Boxes of the bar's parts, as drawn.
const measure = (page) => page.locator('.nav-links').evaluate((ul) => {
  const pill = getComputedStyle(ul, '::before')
  const current = ul.querySelector('[aria-current="page"]')
  const tab = current.getBoundingClientRect()
  return {
    pillOffset: ul.getBoundingClientRect().left + parseFloat(pill.left) - tab.left,
    pillExtraWidth: parseFloat(pill.width) - tab.width,
    labels: [...ul.querySelectorAll('.nav-link-label')].filter(l => l.getBoundingClientRect().width > 0).map(l => l.textContent),
    clipped: current.querySelector('.nav-link-label').scrollWidth > current.querySelector('.nav-link-label').clientWidth + 1,
    overflow: ul.scrollWidth > ul.clientWidth,
    smallest: Math.min(...[...ul.querySelectorAll('a')].flatMap(a => [a.getBoundingClientRect().width, a.getBoundingClientRect().height])),
  }
})

for (const viewport of [{ width: 320, height: 640 }, { width: 1280, height: 800 }]) {
  test.describe(`bottom bar at ${viewport.width}px`, () => {
    test.use({ viewport })

    test('sits at the bottom, with the pill and the label on the current tab only', async ({ page }) => {
      await openDashboard(page)
      for (const section of [...SECTIONS.slice(1), 'status']) {
        await goToSection(page, section)
        await settled(page)
        const bar = await mainNav(page).boundingBox()
        expect(Math.round(bar.y + bar.height)).toBe(viewport.height)

        const m = await measure(page)
        expect(Math.abs(m.pillOffset), section).toBeLessThanOrEqual(1)
        expect(Math.abs(m.pillExtraWidth), section).toBeLessThanOrEqual(1)
        expect(m.labels.map(l => l.toLowerCase())).toEqual([section])
        expect(m.clipped, section).toBe(false)
        expect(m.overflow, section).toBe(false)
        expect(m.smallest, section).toBeGreaterThanOrEqual(44)
      }
    })
  })
}

for (const width of [320, 412]) {
  test(`every tab stays on a ${width}px screen with the text at 200%`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 800 })
    const cdp = await context.newCDPSession(page)
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } })
    await openDashboard(page)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe('32px')
    for (const section of [...SECTIONS.slice(1), 'status']) {
      await goToSection(page, section)
      await settled(page)
      const edges = await page.locator('.nav-links a').evaluateAll(tabs => tabs.map(t => t.getBoundingClientRect()).map(r => [r.left, r.right]).flat())
      expect(Math.min(...edges), section).toBeGreaterThanOrEqual(0)
      expect(Math.max(...edges), section).toBeLessThanOrEqual(width)
      expect((await measure(page)).clipped, section).toBe(false)
    }
  })
}

test('icon-only tabs keep their accessible name', async ({ page }) => {
  await openDashboard(page)
  for (const name of ['Status', 'Hosts', 'History', 'Settings']) {
    await expect(mainNav(page).getByRole('link', { name, exact: true })).toBeVisible()
  }
})

// The slide lasts 200 ms, so it is read in the same task that starts it.
const slidesOnChange = (page) => page.evaluate(async () => {
  const changed = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }))
  document.querySelector('.nav-link[data-section="settings"]').click()
  await changed
  return document.querySelector('.nav-links').getAnimations({ subtree: true }).some(a => a.effect.pseudoElement === '::before')
})

test('the pill slides to the new tab', async ({ page }) => {
  await openDashboard(page)
  await settled(page)
  expect(await slidesOnChange(page)).toBe(true)
})

test('the pill does not slide with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await openDashboard(page)
  expect(await slidesOnChange(page)).toBe(false)
  await expect(page.locator('#settings-section')).toBeVisible()
})

test.describe('long section', () => {
  test.use({ viewport: { width: 390, height: 500 } })

  test.beforeEach(async ({ page }) => {
    const hosts = Array.from({ length: 40 }, (_, i) => ({
      id: i + 1, hostname: `host-${i + 1}.example.com`, username: 'user', last_update: null, last_status: null, last_error: null, created_at: null,
    }))
    await page.route('**/api/hosts/', route => route.fulfill({ json: hosts }))
    await openDashboard(page)
    await goToSection(page, 'hosts')
    await expect(page.locator('#hosts-table tbody tr')).toHaveCount(40)
  })

  test('the bar does not cover the end of the content', async ({ page }) => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const table = await page.locator('#hosts-table').boundingBox()
    const bar = await mainNav(page).boundingBox()
    expect(table.y + table.height).toBeLessThanOrEqual(bar.y)
  })

  test('another section opens at its top', async ({ page }) => {
    // Both sections are long, so only an explicit scroll gets back to the top.
    await page.evaluate(() => { document.getElementById('main-content').style.minHeight = '3000px' })
    await page.evaluate(() => window.scrollTo(0, 1000))
    await goToSection(page, 'settings')
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0)
  })
})

// A table wider than the phone must not enlarge the area the fixed bar is placed in
// (`minimum-scale` in the viewport tag).
test.describe('on a phone with the text at 200%', () => {
  test.use({ viewport: { width: 360, height: 700 }, isMobile: true, hasTouch: true })

  test.beforeEach(async ({ page, context }) => {
    const host = { id: 1, hostname: 'home.example.com', username: 'user', last_update: '2020-12-25T10:00:00Z', last_status: true, last_error: null, created_at: null }
    await page.route('**/api/status/', route => route.fulfill({ json: { current_ip: '1.2.3.4', last_check: null, next_check: null, hosts: [host] } }))
    const cdp = await context.newCDPSession(page)
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: 32 } })
    await openDashboard(page)
    await expect(page.locator('#host-status-table tbody tr')).toHaveCount(1)
  })

  test('the bar is on screen when the page loads', async ({ page }) => {
    const { bar, screen } = await page.evaluate(() => {
      const { left, right, top, bottom } = document.querySelector('.nav-links').getBoundingClientRect()
      const v = visualViewport
      return { bar: { left, right, top, bottom }, screen: { right: v.offsetLeft + v.width, bottom: v.offsetTop + v.height, width: v.width } }
    })
    expect(screen.width).toBe(360)
    expect(bar.left).toBeGreaterThanOrEqual(0)
    expect(bar.right).toBeLessThanOrEqual(screen.right)
    expect(bar.bottom).toBeLessThanOrEqual(screen.bottom)
  })

  test('the page can still be zoomed in', async ({ page, context }) => {
    const cdp = await context.newCDPSession(page)
    const fingers = (gap) => [{ x: 180, y: 300 - gap, id: 0 }, { x: 180, y: 300 + gap, id: 1 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40) })
    for (let gap = 50; gap <= 160; gap += 10) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(gap) })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => page.evaluate(() => visualViewport.scale)).toBeGreaterThan(1.5)
  })
})
