import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Fictive demo data (--seed) in a temporary folder.
const dataDir = mkdtempSync(join(tmpdir(), 'cea-e2e-payments-'))
const args = ['.', '--seed', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
test.afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

test('partial payment, over-balance refused, balance paid; listed on the Paiements page', async () => {
  const app = await electron.launch({ args, env: { ...process.env, CEA_DATA_DIR: dataDir } })
  const page = await app.firstWindow()
  await page.getByRole('link', { name: 'Soumissions et factures' }).click()
  await page.getByLabel('Type').selectOption('invoice')
  await page.getByLabel('Statut').selectOption('sent')
  await page
    .getByRole('link', { name: /\d{4}-\d{4}$/ })
    .first()
    .click()
  await expect(page.getByRole('heading', { name: /Facture \d{4}-\d{4}.*Envoyée/ })).toBeVisible()
  const number = /Facture (\S*?\d{4}-\d{4})/.exec(
    (await page.getByRole('heading', { level: 1 }).textContent()) ?? '',
  )?.[1]

  const amount = page.getByLabel('Montant ($)')
  const balance = await amount.inputValue() // prefilled with the balance
  await amount.fill('10')
  await page.getByRole('button', { name: 'Enregistrer un paiement' }).click()
  await expect(page.getByRole('heading', { name: /Partiellement payée/ })).toBeVisible()

  await amount.fill(balance) // 10,00 $ more than what is left
  await page.getByRole('button', { name: 'Enregistrer un paiement' }).click()
  await expect(page.getByRole('status')).toContainText('Le paiement dépasse le solde dû')

  await amount.fill('0')
  await page.getByRole('button', { name: 'Enregistrer un paiement' }).click()
  await expect(page.getByRole('status')).toContainText('plus grand que 0')

  const rest = Math.round(Number(balance.replace(',', '.')) * 100) - 1000
  await amount.fill((rest / 100).toFixed(2).replace('.', ','))
  await page.getByRole('button', { name: 'Enregistrer un paiement' }).click()
  await expect(page.getByRole('heading', { name: /\sPayée$/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Enregistrer un paiement' })).toHaveCount(0)

  await page.getByRole('link', { name: 'Paiements' }).click()
  await expect(page.getByRole('link', { name: `Facture ${number}` })).toHaveCount(2)
  await app.close()
})
