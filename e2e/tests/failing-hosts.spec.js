import { test, expect } from '@playwright/test'
import { openDashboard, goToSection } from './helpers.js'

const host = (id, last_status) => ({ id, hostname: `host-${id}.example.com`, last_update: null, last_status, last_error: null })

// Serves these hosts as the status; returns a function that replaces them.
async function mockHosts(page, hosts) {
  await page.route('**/api/status/', route => route.fulfill({ json: { current_ip: '1.2.3.4', last_check: null, next_check: null, hosts } }))
  return (next) => { hosts = next }
}

const notice = (page) => page.getByRole('link', { name: /failing/ })

test('the header counts the failed hosts in every section', async ({ page }) => {
  await mockHosts(page, [host(1, false), host(2, true), host(3, false), host(4, null)])
  for (const section of ['status', 'hosts', 'history', 'settings']) {
    // A fresh load, so the count cannot come from another section.
    await page.goto(`/#${section}`)
    await page.reload()
    await expect(page.locator(`#${section}-section`)).toBeVisible()
    await expect(notice(page), section).toHaveText('2 failing')
  }
})

test('the notice opens Status', async ({ page }) => {
  await mockHosts(page, [host(1, false)])
  await openDashboard(page)
  await goToSection(page, 'settings')
  await notice(page).click()
  await expect(page.locator('#status-section')).toBeVisible()
})

test('there is no notice without failures', async ({ page }) => {
  await mockHosts(page, [host(1, true), host(2, null)])
  await openDashboard(page)
  await expect(page.locator('#host-status-table tbody tr')).toHaveCount(2)
  await expect(notice(page)).toHaveCount(0)
})

test('the notice goes away once an update succeeds', async ({ page }) => {
  const setHosts = await mockHosts(page, [host(1, false)])
  await page.route('**/api/status/trigger', route => route.fulfill({ json: { success: true, message: 'Done' } }))
  await openDashboard(page)
  await expect(notice(page)).toBeVisible()
  setHosts([host(1, true)])
  await page.getByRole('button', { name: 'Update now' }).click()
  await expect(notice(page)).toHaveCount(0)
})

test('the notice is not shown, and the error is, when the status fails to load', async ({ page }) => {
  await mockHosts(page, [host(1, false)])
  await openDashboard(page)
  await expect(notice(page)).toBeVisible()
  await page.route('**/api/status/', route => route.fulfill({ status: 500, body: 'error' }))
  for (const section of ['hosts', 'history', 'settings', 'status']) {
    await goToSection(page, section)
    await expect(page.locator('#status-message'), section).toHaveText('Could not load the status. Reload the page to try again.')
    await expect(notice(page), section).toHaveCount(0)
  }
})

test('a late response does not replace a newer count', async ({ page }) => {
  await mockHosts(page, [host(1, true)])
  await openDashboard(page)
  await expect(page.locator('#host-status-table tbody tr')).toHaveCount(1)

  // Hosts asks first and is answered last, with a failure that is already solved.
  let answerLate
  const held = new Promise(resolve => { answerLate = resolve })
  await page.route('**/api/status/', async route => {
    await held
    await route.fulfill({ json: { current_ip: null, last_check: null, next_check: null, hosts: [host(1, false)] } })
  }, { times: 1 })
  const asked = page.waitForRequest('**/api/status/')
  await goToSection(page, 'hosts')
  const late = (await asked).response()
  await goToSection(page, 'status')
  answerLate()
  await (await late).finished()
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 100)))
  await expect(notice(page)).toHaveCount(0)
})

test('the focus is kept when the notice goes away', async ({ page }) => {
  const setHosts = await mockHosts(page, [host(1, false)])
  await openDashboard(page)
  await goToSection(page, 'settings')
  await notice(page).focus()
  setHosts([host(1, true)])
  await page.keyboard.press('Enter')
  await expect(notice(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Status', exact: true })).toBeFocused()
})

test.describe('on a phone', () => {
  test.use({ isMobile: true, hasTouch: true })

  for (const width of [320, 360, 412]) {
    for (const text of [100, 125, 150, 200]) {
      test(`the header fits ${width}px with the text at ${text}%`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 700 })
        const cdp = await context.newCDPSession(page)
        await cdp.send('Page.setFontSizes', { fontSizes: { standard: 16 * text / 100 } })
        await mockHosts(page, Array.from({ length: 12 }, (_, i) => host(i + 1, false)))
        await openDashboard(page)
        await goToSection(page, 'settings')
        await expect(notice(page)).toHaveText('12 failing')

        const link = await notice(page).boundingBox()
        const logout = await page.getByRole('button', { name: 'Log out' }).boundingBox()
        const brand = await page.locator('.brand').boundingBox()
        expect(logout.width).toBe(44)
        expect(logout.x + logout.width).toBeLessThanOrEqual(width)
        expect(link.x + link.width).toBeLessThanOrEqual(logout.x)
        expect(brand.x + brand.width).toBeLessThanOrEqual(link.x)
      })
    }
  }
})
