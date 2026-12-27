import { test, expect } from '@playwright/test'
import { openDashboard, goToSection } from './helpers.js'

const host = {
  id: 1,
  hostname: 'home.example.com',
  username: 'user',
  last_update: null,
  last_status: false,
  last_error: 'Authentication failed',
  created_at: null,
}

test.describe('Dialogs', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/hosts/', route => route.fulfill({ json: [host] }))
    await openDashboard(page)
    await goToSection(page, 'hosts')
  })

  test('Escape closes the host dialog and returns the focus', async ({ page }) => {
    await page.getByRole('button', { name: 'Add host' }).click()
    await expect(page.getByRole('dialog', { name: 'Add host' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Hostname' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.locator('#host-modal')).not.toBeVisible()
    await expect(page.getByRole('button', { name: 'Add host' })).toBeFocused()
  })

  test('the delete dialog starts on Cancel', async ({ page }) => {
    await page.getByRole('button', { name: 'Delete home.example.com' }).click()
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused()
  })

  test('row details open with the keyboard', async ({ page }) => {
    await page.getByRole('button', { name: 'home.example.com', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: 'Host' })).toContainText('user')
  })

  test('a click outside closes the row details', async ({ page }) => {
    await page.getByRole('button', { name: 'home.example.com', exact: true }).click()
    await expect(page.locator('#details-modal')).toBeVisible()
    await page.mouse.click(5, 5)
    await expect(page.locator('#details-modal')).not.toBeVisible()
  })

  test('a failed delete is announced in the dialog', async ({ page }) => {
    await page.route('**/api/hosts/1', route => route.fulfill({ status: 404, json: { detail: 'Host with ID 1 not found' } }))
    await page.getByRole('button', { name: 'Delete home.example.com' }).click()
    await page.getByRole('button', { name: 'Delete host' }).click()
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Host with ID 1 not found')
  })

  test('an invalid hostname shows the reason the API gives', async ({ page }) => {
    await page.unroute('**/api/hosts/')
    await page.getByRole('button', { name: 'Add host' }).click()
    await page.getByRole('textbox', { name: 'Hostname' }).fill('nodots')
    await page.getByLabel('DynHost username').fill('user')
    await page.getByLabel('DynHost password').fill('password')
    await page.getByRole('button', { name: 'Save host' }).click()
    await expect(page.locator('#host-error')).toHaveText('hostname must be a valid fully qualified domain name')
  })
})

test.describe('Navigation', () => {
  test('each section has its own title and heading', async ({ page }) => {
    await openDashboard(page)
    for (const [section, title] of [['hosts', 'Hosts'], ['history', 'History'], ['settings', 'Settings'], ['status', 'Status']]) {
      await goToSection(page, section)
      await expect(page).toHaveTitle(`${title} | OVH DynDNS Client`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title)
    }
  })

  test('the section survives a reload', async ({ page }) => {
    await openDashboard(page)
    await goToSection(page, 'history')
    await page.reload()
    await expect(page.locator('#history-section')).toBeVisible()
  })

  test('Back returns to the previous section', async ({ page }) => {
    await openDashboard(page)
    await goToSection(page, 'hosts')
    await goToSection(page, 'settings')
    await page.goBack()
    await expect(page.locator('#hosts-section')).toBeVisible()
  })

  test('the skip link moves the focus to the content', async ({ page }) => {
    await openDashboard(page)
    await page.locator('#skip-link').focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Status', exact: true })).toBeFocused()
  })
})

test('a load error is shown on the page', async ({ page }) => {
  await page.route('**/api/status/', route => route.fulfill({ status: 500, body: 'error' }))
  await openDashboard(page)
  await expect(page.locator('#status-message')).toHaveText('Could not load the status. Reload the page to try again.')
})

test('an empty host list says what to do', async ({ page }) => {
  await page.route('**/api/hosts/', route => route.fulfill({ json: [] }))
  await openDashboard(page)
  await goToSection(page, 'hosts')
  await expect(page.locator('#hosts-section .empty-text')).toBeVisible()
  await expect(page.locator('#hosts-table')).not.toBeVisible()
})

test('mismatched new passwords block the form', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mustChangePassword', 'true'))
  await page.goto('/')
  await page.locator('#current-password').fill('current')
  await page.locator('#new-password').fill('new-password')
  await page.locator('#confirm-password').fill('other-password')
  await page.locator('#change-password-form button[type="submit"]').click()
  await expect(page.locator('#confirm-password')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('#change-password-page')).toBeVisible()
})

for (const colorScheme of ['light', 'dark']) {
  test.describe(`${colorScheme} scheme on a phone`, () => {
    test.use({ colorScheme, viewport: { width: 320, height: 640 } })

    test('no section scrolls sideways', async ({ page }) => {
      await openDashboard(page)
      for (const section of ['hosts', 'history', 'settings', 'status']) {
        await goToSection(page, section)
        await page.waitForLoadState('networkidle')
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        expect(overflow, section).toBeLessThanOrEqual(0)
      }
    })

    test('a host updated long ago does not widen the page', async ({ page }) => {
      const old = { ...host, last_update: '2020-12-25T10:00:00Z', last_status: true }
      await page.route('**/api/status/', route => route.fulfill({ json: { current_ip: '1.2.3.4', last_check: null, next_check: null, hosts: [old] } }))
      await openDashboard(page)
      await expect(page.locator('#host-status-table tbody tr')).toHaveCount(1)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      expect(overflow).toBeLessThanOrEqual(0)
    })
  })
}
