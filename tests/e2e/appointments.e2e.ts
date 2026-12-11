import { _electron as electron, expect, test } from '@playwright/test'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Fictive data only, in a temporary folder.
const dataDir = mkdtempSync(join(tmpdir(), 'cea-e2e-appointments-'))
const args = ['.', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
test.afterAll(() => rmSync(dataDir, { recursive: true, force: true }))
const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(
  new Date(Date.now() + 86_400_000),
)

test('appointment: create, overlap warning, reminder, .ics, done → invoice, calendar and vehicle history', async () => {
  const app = await electron.launch({ args, env: { ...process.env, CEA_DATA_DIR: dataDir } })
  // Stand-in for the agenda app that opens the .ics.
  await app.evaluate(({ shell }) => {
    const g = globalThis as { opened?: string[] }
    g.opened = []
    shell.openPath = (p) => (g.opened?.push(p), Promise.resolve(''))
  })
  const opened = () => app.evaluate(() => (globalThis as { opened?: string[] }).opened ?? [])
  const page = await app.firstWindow()
  const dialogs: string[] = []
  page.on('dialog', (d) => (dialogs.push(d.message()), void d.accept()))

  await page.getByRole('link', { name: 'Clients' }).click()
  await page.keyboard.press('Control+n')
  await page.getByLabel('Nom', { exact: true }).fill('Zoé L’Écuyer')
  await page.getByRole('button', { name: 'Enregistrer' }).click()
  await page.getByLabel('Marque').fill('Mazda')
  await page.getByLabel('Modèle').fill('3')
  await page.getByLabel('Plaque').fill('ZOE 001')
  await page.getByRole('button', { name: 'Ajouter un véhicule' }).click()
  const customerUrl = page.url()

  const book = async () => {
    await page.getByRole('link', { name: 'Nouveau rendez-vous' }).click()
    await page.getByLabel('Véhicule').selectOption({ label: 'Mazda 3 — ZOE 001' })
    await page.getByLabel('Début').fill(`${tomorrow}T09:00`)
    await page.getByLabel('Durée (minutes)').fill('90')
    await page.getByLabel('Notes').fill('Taches de goudron 🚗')
    await page.getByRole('button', { name: 'Enregistrer' }).click()
    await expect(page.getByRole('heading', { name: /Zoé L’Écuyer — .* 09 h 00 \(Planifié\)/ })).toBeVisible()
  }
  await book()
  expect(dialogs).toEqual([])
  await page.goto(customerUrl)
  await book() // same time: warned, confirmed
  expect(dialogs).toHaveLength(1)
  expect(dialogs[0]).toContain('chevauche celui de Zoé L’Écuyer')

  await page.getByRole('button', { name: 'Copier le message de rappel' }).click()
  await expect(page.getByRole('status')).toContainText('Message copié')
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toContain('Bonjour Zoé L’Écuyer')

  await page.getByRole('button', { name: 'Exporter en .ics' }).click()
  await expect.poll(async () => (await opened()).length).toBe(1)
  const ics = readFileSync((await opened())[0] ?? '', 'utf8')
  expect(ics).toContain('BEGIN:VEVENT')
  expect(ics).toMatch(/DTSTART:\d{8}T1[34]0000Z/) // 9:00 in Montréal = 13:00 or 14:00 UTC

  await page.getByLabel('Statut').selectOption('done')
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await page.getByRole('button', { name: 'Créer la facture' }).click()
  await expect(page.getByRole('heading', { name: /Facture \(Brouillon\)/ })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('link', { name: 'Voir la facture' })).toBeVisible()

  await page.getByRole('link', { name: 'Rendez-vous', exact: true }).click()
  await page.getByText('Mois', { exact: true }).click()
  await expect(page.getByText('Zoé L’Écuyer')).toHaveCount(2)

  await page.goto(customerUrl)
  await page.getByRole('link', { name: /Mazda 3/ }).click()
  await expect(page.getByRole('cell', { name: 'Terminé' })).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Planifié' })).toBeVisible()
  await app.close()
})
