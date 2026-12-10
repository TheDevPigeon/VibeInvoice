import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { openDb, type Db } from '../../main/db/client'
import { eventsOfType } from '../../main/db/core/repo'
import { testDb } from '../../main/db/testing'
import { storeFile } from '../../main/files/attachments'
import { CustomerInput } from './contract'
import { createCustomersService, type CustomersService } from './service'

let env: Awaited<ReturnType<typeof testDb>>
let svc: CustomersService
let sizeId: string
beforeEach(async () => {
  env = await testDb()
  svc = createCustomersService(env.db, env.bus)
  sizeId = svc.sizes()[0]?.id ?? ''
})
afterEach(() => env.cleanup())

const customer = (fields: Partial<CustomerInput> = {}) =>
  svc.save({
    id: crypto.randomUUID(),
    name: 'Éric Côté',
    companyName: '',
    email: '',
    phone: '514-555-0101',
    address: '',
    notes: '',
    ...fields,
  })
const vehicle = (customerId: string, fields = {}) =>
  svc.saveVehicle({
    id: crypto.randomUUID(),
    customerId,
    make: 'Toyota',
    model: 'RAV4',
    year: 2022,
    color: 'Gris',
    plate: 'abc 123',
    vin: '',
    sizeId,
    conditionNotes: '',
    ...fields,
  })

test('default sizes exist: Compacte, Berline, VUS, Camion', () => {
  expect(svc.sizes().map((s) => s.name)).toEqual(['Compacte', 'Berline', 'VUS', 'Camion'])
})

test('a customer can have several vehicles', () => {
  const c = customer()
  vehicle(c.id)
  vehicle(c.id, { make: 'Ford', model: 'F-150', plate: 'XYZ 789' })
  expect(svc.get(c.id).vehicles.map((v) => v.model)).toEqual(['RAV4', 'F-150'])
})

test('a customer is archived, never deleted; archived ones leave the default list', () => {
  const c = customer()
  expect('delete' in svc).toBe(false)
  svc.archive(c.id, true)
  expect(svc.search({ q: '', archived: false, page: 0 }).total).toBe(0)
  expect(svc.search({ q: '', archived: true, page: 0 }).rows[0]?.id).toBe(c.id)
  svc.archive(c.id, false)
  expect(svc.search({ q: '', archived: false, page: 0 }).total).toBe(1)
})

test('search finds a customer by partial name (any case, any accent) and by plate', () => {
  const c = customer()
  customer({ name: 'Marie Tremblay', phone: '' })
  vehicle(c.id)
  for (const q of ['cot', 'ÉRIC', 'eric cote', 'abc123', 'ABC 123', 'rav']) {
    expect(
      svc.search({ q, archived: false, page: 0 }).rows.map((r) => r.id),
      q,
    ).toEqual([c.id])
  }
  // Ctrl+K shows the vehicle and its owner.
  expect(svc.quickSearch('abc12')).toEqual([
    expect.objectContaining({ kind: 'customer', id: c.id }),
    expect.objectContaining({ kind: 'vehicle', title: 'ABC 123 — 2022 Toyota RAV4', detail: 'Éric Côté' }),
  ])
})

test('a % or _ in the search is a plain character, not a wildcard', () => {
  customer()
  expect(svc.search({ q: '%', archived: false, page: 0 }).total).toBe(0)
  expect(svc.search({ q: '_', archived: false, page: 0 }).total).toBe(0)
})

test('the list is paginated', () => {
  for (let i = 0; i < 30; i++) customer({ name: `Client ${String(i).padStart(2, '0')}` })
  const p0 = svc.search({ q: '', archived: false, page: 0 })
  const p1 = svc.search({ q: '', archived: false, page: 1 })
  expect(p0.total).toBe(30)
  expect(p0.rows).toHaveLength(25)
  expect(p1.rows).toHaveLength(5)
})

test('saving twice with the same id (double click) creates one customer and logs events', () => {
  const id = crypto.randomUUID()
  customer({ id })
  customer({ id, name: 'Éric Côté jr' })
  expect(svc.search({ q: '', archived: false, page: 0 }).total).toBe(1)
  expect(svc.get(id).customer.name).toBe('Éric Côté jr')
  expect(eventsOfType(env.db, 'CustomerCreated')).toHaveLength(1)
  expect(eventsOfType(env.db, 'CustomerUpdated')).toHaveLength(1)
})

test('name or company is required; email must be valid', () => {
  const base = {
    id: crypto.randomUUID(),
    name: '',
    companyName: '',
    email: '',
    phone: '',
    address: '',
    notes: '',
  }
  expect(CustomerInput.safeParse(base).success).toBe(false)
  expect(CustomerInput.safeParse({ ...base, companyName: 'Garage inc.' }).success).toBe(true)
  expect(CustomerInput.safeParse({ ...base, name: 'A', email: 'pas-un-courriel' }).success).toBe(false)
})

test('vehicle without plate or VIN is allowed; accents, apostrophes, emojis and long notes are kept', () => {
  const notes = `L’auto d’Émilie 🚗✨ ${'très long '.repeat(500)}`
  const c = customer({ name: 'Émilie D’Amours', notes })
  const v = vehicle(c.id, { plate: '', vin: '', conditionNotes: notes })
  expect(svc.get(c.id).customer.notes).toBe(notes)
  expect(svc.getVehicle(v.id).vehicle.conditionNotes).toBe(notes)
})

test('a photo added to a vehicle is still there after a restart', () => {
  const v = vehicle(customer().id)
  const attachments = join(env.dir, 'attachments')
  const file = storeFile(Buffer.from('jpeg bytes'), 'jpg', 'image/jpeg', 'avant.jpg', attachments)
  svc.addPhotos(v.id, 'before', [file])
  env.db.$client.close()

  const reopened: Db = openDb(env.dbFile)
  const photos = createCustomersService(reopened, env.bus).getVehicle(v.id).photos
  expect(photos).toEqual([expect.objectContaining({ label: 'before', originalName: 'avant.jpg' })])
  expect(existsSync(join(env.dir, file.relativePath))).toBe(true)
  reopened.$client.close()
})

test('long-term treatments are listed by date; removing one archives it', () => {
  const v = vehicle(customer().id)
  const t = { vehicleId: v.id, warrantyMonths: 24, nextMaintenanceOn: '2027-06-01', notes: '' }
  const a = svc.saveTreatment({
    ...t,
    id: crypto.randomUUID(),
    product: 'Céramique',
    appliedOn: '2026-06-01',
  })
  svc.saveTreatment({ ...t, id: crypto.randomUUID(), product: 'Scellant', appliedOn: '2025-01-15' })
  expect(svc.getVehicle(v.id).treatments.map((x) => x.product)).toEqual(['Scellant', 'Céramique'])
  svc.archiveTreatment(a.id)
  expect(svc.getVehicle(v.id).treatments.map((x) => x.product)).toEqual(['Scellant'])
})
