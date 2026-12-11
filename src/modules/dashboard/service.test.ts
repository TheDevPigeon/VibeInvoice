import { afterEach, beforeEach, expect, test } from 'vitest'
import { defaultSettings, type Settings } from '../../core/settings'
import { testDb } from '../../main/db/testing'
import { montrealToUtc } from '../../shared/dates'
import { createAppointmentsService, type AppointmentsService } from '../appointments/service'
import { createCustomersService } from '../customers/service'
import { createExpensesService, type ExpensesService } from '../expenses/service'
import type { LineInput } from '../invoicing/contract'
import { createInvoicingService, type InvoicingService } from '../invoicing/service'
import { createPaymentsService, type PaymentsService } from '../payments/service'
import { createDashboardService, type DashboardService } from './service'

// A known data set, every figure computed by hand below.
let env: Awaited<ReturnType<typeof testDb>>
let day = '2026-12-11'
let settings: Settings
let invoicing: InvoicingService
let payments: PaymentsService
let expenses: ExpensesService
let appointments: AppointmentsService
let dashboard: DashboardService
let customerId: string
const serviceId = crypto.randomUUID()
const now = () => new Date('2026-12-11T15:00:00Z') // 10:00 in Montréal

const line = (cents: number, catalogue = true): LineInput => ({
  serviceId: catalogue ? serviceId : null,
  description: catalogue ? 'Polissage' : 'Ligne libre',
  quantity: 1,
  unitPriceCents: cents,
  discountType: null,
  discountValue: 0,
  taxable: true,
})
const issue = (on: string, cents: number, catalogue = true) => {
  day = on
  const doc = invoicing.save({
    id: crypto.randomUUID(),
    kind: 'invoice',
    customerId,
    vehicleId: null,
    notes: '',
    lines: [line(cents, catalogue)],
  })
  const final = invoicing.finalize(doc.id)
  day = '2026-12-11'
  return final
}
const pay = (documentId: string, receivedOn: string, amountCents: number) =>
  payments.record({
    id: crypto.randomUUID(),
    documentId,
    receivedOn,
    amountCents,
    method: 'cash',
    reference: '',
    note: '',
  })
const appointment = (local: string, status: 'planned' | 'done' | 'cancelled') =>
  appointments.save({
    id: crypto.randomUUID(),
    customerId,
    vehicleId: null,
    startsAt: montrealToUtc(local),
    durationMin: 60,
    status,
    notes: '',
    lines: [],
    confirmed: true,
  })

beforeEach(async () => {
  env = await testDb()
  settings = defaultSettings
  const customers = createCustomersService(env.db, env.bus)
  customerId = customers.save({
    id: crypto.randomUUID(),
    name: 'Client Fictif',
    companyName: '',
    email: '',
    phone: '',
    address: '',
    notes: '',
  }).id
  invoicing = createInvoicingService(env.db, env.bus, {
    customers,
    settings: () => settings,
    today: () => day,
  })
  appointments = createAppointmentsService(env.db, env.bus, {
    customers,
    invoicing,
    settings: () => settings,
    now,
  })
  payments = createPaymentsService(env.db, env.bus, invoicing, appointments)
  expenses = createExpensesService(env.db, env.bus, () => settings)
  dashboard = createDashboardService({
    invoicing,
    payments,
    expenses,
    appointments,
    settings: () => settings,
    now,
  })

  const e = issue('2025-12-31', 50000) // outside the 12 months; paid
  pay(e.id, '2025-12-31', 50000)
  const a = issue('2026-12-03', 10000) // 100,00, 40,00 paid
  pay(a.id, '2026-12-05', 4000)
  issue('2026-11-20', 25000, false) // 250,00 unpaid, free line
  const c = issue('2026-12-11', 6000) // 60,00, credit of 20,00 today
  const credit = invoicing.creditNote(c.id, crypto.randomUUID())
  invoicing.save({ ...credit, lines: [{ ...line(2000), description: 'Crédit' }] })
  invoicing.finalize(credit.id)
  invoicing.save({
    id: crypto.randomUUID(),
    kind: 'invoice',
    customerId,
    vehicleId: null,
    notes: '',
    lines: [],
  })
  const category = expenses.categories()[0]?.id ?? ''
  const spend = (spentOn: string, totalCents: number) =>
    expenses.record(
      {
        id: crypto.randomUUID(),
        spentOn,
        vendor: 'Fournisseur',
        categoryId: category,
        totalCents,
        tpsCents: null,
        tvqCents: null,
        method: 'card',
        receipt: null,
        note: '',
      },
      null,
    )
  spend('2026-12-02', 3000)
  spend('2026-11-15', 9900)
  appointment('2026-12-11T14:00', 'planned')
  appointment('2026-12-15T09:00', 'planned')
  appointment('2026-12-12T09:00', 'cancelled')
  appointment('2026-12-09T09:00', 'done')
  appointment('2026-12-10T23:30', 'planned') // runs past midnight: yesterday's, not today's
})
afterEach(() => env.cleanup())

test('each figure is the sum of the underlying rows', () => {
  const d = dashboard.get()
  expect(d.month).toBe('2026-12')
  expect(d.revenueCents).toBe(10000 + 6000 - 2000)
  expect(d.collectedCents).toBe(4000)
  expect(d.expensesCents).toBe(3000)
  expect(d.profitCents).toBe(14000 - 3000)
  expect(d.unpaid).toEqual({ count: 3, cents: 6000 + 25000 + 4000 })
  expect(d.overdue).toEqual({ count: 2, cents: 6000 + 25000 }) // due on their issue date, before today
  expect(d.today).toHaveLength(1)
  expect(d.week).toHaveLength(1) // the cancelled one is left out
  expect(d.todo.reminders).toHaveLength(2)
  expect(d.todo.drafts).toHaveLength(1)
  expect(d.todo.appointments).toHaveLength(1)
  expect(d.months).toHaveLength(12)
  expect(d.months[0]?.month).toBe('2026-01')
  expect(d.months.slice(10)).toEqual([
    { month: '2026-11', revenueCents: 25000 },
    { month: '2026-12', revenueCents: 14000 },
  ])
  expect(d.months.reduce((s, m) => s + m.revenueCents, 0)).toBe(39000)
  expect(d.topServices).toEqual([{ serviceId, name: 'Polissage', quantity: 2, cents: 16000 }])
})

test('small supplier threshold: 4 consecutive quarters, warning at 80 %, exceeded above 100 %', () => {
  const th = (cents: number) => {
    settings = { ...defaultSettings, smallSupplierThresholdCents: cents }
    return dashboard.get().threshold
  }
  const t1 = th(3_000_000)
  expect(t1?.quarters.map((q) => [q.label, q.salesCents])).toEqual([
    ['T4 2025', 50000],
    ['T1 2026', 0],
    ['T2 2026', 0],
    ['T3 2026', 0],
    ['T4 2026', 39000],
  ])
  expect(t1).toMatchObject({ windowCents: 50000, level: 'ok' })
  expect(th(62500)?.level).toBe('warning') // 500 / 625 = 80 %
  expect(th(62501)?.level).toBe('ok')
  expect(th(50000)?.level).toBe('warning') // reached, not exceeded
  expect(th(49999)?.level).toBe('exceeded')
  settings = { ...defaultSettings, tax: { ...defaultSettings.tax, registered: true } }
  expect(dashboard.get().threshold).toBeNull()
})

test('accountant CSV: BOM, « ; », decimal comma, credit notes negative; taxes file only when registered', () => {
  const files = dashboard.exportFiles('2026-12-01', '2026-12-31')
  expect(Object.keys(files)).toEqual([
    'factures_2026-12-01_2026-12-31.csv',
    'paiements_2026-12-01_2026-12-31.csv',
    'depenses_2026-12-01_2026-12-31.csv',
  ])
  const invoices = files['factures_2026-12-01_2026-12-31.csv'] ?? ''
  expect(
    invoices.startsWith(
      '﻿Type;Numéro;Date;Échéance;Client;Statut;Avant taxes;TPS;TVQ;Total;Payé;Crédité\r\n',
    ),
  ).toBe(true)
  expect(invoices.split('\r\n').filter(Boolean)).toHaveLength(4) // header + 2 invoices + 1 credit note
  expect(invoices).toContain(';Client Fictif;Partiellement payée;100,00;0,00;0,00;100,00;40,00;0,00')
  expect(invoices).toContain('Note de crédit;NC-2026-0001;2026-12-11;')
  expect(invoices).toContain(';-20,00;0,00;0,00;-20,00;;')
  expect(files['paiements_2026-12-01_2026-12-31.csv']).toContain(
    '2026-12-05;Paiement;Facture 2026-0001;Client Fictif;Comptant;;;40,00',
  )
  expect(files['depenses_2026-12-01_2026-12-31.csv']).toContain(
    '2026-12-02;Fournisseur;Produits;Carte au terminal;;;30,00;;',
  )
  settings = { ...defaultSettings, tax: { ...defaultSettings.tax, registered: true } }
  expect(dashboard.exportFiles('2026-12-01', '2026-12-31')['taxes_2026-12-01_2026-12-31.csv']).toContain(
    'TPS perçue;0,00',
  )
})
