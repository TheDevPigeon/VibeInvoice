import { afterEach, beforeEach, expect, test } from 'vitest'
import { defaultSettings, type Settings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { CHANGE_SEQ } from '../../main/db/client'
import { getSetting } from '../../main/db/core/repo'
import { testDb } from '../../main/db/testing'
import { formatCents } from '../../shared/money'
import { createCustomersService } from '../customers/service'
import type { DocumentInput, LineInput } from './contract'
import { createInvoicingService, type InvoicingService } from './service'

let env: Awaited<ReturnType<typeof testDb>>
let svc: InvoicingService
let settings: Settings
let day: string
let customerId: string
let vehicleId: string

beforeEach(async () => {
  env = await testDb()
  settings = structuredClone(defaultSettings)
  settings.company.name = 'Entreprise fictive'
  day = '2026-12-11'
  const customers = createCustomersService(env.db, env.bus)
  customerId = customers.save({
    id: crypto.randomUUID(),
    name: 'Client Fictif',
    companyName: '',
    email: 'client@example.com',
    phone: '',
    address: '1 rue Fictive',
    notes: '',
  }).id
  vehicleId = customers.saveVehicle({
    id: crypto.randomUUID(),
    customerId,
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    color: '',
    plate: 'FIC 123',
    vin: '',
    sizeId: customers.sizes()[0]?.id ?? '',
    conditionNotes: '',
  }).id
  svc = createInvoicingService(env.db, env.bus, { customers, settings: () => settings, today: () => day })
})
afterEach(() => env.cleanup())

const line = (l: Partial<LineInput> = {}): LineInput => ({
  serviceId: null,
  description: 'Lavage complet',
  quantity: 1,
  unitPriceCents: 10000,
  discountType: null,
  discountValue: 0,
  taxable: true,
  ...l,
})
const draft = (d: Partial<DocumentInput> = {}) =>
  svc.save({
    id: crypto.randomUUID(),
    kind: 'invoice',
    customerId,
    vehicleId,
    notes: '',
    lines: [line()],
    ...d,
  })
const register = () => {
  settings.tax = {
    registered: true,
    effectiveFrom: '2027-01-01',
    tpsNumber: '123456789 RT0001',
    tvqNumber: '1234567890 TQ0001',
    rates: [
      { code: 'TPS', rate: 5000, effectiveFrom: '2027-01-01' },
      { code: 'TVQ', rate: 9975, effectiveFrom: '2027-01-01' },
    ],
  }
}

test('numbers are sequential per kind and year, with the prefix, assigned only at finalization', () => {
  settings.invoicePrefix = 'CEA-'
  const a = draft()
  const archived = draft()
  svc.archive(archived.id, true) // an abandoned draft never takes a number
  const quote = draft({ kind: 'quote' })
  expect(a.number).toBeNull()
  expect(svc.finalize(a.id).number).toBe('CEA-2026-0001')
  expect(svc.finalize(draft().id).number).toBe('CEA-2026-0002')
  expect(svc.finalize(quote.id).number).toBe('S-2026-0001')
  day = '2027-01-02'
  expect(svc.finalize(draft().id).number).toBe('CEA-2027-0001')
})

test('a crash during finalization takes no number: the next one has no gap', () => {
  const a = draft()
  const b = draft()
  settings.tax = {
    ...settings.tax,
    registered: true,
    effectiveFrom: '2026-01-01',
    tpsNumber: 'x',
    tvqNumber: 'y',
  }
  expect(() => svc.finalize(a.id)).toThrow(t.documents.ratesMissing) // fails after starting, rolled back
  settings.tax.registered = false
  expect(svc.finalize(b.id).number).toBe('2026-0001')
  expect(svc.finalize(a.id).number).toBe('2026-0002')
})

test('double click on save creates one document', () => {
  const input: DocumentInput = {
    id: crypto.randomUUID(),
    kind: 'invoice',
    customerId,
    vehicleId,
    notes: '',
    lines: [line()],
  }
  svc.save(input)
  svc.save(input)
  expect(svc.list({ kind: null, status: null, customerId, archived: false })).toHaveLength(1)
  expect(svc.get(input.id).lines).toHaveLength(1)
})

test('a finalized invoice is immutable, in the service and in the database itself', () => {
  const doc = svc.finalize(draft().id)
  expect(() => draft({ id: doc.id, notes: 'changé' })).toThrow(t.documents.immutable)
  expect(() => svc.finalize(doc.id)).toThrow(t.documents.immutable)
  expect(() => svc.archive(doc.id, true)).toThrow(t.documents.archiveOnlyDraft)
  // The database-level lock (triggers) is tested in src/main/db/invoicing/repo.test.ts.
})

test('finalization refuses an empty document or a zero total', () => {
  expect(() => svc.finalize(draft({ lines: [] }).id)).toThrow(t.documents.noLines)
  expect(() => svc.finalize(draft({ lines: [line({ unitPriceCents: 0 })] }).id)).toThrow(
    t.documents.zeroTotal,
  )
})

test('a vehicle of another customer is refused', () => {
  const other = svc.save({
    id: crypto.randomUUID(),
    kind: 'invoice',
    customerId,
    vehicleId: null,
    notes: '',
    lines: [],
  })
  expect(other.vehicleId).toBeNull()
  expect(() => draft({ vehicleId: crypto.randomUUID() })).toThrow()
})

test('not registered: no tax, no tax snapshot; billing snapshot frozen with vehicle', () => {
  const doc = svc.finalize(draft().id)
  expect(doc).toMatchObject({
    tpsCents: 0,
    tvqCents: 0,
    totalCents: 10000,
    taxSnapshot: null,
    issuedOn: '2026-12-11',
  })
  expect(doc.billingSnapshot?.vehicle).toEqual({ label: '2020 Honda Civic', plate: 'FIC 123', vin: '' })
  expect(doc.billingSnapshot?.company.name).toBe('Entreprise fictive')
})

test('registered: taxes only from the effective date; rate or registration changes never touch an issued invoice', () => {
  register()
  const before = svc.finalize(draft().id) // 2026-12-11, before 2027-01-01
  expect(before.taxSnapshot).toBeNull()
  day = '2027-01-05'
  const after = svc.finalize(draft().id)
  // 100,00 × 5 % = 5,00 ; 100,00 × 9,975 % = 9,975 → 9,98 ; total 114,98
  expect(after).toMatchObject({ tpsCents: 500, tvqCents: 998, totalCents: 11498 })
  expect(after.taxSnapshot?.tps).toEqual({ rate: 5000, number: '123456789 RT0001' })
  settings.tax.rates.push({ code: 'TPS', rate: 7000, effectiveFrom: '2027-01-01' })
  settings.tax.registered = false
  settings.company.name = 'Nouveau nom'
  expect(svc.get(after.id)).toMatchObject({ tpsCents: 500, totalCents: 11498 })
  expect(svc.get(after.id).billingSnapshot?.company.name).toBe('Entreprise fictive')
})

test('due date = issue date + payment terms; overdue and reminder stages are computed', () => {
  settings.paymentTermsDays = 10
  const doc = svc.finalize(draft().id)
  expect(doc.dueOn).toBe('2026-12-21')
  expect(doc.reminder).toBeNull()
  day = '2026-12-18'
  expect(svc.get(doc.id)).toMatchObject({ reminder: 'before', overdue: false })
  expect(svc.newReminders()).toEqual([{ id: doc.id, number: '2026-0001', stage: 'before' }])
  const seq = getSetting(env.db, CHANGE_SEQ)
  expect(svc.newReminders()).toEqual([]) // notified once
  expect(getSetting(env.db, CHANGE_SEQ)).toBe(seq) // nothing to notify = no write, so no false sync change
  day = '2026-12-21'
  expect(svc.get(doc.id)).toMatchObject({ reminder: 'due', overdue: false })
  day = '2026-12-22'
  expect(svc.list({ kind: null, status: 'overdue', customerId: null, archived: false })).toHaveLength(1)
  day = '2026-12-30' // app closed for days: only the latest stage is notified
  expect(svc.newReminders()).toEqual([{ id: doc.id, number: '2026-0001', stage: 'late' }])
})

test('payable on receipt: no reminder on the issue day, a reminder the day after', () => {
  const doc = svc.finalize(draft().id)
  expect(doc).toMatchObject({ dueOn: '2026-12-11', reminder: null })
  expect(svc.newReminders()).toEqual([])
  day = '2026-12-12'
  expect(svc.get(doc.id)).toMatchObject({ reminder: 'due', overdue: true })
})

test('accepted quote converts to an invoice with the same lines, once', () => {
  const lines = [
    line({ description: 'Cire', quantity: 2, discountType: 'percent', discountValue: 10000 }),
    line(),
  ]
  const quote = svc.finalize(draft({ kind: 'quote', lines }).id)
  expect(() => svc.convert(quote.id, crypto.randomUUID())).toThrow(t.documents.quoteNotAccepted)
  svc.quoteStatus(quote.id, 'accepted')
  const invoice = svc.convert(quote.id, crypto.randomUUID())
  expect(invoice).toMatchObject({
    kind: 'invoice',
    status: 'draft',
    quoteId: quote.id,
    customerId,
    vehicleId,
  })
  expect(invoice.lines).toEqual(quote.lines)
  expect(svc.convert(quote.id, crypto.randomUUID()).id).toBe(invoice.id)
  expect(svc.get(quote.id).related).toEqual([
    { id: invoice.id, kind: 'invoice', number: null, status: 'draft' },
  ])
})

test('credit note: copies lines and taxes of the invoice; partial then full credit cancels the invoice', () => {
  register()
  day = '2027-02-01'
  const invoice = svc.finalize(
    draft({ lines: [line(), line({ description: 'Cire', unitPriceCents: 5000 })] }).id,
  )
  // 100,00 + 50,00 = 150,00 ; TPS 7,50 ; TVQ 150,00 × 9,975 % = 14,9625 → 14,96 ; total 172,46
  expect(invoice.totalCents).toBe(17246)

  const partial = svc.creditNote(invoice.id, crypto.randomUUID())
  expect(partial).toMatchObject({ kind: 'credit_note', creditedInvoiceId: invoice.id, customerId, vehicleId })
  expect(partial.lines).toEqual(invoice.lines)
  expect(partial.draftRates).toEqual({ tps: 5000, tvq: 9975 })
  // Partial: only the 50,00 line. TPS 2,50 ; TVQ 50,00 × 9,975 % = 4,9875 → 4,99 ; total 57,49
  const cire = [line({ description: 'Cire', unitPriceCents: 5000 })]
  svc.save({ id: partial.id, kind: 'credit_note', customerId, vehicleId, notes: '', lines: cire })
  settings.tax.registered = false // the credit note keeps the invoice's taxes anyway
  const issued = svc.finalize(partial.id)
  expect(issued).toMatchObject({ number: 'NC-2027-0001', totalCents: 5749, tpsCents: 250, tvqCents: 499 })
  expect(svc.get(invoice.id)).toMatchObject({ status: 'sent', creditedCents: 5749, balanceCents: 11497 })

  const rest = svc.creditNote(invoice.id, crypto.randomUUID())
  expect(() => svc.finalize(rest.id)).toThrow(t.documents.creditTooBig(formatCents(11497)))
  // The rest: 100,00 ; TPS 5,00 ; TVQ 9,975 → 9,98 ; 114,98 = 1 ¢ over 114,97 because of rounding: accepted.
  svc.save({ id: rest.id, kind: 'credit_note', customerId, vehicleId, notes: '', lines: [line()] })
  expect(svc.finalize(rest.id).totalCents).toBe(11498)
  expect(svc.get(invoice.id)).toMatchObject({ status: 'cancelled', balanceCents: 0 })
  expect(() => svc.creditNote(invoice.id, crypto.randomUUID())).toThrow(t.documents.creditNoteNotAllowed)
  expect(svc.get(invoice.id).related.map((r) => r.number)).toEqual(['NC-2027-0001', 'NC-2027-0002'])
})

test('a credit note only comes from a finalized invoice', () => {
  expect(() => svc.creditNote(draft().id, crypto.randomUUID())).toThrow(t.documents.creditNoteNotAllowed)
  expect(() => draft({ kind: 'credit_note' })).toThrow(t.documents.creditNoteFromInvoice)
})
