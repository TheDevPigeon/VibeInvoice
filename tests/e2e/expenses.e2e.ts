import { _electron as electron, expect, test } from '@playwright/test'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Fictive data only, in a temporary folder.
const dataDir = mkdtempSync(join(tmpdir(), 'cea-e2e-expenses-'))
const receiptFile = join(dataDir, 'reçu essence.pdf')
const args = ['.', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
test.afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

const launch = async () => {
  const app = await electron.launch({ args, env: { ...process.env, CEA_DATA_DIR: dataDir } })
  // Stand-ins for the file picker and the PDF viewer.
  await app.evaluate(({ dialog, shell }, file) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [file] })
    const g = globalThis as { opened?: string[] }
    g.opened = []
    shell.openPath = (p) => (g.opened?.push(p), Promise.resolve(''))
  }, receiptFile)
  const page = await app.firstWindow()
  await page.getByRole('link', { name: 'Dépenses', exact: true }).click()
  return { app, page }
}

test('expense with a PDF receipt kept after a restart; totals by category and month; editable categories', async () => {
  writeFileSync(receiptFile, '%PDF-1.4\n% reçu fictif\n%%EOF\n')
  const year = new Date().getFullYear()
  let { app, page } = await launch()

  await page.getByLabel('Nom de la catégorie').last().fill('Formation')
  await page.getByRole('button', { name: 'Ajouter la catégorie' }).click()
  await expect(page.getByLabel('Nom de la catégorie')).toHaveCount(9)

  const add = async (vendor: string, category: string, amount: string, receipt: boolean) => {
    await page.getByLabel('Date').fill(`${year}-03-15`)
    await page.getByLabel('Fournisseur').fill(vendor)
    await page.getByRole('combobox', { name: /^Catégorie/ }).selectOption({ label: category })
    await page.getByLabel('Montant total payé').fill(amount)
    if (receipt) {
      await page.getByRole('button', { name: /Joindre le reçu/ }).click()
      await expect(page.getByText('reçu essence.pdf')).toBeVisible()
    }
    await page.getByRole('button', { name: 'Enregistrer la dépense' }).click()
    await expect(page.getByRole('status').first()).toHaveText('Dépense enregistrée.')
  }
  await add('Esso', 'Véhicule et essence', '80,25', true)
  await add('Cours Fictif', 'Formation', '19,75', false)
  // Taxes are not asked while not registered.
  await expect(page.getByLabel('TPS payée ($)')).toHaveCount(0)

  const byCategory = page.getByRole('table', { name: 'Totaux par catégorie' })
  await expect(byCategory).toContainText('Véhicule et essence80,25')
  await expect(byCategory).toContainText('Formation19,75')
  await expect(byCategory).toContainText('Total de l’année100,00')
  await expect(page.getByRole('table', { name: 'Totaux par mois' })).toContainText('mars100,00')
  await app.close()

  rmSync(receiptFile) // the receipt was copied: the original can go
  ;({ app, page } = await launch())
  await page.getByRole('button', { name: 'Voir le reçu' }).click()
  const opened = await app.evaluate(() => (globalThis as { opened?: string[] }).opened ?? [])
  expect(opened).toHaveLength(1)
  expect(opened[0]).toMatch(/attachments[\\/][a-f0-9]{64}\.pdf$/)
  expect(existsSync(opened[0] ?? '')).toBe(true)
  await app.close()
})
