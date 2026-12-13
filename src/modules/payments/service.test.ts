import { afterEach, beforeEach, expect, test } from 'vitest'
import { defaultSettings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { testDb } from '../../main/db/testing'
import { formatCents } from '../../shared/money'
import { createAppointmentsService, type AppointmentsService } from '../appointments/service'
import { createCustomersService } from '../customers/service'
import type { DocumentInput } from '../invoicing/contract'
import { createInvoicingService, type InvoicingService } from '../invoicing/service'
import { PaymentInput } from './contract'
import { createPaymentsService, type PaymentsService } from './service'

const p = t.payments
let env: Awaited<ReturnType<typeof testDb>>
let invoicing: InvoicingService
let payments: PaymentsService
let appointments: AppointmentsService
let customerId: string

beforeEach(async () => {
  env = await testDb()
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
    settings: () => defaultSettings,
    today: () => '2026-12-11',
  })
  appointments = createAppointmentsService(env.db, env.bus, {
    customers,
    invoicing,
    settings: () => defaultSettings,
    now: () => new Date('2026-12-11T15:00:00Z'),
  })
  payments = createPaymentsService(env.db, env.bus, invoicing, appointments)
})
afterEach(() => env.cleanup())

const draft = (cents: number, d: Partial<DocumentInput> = {}) =>
  invoicing.save({
    id: crypto.randomUUID(),
    kind: 'invoice',
    customerId,
    vehicleId: null,
    notes: '',
    lines: [
      {
        serviceId: null,
        description: 'Lavage',
        quantity: 1,
        unitPriceCents: cents,
        discountType: null,
        discountValue: 0,
        taxable: true,
      },
    ],
    ...d,
  })
const issued = (cents: number, d: Partial<DocumentInput> = {}) => invoicing.finalize(draft(cents, d).id)
const pay = (documentId: string, amountCents: number, id: string = crypto.randomUUID()) =>
  payments.record({
    id,
    documentId,
    receivedOn: '2026-12-11',
    amountCents,
    method: 'interac',
    reference: '',
    note: '',
  })

test('partial payment, then the balance: partially paid then paid; more than the balance is refused', () => {
  const invoice = issued(10000) // 100,00
  pay(invoice.id, 4000) // 40,00
  expect(invoicing.get(invoice.id)).toMatchObject({
    status: 'partially_paid',
    paidCents: 4000,
    balanceCents: 6000,
  })
  expect(() => pay(invoice.id, 6001)).toThrow(p.overBalance(formatCents(6000)))
  pay(invoice.id, 6000)
  expect(invoicing.get(invoice.id)).toMatchObject({ status: 'paid', paidCents: 10000, balanceCents: 0 })
  expect(() => pay(invoice.id, 1)).toThrow(p.overBalance(formatCents(0)))
  expect(
    payments
      .list(invoice.id)
      .map((x) => x.amountCents)
      .sort((a, b) => a - b),
  ).toEqual([4000, 6000])
})

test('double click records one payment', () => {
  const invoice = issued(10000)
  const id = crypto.randomUUID()
  pay(invoice.id, 4000, id)
  pay(invoice.id, 4000, id)
  expect(payments.list(invoice.id)).toHaveLength(1)
  expect(invoicing.get(invoice.id).paidCents).toBe(4000)
})

test('zero, negative or empty amounts are refused with a French message', () => {
  const base = {
    id: crypto.randomUUID(),
    documentId: crypto.randomUUID(),
    receivedOn: '2026-12-11',
    method: 'cash',
    reference: '',
    note: '',
  }
  for (const amountCents of [0, -500, Number.NaN, 12.5])
    expect(PaymentInput.safeParse({ ...base, amountCents }).success).toBe(false)
  expect(PaymentInput.safeParse({ ...base, amountCents: 0 }).error?.issues[0]?.message).toMatch(
    /plus grand que 0/,
  )
})

test('no payment on a draft invoice', () => {
  expect(() => pay(draft(10000).id, 100)).toThrow(p.invoiceNotFinal)
})

test('a deposit on a quote is applied automatically to the invoice it becomes', () => {
  const quote = issued(20000, { kind: 'quote' }) // 200,00
  expect(() => pay(draft(100, { kind: 'quote' }).id, 100)).toThrow(p.depositTarget)
  pay(quote.id, 5000) // acompte 50,00
  expect(() => pay(quote.id, 15001)).toThrow(p.depositOverTotal(formatCents(15000)))
  invoicing.quoteStatus(quote.id, 'accepted')
  const invoice = invoicing.convert(quote.id, crypto.randomUUID())
  expect(payments.list(invoice.id)).toMatchObject([
    { kind: 'deposit', amountCents: 5000, documentId: quote.id },
  ])
  expect(() => pay(quote.id, 100)).toThrow(p.depositConverted)
  invoicing.finalize(invoice.id)
  expect(invoicing.get(invoice.id)).toMatchObject({
    status: 'partially_paid',
    paidCents: 5000,
    balanceCents: 15000,
  })
})

test('deposits above the final invoice total block finalization, with no number taken', () => {
  const quote = issued(20000, { kind: 'quote' })
  pay(quote.id, 15000)
  invoicing.quoteStatus(quote.id, 'accepted')
  const invoice = invoicing.convert(quote.id, crypto.randomUUID())
  draft(10000, { id: invoice.id }) // lines changed to 100,00
  expect(() => invoicing.finalize(invoice.id)).toThrow(p.depositsOverTotal(formatCents(15000)))
  expect(invoicing.get(invoice.id)).toMatchObject({ status: 'draft', number: null, paidCents: 0 })
  expect(issued(100).number).toBe('2026-0001')
})

test('refund with a partial credit note: paid invoice stays paid, balance 0', () => {
  const invoice = issued(10000)
  pay(invoice.id, 10000)
  const note = invoicing.creditNote(invoice.id, crypto.randomUUID())
  draft(3000, { id: note.id, kind: 'credit_note' }) // crédit de 30,00
  invoicing.finalize(note.id)
  expect(() => pay(invoice.id, 1)).toThrow(p.overBalance(formatCents(0)))
  expect(() => pay(note.id, 3001)).toThrow(p.refundOverCredit(formatCents(3000)))
  const refund = pay(note.id, 3000)
  expect(refund).toMatchObject({ kind: 'refund', amountCents: -3000, invoiceId: invoice.id })
  expect(invoicing.get(invoice.id)).toMatchObject({
    status: 'paid',
    paidCents: 7000,
    creditedCents: 3000,
    balanceCents: 0,
  })
  expect(() => pay(note.id, 1)).toThrow(p.refundOverCredit(formatCents(0)))
})

test('cancelled invoice: refund what was paid, never more', () => {
  const invoice = issued(10000)
  pay(invoice.id, 4000)
  const note = invoicing.creditNote(invoice.id, crypto.randomUUID())
  invoicing.finalize(note.id) // crédit total → annulée
  expect(invoicing.get(invoice.id).status).toBe('cancelled')
  pay(note.id, 4000)
  expect(invoicing.get(invoice.id)).toMatchObject({ status: 'cancelled', paidCents: 0 })
  expect(() => pay(note.id, 1)).toThrow(p.refundOverPaid(formatCents(0)))
  expect(() => pay(invoice.id, 1)).toThrow(p.overBalance(formatCents(0)))
  expect(() => pay(draft(100, { kind: 'quote' }).id, 1)).toThrow(p.depositTarget)
})

test('a deposit on an appointment is on the invoice created from it, and paid at finalization', () => {
  const id = crypto.randomUUID()
  appointments.save({
    id,
    customerId,
    vehicleId: null,
    startsAt: '2026-12-12T14:00:00.000Z',
    durationMin: 60,
    status: 'planned',
    notes: '',
    lines: [
      {
        serviceId: null,
        description: 'Lavage',
        quantity: 1,
        unitPriceCents: 10000,
        durationMin: 60,
        taxable: true,
      },
    ],
    confirmed: false,
  })
  const deposit = pay(id, 3000)
  expect(deposit).toMatchObject({
    kind: 'deposit',
    documentPath: `appointments/${id}`,
    documentLabel: p.appointmentLabel('12 décembre 2026'),
  })
  expect(() => appointments.createInvoice(id)).toThrow(t.appointments.invoiceNotDone)
  appointments.setStatus(id, 'done')
  expect(() => pay(id, 100)).toThrow(p.appointmentDepositTarget)
  const invoiceId = appointments.createInvoice(id)
  expect(() => pay(id, 100)).toThrow(p.appointmentInvoiced)
  expect(payments.list(invoiceId).map((x) => x.id)).toEqual([deposit.id])
  expect(invoicing.finalize(invoiceId)).toMatchObject({
    status: 'partially_paid',
    paidCents: 3000,
    balanceCents: 7000,
  })
})

test('a payment entered by mistake is cancelled: archived, no longer counted; twice = once', () => {
  const invoice = issued(10000)
  const wrong = pay(invoice.id, 10000)
  expect(invoicing.get(invoice.id).status).toBe('paid')
  payments.cancel(wrong.id)
  payments.cancel(wrong.id)
  expect(invoicing.get(invoice.id)).toMatchObject({ status: 'sent', paidCents: 0, balanceCents: 10000 })
  expect(payments.list(invoice.id)).toEqual([])
  expect(payments.between('2026-12-01', '2027-01-01')).toEqual([])
  pay(invoice.id, 4000)
  expect(invoicing.get(invoice.id)).toMatchObject({ status: 'partially_paid', paidCents: 4000 })
  expect(() => payments.cancel(crypto.randomUUID())).toThrow(p.paymentNotFound)
})

test('cancelling a refund puts the money back on the invoice; its payment is cancelled only after it', () => {
  const invoice = issued(10000)
  const paid = pay(invoice.id, 4000)
  const note = invoicing.creditNote(invoice.id, crypto.randomUUID())
  invoicing.finalize(note.id) // crédit total → annulée
  const refund = pay(note.id, 4000)
  expect(() => payments.cancel(paid.id)).toThrow(p.cancelRefundFirst)
  payments.cancel(refund.id)
  expect(invoicing.get(invoice.id)).toMatchObject({ status: 'cancelled', paidCents: 4000 })
  payments.cancel(paid.id)
  expect(invoicing.get(invoice.id)).toMatchObject({ status: 'cancelled', paidCents: 0 })
})

test('a deposit cancelled before finalization is not counted on the invoice', () => {
  const quote = issued(20000, { kind: 'quote' })
  const deposit = pay(quote.id, 5000)
  invoicing.quoteStatus(quote.id, 'accepted')
  const invoice = invoicing.convert(quote.id, crypto.randomUUID())
  payments.cancel(deposit.id)
  invoicing.finalize(invoice.id)
  expect(invoicing.get(invoice.id)).toMatchObject({ status: 'sent', paidCents: 0 })
})
