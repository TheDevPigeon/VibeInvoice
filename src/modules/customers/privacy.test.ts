import { afterEach, beforeEach, expect, test } from 'vitest'
import { defaultSettings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { attachmentsOf } from '../../main/db/core/repo'
import { testDb } from '../../main/db/testing'
import { createAppointmentsService } from '../appointments/service'
import { createInvoicingService } from '../invoicing/service'
import { createPaymentsService } from '../payments/service'
import { customerExport, type CustomerExportDeps } from './export'
import { createCustomersService } from './service'

// Loi 25: export everything about a customer, then anonymize without touching finalized invoices.
let env: Awaited<ReturnType<typeof testDb>>
let deps: CustomerExportDeps
let ids: { customer: string; vehicle: string; invoice: string; draft: string; appointment: string }

beforeEach(async () => {
  env = await testDb()
  const customers = createCustomersService(env.db, env.bus)
  const invoicing = createInvoicingService(env.db, env.bus, {
    customers,
    settings: () => defaultSettings,
    today: () => '2026-12-11',
  })
  const appointments = createAppointmentsService(env.db, env.bus, {
    customers,
    invoicing,
    settings: () => defaultSettings,
    now: () => new Date('2026-12-11T15:00:00Z'),
  })
  const payments = createPaymentsService(env.db, env.bus, invoicing, appointments)
  deps = { customers, invoicing, appointments, payments }

  const customer = customers.save({
    id: crypto.randomUUID(),
    name: 'Jeanne Fictive',
    companyName: 'Fictif inc.',
    email: 'jeanne@example.com',
    phone: '514-555-0100',
    address: '1 rue Imaginaire',
    notes: 'Préfère les textos',
  }).id
  const vehicle = customers.saveVehicle({
    id: crypto.randomUUID(),
    customerId: customer,
    make: 'Honda',
    model: 'Civic',
    year: 2020,
    color: 'Bleu',
    plate: 'ABC123',
    vin: '1HGBH41JXMN109186',
    sizeId: customers.sizes()[0]?.id ?? '',
    conditionNotes: 'Rayure porte',
  }).id
  customers.saveTreatment({
    id: crypto.randomUUID(),
    vehicleId: vehicle,
    product: 'Céramique',
    appliedOn: '2026-01-10',
    warrantyMonths: 24,
    nextMaintenanceOn: null,
    notes: 'Garage chez Jeanne',
  })
  customers.addPhotos(vehicle, 'before', [
    {
      sha256: 'a'.repeat(64),
      relativePath: `attachments/${'a'.repeat(64)}.jpg`,
      mimeType: 'image/jpeg',
      sizeBytes: 5,
      originalName: 'avant.jpg',
    },
  ])
  const line = {
    serviceId: null,
    description: 'Lavage',
    quantity: 1,
    unitPriceCents: 10000,
    discountType: null,
    discountValue: 0,
    taxable: true,
  }
  const doc = (notes: string) =>
    invoicing.save({
      id: crypto.randomUUID(),
      kind: 'invoice',
      customerId: customer,
      vehicleId: vehicle,
      notes,
      lines: [line],
    })
  const invoice = invoicing.finalize(doc('Code de porte 1234').id).id
  payments.record({
    id: crypto.randomUUID(),
    documentId: invoice,
    receivedOn: '2026-12-11',
    amountCents: 4000,
    method: 'cash',
    reference: '',
    note: '',
  })
  const draft = doc('Appeler Jeanne').id
  const appointment =
    appointments.save({
      id: crypto.randomUUID(),
      customerId: customer,
      vehicleId: vehicle,
      startsAt: '2026-12-15T15:00:00.000Z',
      durationMin: 60,
      status: 'planned',
      notes: 'Clé sous le paillasson',
      lines: [],
      confirmed: true,
    }).appointment?.id ?? ''
  ids = { customer, vehicle, invoice, draft, appointment }
})
afterEach(() => env.cleanup())

test('export holds the customer, vehicles, treatments, photos, appointments, documents and payments', () => {
  const { data, photos } = customerExport(deps, ids.customer, new Date('2026-12-11T15:00:00Z'))
  expect(data.client.email).toBe('jeanne@example.com')
  expect(data.vehicules[0]?.plate).toBe('ABC123')
  expect(data.vehicules[0]?.traitements[0]?.notes).toBe('Garage chez Jeanne')
  expect(data.vehicules[0]?.photos[0]).toMatchObject({
    fichier: `photos/${'a'.repeat(64)}.jpg`,
    nomOriginal: 'avant.jpg',
  })
  expect(photos).toEqual([`${'a'.repeat(64)}.jpg`])
  expect(data.rendezVous.map((a) => a.notes)).toEqual(['Clé sous le paillasson'])
  expect(data.documents.map((d) => d.id).sort()).toEqual([ids.invoice, ids.draft].sort())
  expect(data.paiements.map((p) => p.amountCents)).toEqual([4000])
})

test('anonymize removes personal information everywhere, but the finalized invoice keeps its copy', () => {
  const { customers, invoicing, appointments } = deps
  const before = invoicing.get(ids.invoice)
  const after = customers.anonymize(ids.customer)

  expect(after).toMatchObject({
    name: t.customers.anonymized,
    companyName: '',
    email: '',
    phone: '',
    address: '',
    notes: '',
  })
  expect(after.archivedAt).not.toBeNull()
  const { vehicle, treatments } = customers.getVehicle(ids.vehicle)
  expect(vehicle).toMatchObject({ plate: '', vin: '', conditionNotes: '', make: 'Honda' })
  expect(vehicle.archivedAt).not.toBeNull()
  expect(treatments[0]?.notes).toBe('')
  expect(attachmentsOf(env.db, 'vehicle', ids.vehicle)).toEqual([])
  expect(appointments.get(ids.appointment).notes).toBe('')
  expect(invoicing.get(ids.draft).notes).toBe('')
  // Not findable any more, by name or by plate.
  expect(customers.quickSearch('Jeanne')).toEqual([])
  expect(customers.quickSearch('ABC123')).toEqual([])
  for (const q of ['jeanne', 'abc123', '555', 'imaginaire'])
    expect(customers.search({ q, archived: true, page: 0 }).total).toBe(0)
  expect(customers.search({ q: '', archived: true, page: 0 }).total).toBe(1)
  // Accounting obligation: the issued invoice is unchanged.
  expect(invoicing.get(ids.invoice)).toEqual(before)
})
