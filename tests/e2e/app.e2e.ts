import { _electron as electron, expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Fictive data only, in a temporary folder: never the real database.
const dataDir = mkdtempSync(join(tmpdir(), 'cea-e2e-'))
const backupDir = join(dataDir, 'backups')
const args = ['.', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
const launch = () => electron.launch({ args, env: { ...process.env, CEA_DATA_DIR: dataDir } })

test.afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

test('settings persist, daily backup catches up at startup, Ctrl+K opens search', async () => {
  let app = await launch()
  let page = await app.firstWindow()
  await page.getByRole('link', { name: 'Réglages' }).click()
  await expect(page.getByRole('link', { name: 'Réglages' })).toBeVisible()
  await expect(page.getByRole('alert')).toContainText('Aucun dossier de sauvegarde choisi')

  const name = 'Équipe d’Été "Pro" 🚗'
  await page.getByLabel('Nom', { exact: true }).fill(name)
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('status')).toHaveText('Enregistré.')
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog')).toBeVisible()
  await app.close()

  // Same as choosing a folder in the native dialog, which Playwright cannot drive.
  mkdirSync(backupDir)
  const device = JSON.parse(readFileSync(join(dataDir, 'device.json'), 'utf8'))
  writeFileSync(join(dataDir, 'device.json'), JSON.stringify({ ...device, backupDir }))

  app = await launch()
  page = await app.firstWindow()
  await page.getByRole('link', { name: 'Réglages' }).click()
  await expect(page.getByLabel('Nom', { exact: true })).toHaveValue(name)
  await page.getByRole('button', { name: 'Sauvegarder maintenant' }).click()
  await expect(page.getByRole('status')).toHaveText('Sauvegarde terminée.')
  await expect(page.getByRole('button', { name: 'Restaurer' }).first()).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await app.close()
})
