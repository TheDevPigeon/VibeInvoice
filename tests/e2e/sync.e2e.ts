import { _electron as electron, expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Two simulated computers sharing one sync folder. Fictive data only.
const root = mkdtempSync(join(tmpdir(), 'cea-e2e-sync-'))
const syncDir = join(root, 'OneDrive')
const args = ['.', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]

function computer(name: string) {
  const dataDir = join(root, name)
  mkdirSync(dataDir)
  // Same as choosing the folder in the native dialog, which Playwright cannot drive.
  writeFileSync(
    join(dataDir, 'device.json'),
    JSON.stringify({ deviceId: crypto.randomUUID(), deviceName: name, syncDir }),
  )
  return () => electron.launch({ args, env: { ...process.env, CEA_DATA_DIR: dataDir } })
}

test.beforeAll(() => mkdirSync(syncDir))
test.afterAll(() => rmSync(root, { recursive: true, force: true }))

test('Mac pushes on close; PC is offered the import, warned while Mac is open, and sees a conflict', async () => {
  const mac = computer('Mac')
  const pc = computer('PC')

  let app = await mac()
  let page = await app.firstWindow()
  await page.getByRole('link', { name: 'Réglages' }).click()
  await page.getByLabel('Nom', { exact: true }).fill('Garage Été')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('status')).toHaveText('Enregistré.')
  await app.close()
  expect(JSON.parse(readFileSync(join(syncDir, 'manifest.json'), 'utf8'))).toMatchObject({
    version: 1,
    deviceName: 'Mac',
  })
  expect(existsSync(join(syncDir, 'lock.json'))).toBe(false)

  const macApp = await mac()
  await macApp.firstWindow()
  app = await pc()
  page = await app.firstWindow()
  await page.getByRole('link', { name: 'Réglages' }).click()
  await expect(page.getByText('Une version plus récente est disponible (Mac,')).toBeVisible()
  await expect(page.getByText('semble ouverte sur Mac')).toBeVisible()
  await macApp.close()

  await page.getByLabel('Nom', { exact: true }).fill('Garage PC')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByRole('button', { name: 'Synchroniser maintenant' }).click()
  await expect(page.getByRole('status')).toContainText('Une version plus récente existe')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Conflit de synchronisation' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Garder cette version' })).toHaveCount(2)
  await app.close()
  // The PC never overwrote the Mac's version.
  expect(JSON.parse(readFileSync(join(syncDir, 'manifest.json'), 'utf8'))).toMatchObject({
    version: 1,
    deviceName: 'Mac',
  })
})
