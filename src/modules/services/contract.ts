import { z } from 'zod'
import type { Inputs } from '../../core/contract'

const id = z.uuid()
const text = (max: number) => z.string().trim().max(max)
const cents = z.number().int().min(0).max(100_000_000)

export const ServiceInput = z.object({
  id,
  name: text(200).min(1, 'Indique le nom du service.'),
  description: text(5000),
  category: text(100),
  durationMin: z
    .number()
    .int()
    .min(0)
    .max(24 * 60),
  basePriceCents: cents,
  taxable: z.boolean(),
  isAddon: z.boolean(),
  /** Optional price per vehicle size: { sizeId: cents }. Missing size → base price. */
  prices: z.record(z.uuid(), cents),
})
export type ServiceInput = z.input<typeof ServiceInput>
export type Service = z.output<typeof ServiceInput> & { archivedAt: string | null }

export const PackageInput = z.object({
  id,
  name: text(200).min(1, 'Indique le nom du forfait.'),
  description: text(5000),
  items: z
    .array(z.object({ serviceId: id, quantity: z.number().int().min(1).max(999) }))
    .min(1, 'Ajoute au moins un service au forfait.'),
})
export type PackageInput = z.input<typeof PackageInput>
export type Package = z.output<typeof PackageInput> & { archivedAt: string | null }

/** A prefilled document line (appointment or invoice), copied from the catalogue at that moment. */
export type ServiceLine = {
  serviceId: string
  description: string
  quantity: number
  unitPriceCents: number
  taxable: boolean
  durationMin: number
}

declare module '../../core/contract' {
  interface Channels {
    'services.list': { input: { archived: boolean }; output: Service[] }
    'services.get': { input: { id: string }; output: Service }
    'services.save': { input: ServiceInput; output: Service }
    'services.archive': { input: { id: string; archived: boolean }; output: Service }
    'services.line': { input: { serviceId: string; sizeId: string | null }; output: ServiceLine }
    'packages.list': { input: { archived: boolean }; output: Package[] }
    'packages.get': { input: { id: string }; output: Package }
    'packages.save': { input: PackageInput; output: Package }
    'packages.archive': { input: { id: string; archived: boolean }; output: Package }
    'packages.lines': { input: { packageId: string; sizeId: string | null }; output: ServiceLine[] }
  }
}

const archive = z.object({ id, archived: z.boolean() })
const list = z.object({ archived: z.boolean() })

export const servicesInputs: Inputs<
  | 'services.list'
  | 'services.get'
  | 'services.save'
  | 'services.archive'
  | 'services.line'
  | 'packages.list'
  | 'packages.get'
  | 'packages.save'
  | 'packages.archive'
  | 'packages.lines'
> = {
  'services.list': list,
  'services.get': z.object({ id }),
  'services.save': ServiceInput,
  'services.archive': archive,
  'services.line': z.object({ serviceId: id, sizeId: id.nullable() }),
  'packages.list': list,
  'packages.get': z.object({ id }),
  'packages.save': PackageInput,
  'packages.archive': archive,
  'packages.lines': z.object({ packageId: id, sizeId: id.nullable() }),
}
