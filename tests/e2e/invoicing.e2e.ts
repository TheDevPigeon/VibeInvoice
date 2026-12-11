import { _electron as electron, expect, test } from '@playwright/test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Fictive data only, in a temporary folder.
const dataDir = mkdtempSync(join(tmpdir(), 'cea-e2e-invoicing-'))
const pdfDir = join(dataDir, 'pdf')
const args = ['.', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
test.afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

test('invoice: create, finalize, PDF, send, credit note cancels it, found by number', async () => {
  mkdirSync(pdfDir)
  const app = await electron.launch({ args, env: { ...process.env, CEA_DATA_DIR: dataDir } })
  // Stand-ins for the native folder picker, the PDF viewer and the mail app.
  await app.evaluate(({ dialog, shell }, dir) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [dir] })
    const g = globalThis as { opened?: string[] }
    g.opened = []
    shell.openPath = (p) => (g.opened?.push(p), Promise.resolve(''))
    shell.openExternal = (url) => (g.opened?.push(url), Promise.resolve())
    shell.showItemInFolder = (p) => void g.opened?.push(p)
  }, pdfDir)
  const opened = () => app.evaluate(() => (globalThis as { opened?: string[] }).opened ?? [])
  const page = await app.firstWindow()
  page.on('dialog', (d) => void d.accept())

  await page.getByRole('link', { name: 'Clients' }).click()
  await page.keyboard.press('Control+n')
  await page.getByLabel('Nom', { exact: true }).fill('Zoé L’Écuyer')
  await page.getByLabel('Courriel').fill('zoe@example.com')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByLabel('Marque').fill('Mazda')
  await page.getByLabel('Modèle').fill('3')
  await page.getByLabel('Plaque').fill('ZOE 001')
  await page.getByRole('button', { name: 'Ajouter un véhicule' }).click()
  await expect(page.getByText('Aucun document pour ce client.')).toBeVisible()

  await page.getByRole('link', { name: 'Nouvelle facture' }).click()
  await page.getByLabel('Véhicule').selectOption({ label: 'Mazda 3 — ZOE 001 (Compacte)' })
  await page.getByRole('button', { name: 'Ajouter une ligne libre' }).click()
  await page.getByLabel('Description 1').fill('Lavage <complet> « premium »')
  await page.getByLabel('Prix unitaire ($) 1').fill('100')
  await page.getByLabel('Rabais 1').selectOption('percent')
  await page.getByLabel('Valeur du rabais 1').fill('10')
  await expect(page.getByRole('table', { name: 'Total' })).toContainText('90,00')
  await page.getByRole('button', { name: 'Enregistrer le brouillon' }).click()
  await expect(page.getByRole('heading', { name: /Facture \(Brouillon\)/ })).toBeVisible()

  await page.getByRole('button', { name: 'Finaliser' }).click()
  const heading = page.getByRole('heading', { name: /Facture \d{4}-0001/ })
  await expect(heading).toBeVisible()
  const number = /\d{4}-0001/.exec((await heading.textContent()) ?? '')?.[0] ?? ''
  await expect(page.getByText('Aucune taxe')).toBeVisible()

  await page.getByRole('button', { name: 'Ouvrir le PDF' }).click()
  const pdf = join(pdfDir, `Facture ${number}.pdf`)
  await expect.poll(() => existsSync(pdf)).toBe(true)
  expect(readFileSync(pdf).subarray(0, 4).toString()).toBe('%PDF')

  await page.getByRole('button', { name: 'Envoyer' }).click()
  await expect
    .poll(async () => (await opened()).some((u) => u.startsWith('mailto:zoe@example.com?subject=')))
    .toBe(true)

  await page.getByRole('button', { name: 'Créer une note de crédit' }).click()
  await expect(page.getByRole('heading', { name: /Note de crédit \(Brouillon\)/ })).toBeVisible()
  await page.getByRole('button', { name: 'Finaliser' }).click()
  await expect(page.getByRole('heading', { name: /Note de crédit NC-\d{4}-0001/ })).toBeVisible()
  await page.getByRole('link', { name: new RegExp(`Facture ${number}`) }).click()
  await expect(page.getByRole('heading', { name: new RegExp(`Facture ${number}.*Annulée`) })).toBeVisible()

  await page.keyboard.press('Control+k')
  await page.getByRole('dialog').getByRole('textbox').fill(number)
  await expect(
    page.getByRole('dialog').getByRole('link', { name: new RegExp(`Facture ${number}`) }),
  ).toBeVisible()
  await app.close()
})
