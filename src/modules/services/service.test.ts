import { afterEach, beforeEach, expect, test } from 'vitest'
import { t } from '../../core/texts/fr'
import { testDb } from '../../main/db/testing'
import { createCustomersService, type CustomersService } from '../customers/service'
import { PackageInput, ServiceInput } from './contract'
import { createServicesService, type ServicesService } from './service'

let env: Awaited<ReturnType<typeof testDb>>
let svc: ServicesService
let customers: CustomersService
let compact: string
let suv: string
beforeEach(async () => {
  env = await testDb()
  svc = createServicesService(env.db)
  customers = createCustomersService(env.db, env.bus)
  const sizes = customers.sizes()
  compact = sizes.find((s) => s.name === 'Compacte')?.id ?? ''
  suv = sizes.find((s) => s.name === 'VUS')?.id ?? ''
})
afterEach(() => env.cleanup())

const service = (fields: Partial<ServiceInput> = {}) =>
  svc.save({
    id: crypto.randomUUID(),
    name: 'Lavage complet',
    description: '',
    category: 'Extérieur',
    durationMin: 60,
    basePriceCents: 6000,
    taxable: true,
    isAddon: false,
    prices: {},
    ...fields,
  })

test('a service with size prices gives the right price per vehicle size; no price for a size → base price', () => {
  const s = service({ prices: { [compact]: 5000, [suv]: 7500 } })
  expect(svc.priceFor(s.id, compact)).toBe(5000)
  expect(svc.priceFor(s.id, suv)).toBe(7500)
  const sedan = customers.sizes().find((x) => x.name === 'Berline')?.id ?? ''
  expect(svc.priceFor(s.id, sedan)).toBe(6000)
  expect(svc.priceFor(s.id, null)).toBe(6000)
  expect(svc.priceFor(service().id, suv)).toBe(6000) // single price when no size price is set
})

test('clearing a size price falls back to the base price; setting it again works', () => {
  const s = service({ prices: { [suv]: 7500 } })
  service({ ...s, prices: {} })
  expect(svc.priceFor(s.id, suv)).toBe(6000)
  service({ ...s, prices: { [suv]: 8000 } })
  expect(svc.priceFor(s.id, suv)).toBe(8000)
  expect(svc.get(s.id).prices).toEqual({ [suv]: 8000 })
})

test('removing (archiving) a size keeps its prices and the vehicles that use it working', () => {
  const s = service({ prices: { [suv]: 7500 } })
  const sizes = customers.archiveSize(suv, true)
  expect(sizes.find((x) => x.id === suv)?.archivedAt).not.toBeNull()
  expect(svc.priceFor(s.id, suv)).toBe(7500)
})

test('sizes can be added, renamed and restored; new ones go last', () => {
  const id = crypto.randomUUID()
  customers.saveSize(id, 'Fourgonnette')
  expect(customers.sizes().at(-1)).toMatchObject({ id, name: 'Fourgonnette' })
  customers.saveSize(id, 'Minifourgonnette')
  customers.archiveSize(id, true)
  customers.archiveSize(id, false)
  expect(customers.sizes().at(-1)).toMatchObject({ id, name: 'Minifourgonnette', archivedAt: null })
})

test('a package prefills the right lines, priced for the vehicle size', () => {
  const wash = service({ prices: { [suv]: 7500 } })
  const seats = service({
    name: 'Shampoing des sièges',
    durationMin: 45,
    basePriceCents: 8000,
    isAddon: true,
    taxable: false,
  })
  const pkg = svc.savePackage({
    id: crypto.randomUUID(),
    name: 'Printemps',
    description: '',
    items: [
      { serviceId: wash.id, quantity: 1 },
      { serviceId: seats.id, quantity: 2 },
    ],
  })
  expect(svc.packageLines(pkg.id, suv)).toEqual([
    {
      serviceId: wash.id,
      description: 'Lavage complet',
      quantity: 1,
      unitPriceCents: 7500,
      taxable: true,
      durationMin: 60,
    },
    {
      serviceId: seats.id,
      description: 'Shampoing des sièges',
      quantity: 2,
      unitPriceCents: 8000,
      taxable: false,
      durationMin: 45,
    },
  ])
})

test('editing the catalogue later does not change lines already copied', () => {
  const wash = service()
  const pkg = svc.savePackage({
    id: crypto.randomUUID(),
    name: 'P',
    description: '',
    items: [{ serviceId: wash.id, quantity: 1 }],
  })
  const copied = svc.packageLines(pkg.id, null)
  service({ ...wash, basePriceCents: 9900 })
  expect(copied[0]?.unitPriceCents).toBe(6000)
  expect(svc.packageLines(pkg.id, null)[0]?.unitPriceCents).toBe(9900)
})

test('a package with an unknown service is refused', () => {
  expect(() =>
    svc.savePackage({
      id: crypto.randomUUID(),
      name: 'P',
      description: '',
      items: [{ serviceId: crypto.randomUUID(), quantity: 1 }],
    }),
  ).toThrow(t.services.notFound)
})

test('saving twice with the same id (double click) keeps one service; archive hides it', () => {
  const s = service()
  service({ ...s, name: 'Lavage complet+' })
  expect(svc.list(false).map((x) => x.name)).toEqual(['Lavage complet+'])
  svc.archive(s.id, true)
  expect(svc.list(false)).toEqual([])
  expect(svc.list(true)).toHaveLength(1)
})

test('validation: service name and at least one package item are required, prices are whole cents', () => {
  const base = {
    id: crypto.randomUUID(),
    name: '',
    description: '',
    category: '',
    durationMin: 0,
    basePriceCents: 0,
    taxable: true,
    isAddon: false,
    prices: {},
  }
  expect(ServiceInput.safeParse(base).success).toBe(false)
  expect(ServiceInput.safeParse({ ...base, name: 'A', basePriceCents: 10.5 }).success).toBe(false)
  expect(
    PackageInput.safeParse({ id: crypto.randomUUID(), name: 'P', description: '', items: [] }).success,
  ).toBe(false)
})
