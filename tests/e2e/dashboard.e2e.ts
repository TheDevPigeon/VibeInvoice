import { _electron as electron, expect, test } from '@playwright/test'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Fictive demo data (--seed) in a temporary folder.
const dataDir = mkdtempSync(join(tmpdir(), 'cea-e2e-dashboard-'))
const exportDir = join(dataDir, 'comptable')
const args = ['.', '--seed', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])]
test.afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

test('dashboard is the start page; opens an item; exports CSV files with accents', async () => {
  mkdirSync(exportDir)
  const app = await electron.launch({ args, env: { ...process.env, CEA_DATA_DIR: dataDir } })
  await app.evaluate(({ dialog, shell }, dir) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [dir] })
    shell.showItemInFolder = () => undefined
  }, exportDir)
  const page = await app.firstWindow()

  await expect(page.getByRole('heading', { name: 'Tableau de bord', level: 1 })).toBeVisible()
  await expect(page.getByText('Revenus du mois')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Seuil de petit fournisseur' })).toBeVisible()
  await expect(page.getByText(/autres activités commerciales/)).toBeVisible()

  await page.getByRole('button', { name: 'Exporter…' }).click()
  await expect(page.getByRole('status')).toContainText('Fichiers enregistrés dans')
  const files = readdirSync(exportDir).sort()
  expect(files).toHaveLength(3) // not registered: no taxes summary
  expect(files[0]).toMatch(/^depenses_\d{4}-\d{2}-01_\d{4}-\d{2}-\d{2}\.csv$/)
  const invoices = readFileSync(join(exportDir, files.find((f) => f.startsWith('factures')) ?? ''), 'utf8')
  expect(invoices.startsWith('﻿Type;Numéro;Date;Échéance;Client;Statut;')).toBe(true)

  await page
    .getByRole('heading', { name: 'Brouillons non envoyés' })
    .locator('..')
    .getByRole('link')
    .first()
    .click()
  await expect(page.getByRole('heading', { name: /\(Brouillon\)/ })).toBeVisible()
  await app.close()
})
