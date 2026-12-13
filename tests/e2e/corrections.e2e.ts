import { _electron as electron, expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Fictive data only (--seed), in a temporary folder.
const dataDir = mkdtempSync(join(tmpdir(), 'cea-e2e-corrections-'))
const backupDir = join(dataDir, 'backups')
const args = ['.', '--seed', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
test.afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

test('corrections: one at a time, a backup first, the payment then the expense no longer count', async () => {
  mkdirSync(backupDir)
  const app = await electron.launch({ args, env: { ...process.env, CEA_DATA_DIR: dataDir } })
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [dir] })
  }, backupDir)
  const page = await app.firstWindow()

  await page.getByRole('link', { name: 'Corrections' }).click()
  await page.getByRole('button', { name: 'Choisir un dossier de sauvegarde…' }).click()

  // A payment: nothing can be applied before choosing it and ticking the check.
  await page.getByRole('radio', { name: /Un paiement reçu/ }).check()
  const which = page.getByRole('combobox', { name: /Un paiement reçu/ })
  const first = (await which.locator('option').nth(1).textContent()) ?? ''
  const invoice = /Facture \S+/.exec(first)?.[0] ?? ''
  await which.selectOption({ index: 1 })
  await expect(page.getByText(/Solde dû de la facture/)).toBeVisible()
  const apply = page.getByRole('button', { name: 'Appliquer cette correction' })
  await expect(apply).toBeDisabled()
  await page.getByRole('checkbox', { name: /c’est bien celui-là/ }).check()
  await apply.click()
  await expect(page.getByText('Correction faite.')).toBeVisible()
  expect(readdirSync(backupDir).some((f) => f.endsWith('.db'))).toBe(true)

  await page.getByRole('link', { name: 'Paiements' }).click()
  await expect(page.getByRole('cell', { name: invoice, exact: true })).toHaveCount(0)

  // An expense, as a second correction.
  await page.getByRole('link', { name: 'Corrections' }).click()
  await page.getByRole('radio', { name: /Une dépense/ }).check()
  await page.getByRole('combobox', { name: /Une dépense/ }).selectOption({ index: 1 })
  await expect(page.getByText(/Dépenses de l’année/)).toBeVisible()
  await page.getByRole('checkbox', { name: /c’est bien celui-là/ }).check()
  await page.getByRole('button', { name: 'Appliquer cette correction' }).click()
  await expect(page.getByText('Correction faite.')).toBeVisible()
  await page.getByRole('button', { name: 'Faire une autre correction' }).click()
  await expect(page.getByRole('radio', { name: /Une dépense/ })).not.toBeChecked()

  // A sent invoice: corrected through a credit note draft.
  await page.getByRole('radio', { name: /Une facture déjà envoyée/ }).check()
  await page.getByRole('combobox', { name: /Une facture déjà envoyée/ }).selectOption({ index: 1 })
  await page.getByRole('checkbox', { name: /c’est bien celui-là/ }).check()
  await page.getByRole('button', { name: 'Créer la note de crédit (brouillon)' }).click()
  await expect(page.getByRole('heading', { name: /^Note de crédit\s+Brouillon/ })).toBeVisible()
  await app.close()
})
