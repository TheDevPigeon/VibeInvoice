import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Fictive data only, in a temporary folder.
const dataDir = mkdtempSync(join(tmpdir(), 'cea-e2e-services-'))
const args = ['.', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
test.afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

test('create a service with size prices, a package, then add and remove a size', async () => {
  const app = await electron.launch({ args, env: { ...process.env, CEA_DATA_DIR: dataDir } })
  const page = await app.firstWindow()
  await page.getByRole('link', { name: 'Services' }).click()
  await expect(page.getByText(/Aucun service/)).toBeVisible()

  await page.keyboard.press('Control+n')
  await page.getByLabel('Nom', { exact: true }).fill('Lavage complet')
  await page.getByLabel('Prix de base ($)').fill('100')
  await page.getByLabel('VUS').fill('149,99')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('heading', { name: 'Lavage complet' })).toBeVisible()
  await expect(page.getByLabel('VUS')).toHaveValue('149,99')
  await expect(page.getByLabel('Berline')).toHaveValue('')

  await page.getByLabel('Berline').fill('abc')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('status')).toHaveText('Berline : montant invalide. Exemple : 149,99')

  await page.getByRole('link', { name: '← Services' }).click()
  await page.getByRole('link', { name: 'Nouveau forfait' }).click()
  await page.getByLabel('Nom', { exact: true }).fill('Printemps')
  await page.getByLabel('Choisir un service…').selectOption({ label: 'Lavage complet' })
  await page.getByRole('button', { name: 'Ajouter ce service' }).click()
  await page.getByLabel('Quantité').fill('2')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await expect(page.getByRole('heading', { name: 'Printemps' })).toBeVisible()
  await expect(page.getByLabel('Quantité')).toHaveValue('2')

  await page.getByRole('link', { name: '← Services' }).click()
  await expect(page.getByRole('link', { name: 'Printemps' })).toBeVisible()
  await page.getByPlaceholder('Nom de la taille').fill('Fourgonnette')
  await page.getByRole('button', { name: 'Ajouter la taille' }).click()
  const sizes = page.getByRole('textbox', { name: 'Nom de la taille' })
  await expect(sizes).toHaveCount(6)
  await expect(sizes.nth(4)).toHaveValue('Fourgonnette')
  await page
    .getByRole('listitem')
    .filter({ has: page.locator('input[value="VUS"]') })
    .getByRole('button', { name: 'Enlever' })
    .click()
  await expect(page.getByText('(Archivé)')).toHaveCount(1)

  // The archived size keeps the price the service already has for it.
  await page.getByRole('link', { name: 'Lavage complet' }).click()
  await expect(page.getByLabel('VUS (Archivé)')).toHaveValue('149,99')
  await expect(page.getByLabel('Fourgonnette')).toHaveValue('')
  await app.close()
})
