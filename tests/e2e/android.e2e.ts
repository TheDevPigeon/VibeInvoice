import { _electron as electron, expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pageBridge, startMockBridge } from '../android/mockBridge'

// The Android bundle (npm run android:web) in Chromium, with Node standing in for the Java bridge. Fictive data only.
const root = mkdtempSync(join(tmpdir(), 'cea-e2e-android-'))
const dataDir = join(root, 'files')
const syncDir = join(root, 'Syncthing')
test.afterAll(() => rmSync(root, { recursive: true, force: true }))

test('android: the app runs on the bridge, saves a customer, pushes to the sync folder in the background', async () => {
  mkdirSync(dataDir)
  mkdirSync(syncDir)
  const mock = await startMockBridge('out/android/web', dataDir)
  const app = await electron.launch({
    args: ['tests/android/window.mjs', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])],
  })
  const page = await app.firstWindow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => void d.accept())
  await page.addInitScript(pageBridge)
  await page.goto(mock.url)

  await page.getByRole('link', { name: 'Clients' }).click()
  await page.keyboard.press('Control+n')
  await page.getByLabel('Nom', { exact: true }).fill('Zoé L’Écuyer')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByText('Aucun document pour ce client.')).toBeVisible()
  expect(existsSync(join(dataDir, 'cea.db'))).toBe(true)

  await page.getByRole('link', { name: 'Réglages' }).click()
  mock.nextPick.push([syncDir])
  const sync = page.locator('section', { hasText: 'Synchronisation entre ordinateurs' })
  await sync.getByRole('button', { name: 'Choisir…' }).click()
  await expect(sync.getByText(syncDir)).toBeVisible()
  await page.evaluate(() =>
    (window as unknown as { __ceaLifecycle: (s: string) => void }).__ceaLifecycle('background'),
  )
  await expect.poll(() => existsSync(join(syncDir, 'snapshot.db'))).toBe(true)
  expect(existsSync(join(syncDir, 'manifest.json'))).toBe(true)

  expect(errors).toEqual([])
  await app.close()
  await mock.close()
})
