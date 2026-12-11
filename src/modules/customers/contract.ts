import { z } from 'zod'
import type { Inputs } from '../../core/contract'

const id = z.uuid()
const text = (max: number) => z.string().trim().max(max)

export const CustomerInput = z
  .object({
    id,
    name: text(200),
    companyName: text(200),
    email: z.union([z.literal(''), z.email()]),
    phone: text(50),
    address: text(500),
    notes: text(10_000),
  })
  .refine((c) => c.name || c.companyName, { message: 'Indique un nom ou une entreprise.', path: ['name'] })
export type CustomerInput = z.input<typeof CustomerInput>

export const VehicleInput = z.object({
  id,
  customerId: id,
  make: text(100).min(1, 'Indique la marque.'),
  model: text(100).min(1, 'Indique le modèle.'),
  year: z.number().int().min(1900).max(2100).nullable(),
  color: text(50),
  plate: text(20),
  vin: text(17),
  sizeId: id,
  conditionNotes: text(10_000),
})
export type VehicleInput = z.input<typeof VehicleInput>

export const TreatmentInput = z.object({
  id,
  vehicleId: id,
  product: text(200).min(1, 'Indique le produit ou le traitement.'),
  appliedOn: z.iso.date(),
  warrantyMonths: z.number().int().min(0).max(600).nullable(),
  nextMaintenanceOn: z.iso.date().nullable(),
  notes: text(10_000),
})
export type TreatmentInput = z.input<typeof TreatmentInput>

export type Customer = z.output<typeof CustomerInput> & { archivedAt: string | null }
export type Size = { id: string; name: string; archivedAt: string | null }
export type Vehicle = z.output<typeof VehicleInput> & { archivedAt: string | null; sizeName: string }
export type Treatment = z.output<typeof TreatmentInput>
export type Photo = {
  id: string
  url: string
  label: 'before' | 'after' | null
  originalName: string
  createdAt: string
}
/** Shared by the UI, the PDF and other modules. */
export const customerLabel = (c: { name: string; companyName: string }) =>
  c.companyName && c.name ? `${c.companyName} (${c.name})` : c.companyName || c.name
export const vehicleLabel = (v: { year: number | null; make: string; model: string }) =>
  [v.year, v.make, v.model].filter(Boolean).join(' ')

export type SearchHit =
  | { kind: 'customer'; id: string; title: string; detail: string }
  | { kind: 'vehicle'; id: string; title: string; detail: string }

declare module '../../core/contract' {
  interface Channels {
    'customers.search': {
      input: { q: string; archived: boolean; page: number }
      output: { rows: Customer[]; total: number; pageSize: number }
    }
    'customers.get': { input: { id: string }; output: { customer: Customer; vehicles: Vehicle[] } }
    'customers.save': { input: CustomerInput; output: Customer }
    'customers.archive': { input: { id: string; archived: boolean }; output: Customer }
    'customers.anonymize': { input: { id: string }; output: Customer }
    /** Folder created with the customer's data, or null if cancelled. */
    'customers.export': { input: { id: string }; output: string | null }
    'vehicles.sizes': { input: undefined; output: Size[] }
    'sizes.save': { input: { id: string; name: string }; output: Size[] }
    'sizes.archive': { input: { id: string; archived: boolean }; output: Size[] }
    'vehicles.get': {
      input: { id: string }
      output: { vehicle: Vehicle; customer: Customer; treatments: Treatment[]; photos: Photo[] }
    }
    'vehicles.save': { input: VehicleInput; output: Vehicle }
    'vehicles.archive': { input: { id: string; archived: boolean }; output: Vehicle }
    'treatments.save': { input: TreatmentInput; output: Treatment }
    'treatments.archive': { input: { id: string }; output: null }
    'photos.add': { input: { vehicleId: string; label: 'before' | 'after' }; output: Photo[] }
    'photos.archive': { input: { id: string }; output: null }
    'search.quick': { input: { q: string }; output: SearchHit[] }
  }
}

const idOnly = z.object({ id })
const archive = z.object({ id, archived: z.boolean() })

export const customerInputs: Inputs<
  | 'customers.search'
  | 'customers.get'
  | 'customers.save'
  | 'customers.archive'
  | 'customers.anonymize'
  | 'vehicles.sizes'
  | 'sizes.save'
  | 'sizes.archive'
  | 'vehicles.get'
  | 'vehicles.save'
  | 'vehicles.archive'
  | 'treatments.save'
  | 'treatments.archive'
  | 'photos.add'
  | 'photos.archive'
  | 'search.quick'
> = {
  'customers.search': z.object({ q: text(200), archived: z.boolean(), page: z.number().int().min(0) }),
  'customers.get': idOnly,
  'customers.save': CustomerInput,
  'customers.archive': archive,
  'customers.anonymize': idOnly,
  'vehicles.sizes': z.undefined(),
  'sizes.save': z.object({ id, name: text(50).min(1, 'Indique le nom de la taille.') }),
  'sizes.archive': archive,
  'vehicles.get': idOnly,
  'vehicles.save': VehicleInput,
  'vehicles.archive': archive,
  'treatments.save': TreatmentInput,
  'treatments.archive': idOnly,
  'photos.add': z.object({ vehicleId: id, label: z.enum(['before', 'after']) }),
  'photos.archive': idOnly,
  'search.quick': z.object({ q: text(200) }),
}

/** Registered after the other modules: the export reads their services. */
export const customerExportInputs: Inputs<'customers.export'> = { 'customers.export': idOnly }
