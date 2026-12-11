import { _electron as electron, expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Fictive data only, in a temporary folder.
const dataDir = mkdtempSync(join(tmpdir(), 'cea-e2e-customers-'))
const photo = join(dataDir, 'avant.png')
const args = ['.', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
const launch = () => electron.launch({ args, env: { ...process.env, CEA_DATA_DIR: dataDir } })

test.beforeAll(() =>
  // A valid 1×1 PNG.
  writeFileSync(
    photo,
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==',
      'base64',
    ),
  ),
)
test.afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

test('create a customer and a vehicle, find it by plate, add a photo that survives a restart', async () => {
  let app = await launch()
  let page = await app.firstWindow()
  await page.getByRole('link', { name: 'Clients' }).click()
  await expect(page.getByText('Aucun client.')).toBeVisible()

  await page.keyboard.press('Control+n')
  await page.getByLabel('Nom', { exact: true }).fill('Émilie D’Amours')
  await page.getByLabel('Téléphone').fill('514-555-0199')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('heading', { name: 'Émilie D’Amours' })).toBeVisible()

  await page.getByLabel('Marque').fill('Porsche')
  await page.getByLabel('Modèle').fill('911')
  await page.getByLabel('Plaque').fill('abc 123')
  await page.getByLabel('Taille (sert au prix)').selectOption({ label: 'Berline' })
  await page.getByRole('button', { name: 'Ajouter un véhicule' }).click()
  const vehicleLink = page.getByRole('link', { name: /Porsche 911 — ABC 123 \(Berline\)/ })
  await expect(vehicleLink).toBeVisible()

  await page.keyboard.press('Control+k')
  await page.getByRole('dialog').getByRole('textbox').fill('abc12')
  await page
    .getByRole('dialog')
    .getByRole('link', { name: /ABC 123/ })
    .click()
  await expect(page.getByRole('heading', { name: /Porsche 911 — ABC 123/ })).toBeVisible()

  // Stands in for the native file picker, which Playwright cannot drive.
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [file] })
  }, photo)
  await page.getByRole('button', { name: 'Ajouter des photos « avant »' }).click()
  await expect(page.getByRole('img', { name: /Avant — avant.png/ })).toBeVisible()
  await app.close()

  app = await launch()
  page = await app.firstWindow()
  await page.getByRole('link', { name: 'Clients' }).click()
  await page.getByLabel(/Rechercher un client/).fill('amours')
  await page.getByRole('link', { name: 'Émilie D’Amours' }).click()
  await page.getByRole('link', { name: /Porsche 911/ }).click()
  const img = page.getByRole('img', { name: /Avant — avant.png/ })
  await expect(img).toBeVisible()
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1) // really loaded from disk
  await app.close()
})

test('Loi 25: export a customer’s data, then anonymize them', async () => {
  const exportDir = join(dataDir, 'export-loi25')
  mkdirSync(exportDir)
  const app = await launch()
  const page = await app.firstWindow()
  await page.getByRole('link', { name: 'Clients' }).click()
  await page.keyboard.press('Control+n')
  await page.getByLabel('Nom', { exact: true }).fill('Client Loi Fictif')
  await page.getByLabel('Courriel').fill('loi25@example.com')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('heading', { name: 'Client Loi Fictif' })).toBeVisible()

  // Stands in for the native folder picker; the file manager is not opened in tests.
  await app.evaluate(({ dialog, shell }, dir) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [dir] })
    shell.showItemInFolder = () => undefined
  }, exportDir)
  await page.getByRole('button', { name: 'Exporter ses données' }).click()
  await expect(page.getByRole('status')).toContainText('Données du client exportées')
  const [folder] = readdirSync(exportDir)
  const data = JSON.parse(readFileSync(join(exportDir, folder ?? '', 'donnees-client.json'), 'utf8'))
  expect(data.client.email).toBe('loi25@example.com')

  page.once('dialog', (d) => void d.accept())
  await page.getByRole('button', { name: 'Anonymiser' }).click()
  await expect(page.getByRole('heading', { name: 'Client anonymisé' })).toBeVisible()
  await expect(page.getByLabel('Courriel')).toHaveValue('')
  await app.close()
})
