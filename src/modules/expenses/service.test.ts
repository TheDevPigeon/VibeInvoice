import { afterEach, beforeEach, expect, test } from 'vitest'
import { defaultSettings, type Settings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { attachmentsOf } from '../../main/db/core/repo'
import { testDb } from '../../main/db/testing'
import { ExpenseInput } from './contract'
import { createExpensesService, type ExpensesService } from './service'

let env: Awaited<ReturnType<typeof testDb>>
let svc: ExpensesService
let settings: Settings
let categories: { id: string; name: string }[]

beforeEach(async () => {
  env = await testDb()
  settings = defaultSettings
  svc = createExpensesService(env.db, env.bus, () => settings)
  categories = svc.categories()
})
afterEach(() => env.cleanup())

const expense = (d: Partial<ExpenseInput> = {}): ExpenseInput => ({
  id: crypto.randomUUID(),
  spentOn: '2026-03-15',
  vendor: 'Fournisseur Fictif',
  categoryId: categories[0]?.id ?? '',
  totalCents: 1000,
  tpsCents: null,
  tvqCents: null,
  method: 'card',
  receipt: null,
  note: '',
  ...d,
})

test('the 7 categories of the spec are there, in order', () => {
  expect(categories.map((c) => c.name)).toEqual([
    'Produits',
    'Matériel',
    'Véhicule et essence',
    'Assurance',
    'Publicité',
    'Logiciels',
    'Autres',
  ])
})

test('totals by category and by month equal the sum of the rows; other years excluded', () => {
  const [a, b] = categories
  svc.record(expense({ categoryId: a?.id, spentOn: '2026-01-01', totalCents: 1999 }), null)
  svc.record(expense({ categoryId: a?.id, spentOn: '2026-01-31', totalCents: 1 }), null)
  svc.record(expense({ categoryId: b?.id, spentOn: '2026-12-31', totalCents: 50000 }), null)
  svc.record(expense({ categoryId: b?.id, spentOn: '2025-12-31', totalCents: 777 }), null)
  svc.record(expense({ categoryId: b?.id, spentOn: '2027-01-01', totalCents: 888 }), null)
  const y = svc.year(2026)
  expect(y.rows).toHaveLength(3)
  expect(y.totalCents).toBe(52000)
  expect(y.byCategory).toEqual([
    { categoryId: b?.id, name: 'Matériel', totalCents: 50000 },
    { categoryId: a?.id, name: 'Produits', totalCents: 2000 },
  ])
  expect(y.byMonth).toHaveLength(12)
  expect(y.byMonth[0]).toEqual({ month: '2026-01', totalCents: 2000 })
  expect(y.byMonth[11]).toEqual({ month: '2026-12', totalCents: 50000 })
  expect(y.byMonth.reduce((s, m) => s + m.totalCents, 0)).toBe(y.totalCents)
})

test('double click records once; the receipt is attached to the expense', () => {
  const input = expense({ receipt: { file: `${'a'.repeat(64)}.pdf`, originalName: 'reçu.pdf' } })
  const receipt = {
    sha256: 'a'.repeat(64),
    relativePath: `attachments/${'a'.repeat(64)}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: 10,
    originalName: 'reçu.pdf',
  }
  svc.record(input, receipt)
  const again = svc.record(input, receipt)
  expect(svc.year(2026).rows).toHaveLength(1)
  expect(again.receipt).toEqual({ file: `${'a'.repeat(64)}.pdf`, originalName: 'reçu.pdf' })
  expect(attachmentsOf(env.db, 'expense', input.id)).toHaveLength(1)
})

test('TPS/TVQ kept only when registered for taxes', () => {
  const withTax = expense({ totalCents: 11498, tpsCents: 500, tvqCents: 998 })
  expect(svc.record(withTax, null)).toMatchObject({ tpsCents: null, tvqCents: null })
  settings = { ...defaultSettings, tax: { ...defaultSettings.tax, registered: true } }
  expect(svc.record({ ...withTax, id: crypto.randomUUID() }, null)).toMatchObject({
    tpsCents: 500,
    tvqCents: 998,
  })
})

test('refused: zero amount, taxes above the total, a removed category', () => {
  expect(ExpenseInput.safeParse(expense({ totalCents: 0 })).success).toBe(false)
  expect(ExpenseInput.safeParse(expense({ totalCents: 1000, tpsCents: 600, tvqCents: 400 })).success).toBe(
    false,
  )
  const id = categories[2]?.id ?? ''
  svc.archiveCategory(id, true)
  expect(() => svc.record(expense({ categoryId: id }), null)).toThrow(t.expenses.categoryArchived)
  const renamed = svc.saveCategory(id, 'Essence')
  expect(renamed.find((c) => c.id === id)).toMatchObject({ name: 'Essence' })
})

test('an expense entered by mistake is cancelled: no longer listed nor counted; twice = once', () => {
  const [a] = categories
  svc.record(expense({ categoryId: a?.id, spentOn: '2026-03-02', totalCents: 1000 }), null)
  const wrong = svc.record(expense({ categoryId: a?.id, spentOn: '2026-03-03', totalCents: 99999 }), null)
  svc.cancel(wrong.id)
  svc.cancel(wrong.id)
  const y = svc.year(2026)
  expect(y.rows.map((r) => r.totalCents)).toEqual([1000])
  expect(y.totalCents).toBe(1000)
  expect(y.byMonth[2]).toEqual({ month: '2026-03', totalCents: 1000 })
  expect(svc.between('2026-01-01', '2027-01-01')).toHaveLength(1)
  expect(() => svc.cancel(crypto.randomUUID())).toThrow(t.expenses.notFound)
})
