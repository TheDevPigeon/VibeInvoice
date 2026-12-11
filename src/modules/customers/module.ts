import type { ModuleDecl } from '../../core/registry'
import { t } from '../../core/texts/fr'

declare module '../../core/bus' {
  interface DomainEvents {
    CustomerCreated: { id: string }
    CustomerUpdated: { id: string }
    CustomerArchived: { id: string; archived: boolean }
    CustomerAnonymized: { id: string }
    VehicleCreated: { id: string; customerId: string }
    VehicleUpdated: { id: string }
    VehicleArchived: { id: string; archived: boolean }
    AttachmentAdded: { id: string; ownerType: string; ownerId: string }
  }
}

export const customersModule: ModuleDecl = {
  id: 'customers',
  menu: { label: t.nav.customers, path: 'customers', order: 30 },
  emits: [
    'CustomerCreated',
    'CustomerUpdated',
    'CustomerArchived',
    'CustomerAnonymized',
    'VehicleCreated',
    'VehicleUpdated',
    'VehicleArchived',
    'AttachmentAdded',
  ],
  listens: [],
  jobs: [],
}
