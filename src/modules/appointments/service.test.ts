import { afterEach, beforeEach, expect, test } from 'vitest'
import { defaultSettings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { CHANGE_SEQ } from '../../main/db/client'
import { getSetting } from '../../main/db/core/repo'
import { testDb } from '../../main/db/testing'
import { formatDayTime, montrealToUtc } from '../../shared/dates'
import { createCustomersService } from '../customers/service'
import { createInvoicingService, type InvoicingService } from '../invoicing/service'
import type { AppointmentInput } from './contract'
import { createAppointmentsService, type AppointmentsService } from './service'

const a = t.appointments
let env: Awaited<ReturnType<typeof testDb>>
let svc: AppointmentsService
let invoicing: InvoicingService
let customerId: string
let clock = new Date('2026-12-11T15:00:00Z') // 10:00 in Montréal

beforeEach(async () => {
  env = await testDb()
  clock = new Date('2026-12-11T15:00:00Z')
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
  svc = createAppointmentsService(env.db, env.bus, {
    customers,
    invoicing,
    settings: () => ({
      ...defaultSettings,
      company: { ...defaultSettings.company, name: 'Entreprise Fictive' },
    }),
    now: () => clock,
  })
})
afterEach(() => env.cleanup())

const input = (local: string, d: Partial<AppointmentInput> = {}): AppointmentInput => ({
  id: crypto.randomUUID(),
  customerId,
  vehicleId: null,
  startsAt: montrealToUtc(local),
  durationMin: 120,
  status: 'planned',
  notes: '',
  lines: [
    {
      serviceId: null,
      description: 'Polissage',
      quantity: 1,
      unitPriceCents: 42500,
      durationMin: 120,
      taxable: true,
    },
  ],
  confirmed: false,
  ...d,
})

test('overlap is a warning: nothing saved until confirmed; cancelled appointments free their slot', () => {
  const first = svc.save(input('2026-12-14T09:00')).appointment
  expect(first).not.toBeNull()
  const second = input('2026-12-14T10:30')
  const r = svc.save(second)
  expect(r).toEqual({
    appointment: null,
    warnings: [a.overlap('Client Fictif', formatDayTime(montrealToUtc('2026-12-14T09:00')))],
  })
  expect(() => svc.get(second.id)).toThrow(a.notFound)
  expect(svc.save({ ...second, confirmed: true }).appointment?.id).toBe(second.id)
  // Starting when the 9:00 one ends is not an overlap: only the 10:30 one is.
  expect(svc.save(input('2026-12-14T11:00', { durationMin: 30 })).warnings).toHaveLength(1)
  expect(svc.save(input('2026-12-14T13:00')).warnings).toEqual([])
  svc.setStatus(first?.id ?? '', 'cancelled')
  expect(svc.save(input('2026-12-14T08:00', { durationMin: 60 })).warnings).toEqual([])
})

test('in the past: allowed after a warning; changing only notes or status asks nothing', () => {
  const past = input('2026-12-10T09:00')
  expect(svc.save(past).warnings).toEqual([a.past])
  svc.save({ ...past, confirmed: true })
  expect(svc.save({ ...past, notes: 'Client en retard', status: 'done' }).appointment?.notes).toBe(
    'Client en retard',
  )
})

test('double click saves one appointment; moving keeps the services and checks overlaps', () => {
  const one = input('2026-12-15T09:00')
  svc.save(one)
  svc.save(one)
  expect(
    svc.list({ from: montrealToUtc('2026-12-15T00:00'), to: montrealToUtc('2026-12-16T00:00') }),
  ).toHaveLength(1)
  svc.save(input('2026-12-16T09:00'))
  expect(svc.move(one.id, montrealToUtc('2026-12-16T10:00'), false).appointment).toBeNull()
  const moved = svc.move(one.id, montrealToUtc('2026-12-17T10:00'), false).appointment
  expect(moved).toMatchObject({ startsAt: '2026-12-17T15:00:00.000Z', services: 'Polissage' })
})

test('the range includes an appointment that started before and ends inside it', () => {
  svc.save(input('2026-12-14T23:00', { durationMin: 120 }))
  const next = svc.list({ from: montrealToUtc('2026-12-15T00:00'), to: montrealToUtc('2026-12-16T00:00') })
  expect(next).toHaveLength(1)
  expect(
    svc.list({ from: montrealToUtc('2026-12-15T01:00'), to: montrealToUtc('2026-12-16T00:00') }),
  ).toEqual([])
})

test('DST: 10:00 in Montréal stays 10:00 the day after the spring change', () => {
  const r = svc.save(input('2027-03-14T10:00')).appointment
  expect(r?.startsAt).toBe('2027-03-14T14:00:00.000Z')
  expect(svc.ics(r?.id ?? '')).toContain('DTSTART:20270314T140000Z\r\nDTEND:20270314T160000Z')
})

test('“Créer la facture”: only when done, prefilled, twice = the same draft', () => {
  const ap = input('2026-12-11T08:00', { confirmed: true })
  svc.save(ap)
  expect(() => svc.createInvoice(ap.id)).toThrow(a.invoiceNotDone)
  svc.setStatus(ap.id, 'done')
  const invoiceId = svc.createInvoice(ap.id)
  expect(svc.createInvoice(ap.id)).toBe(invoiceId)
  expect(svc.get(ap.id).invoiceId).toBe(invoiceId)
  expect(invoicing.get(invoiceId)).toMatchObject({
    kind: 'invoice',
    status: 'draft',
    customerId,
    totalCents: 42500,
    lines: [{ description: 'Polissage', quantity: 1, unitPriceCents: 42500, taxable: true }],
  })
})

test('reminders: planned appointments of tomorrow (Montréal), once each; nothing written otherwise', () => {
  const seq = getSetting(env.db, CHANGE_SEQ)
  expect(svc.newReminders()).toEqual([])
  expect(getSetting(env.db, CHANGE_SEQ)).toBe(seq)
  const tomorrow = input('2026-12-12T21:00') // 02:00 UTC on the 13th: still tomorrow in Montréal
  svc.save(tomorrow)
  svc.save(input('2026-12-13T09:00'))
  svc.save(input('2026-12-12T09:00', { status: 'cancelled' }))
  expect(svc.newReminders().map((r) => r.id)).toEqual([tomorrow.id])
  expect(svc.newReminders()).toEqual([])
})
