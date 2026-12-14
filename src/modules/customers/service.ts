import type { Bus } from '../../core/bus'
import { UserError } from '../../core/errors'
import { t } from '../../core/texts/fr'
import { tx, type Db } from '../../main/db/client'
import { archiveAttachment, attachmentsOf, insertAttachment } from '../../main/db/core/repo'
import * as repo from '../../main/db/customers/repo'
import type { StoredFile } from '../../main/files/attachments'
import { attachmentUrl } from '../../shared/attachmentUrl'
import { normalize, searchText } from '../../shared/text'
import { customerLabel, vehicleLabel } from './contract'
import type {
  Customer,
  CustomerInput,
  Photo,
  SearchHit,
  Size,
  Treatment,
  TreatmentInput,
  Vehicle,
  VehicleInput,
} from './contract'

const PAGE_SIZE = 25

const toCustomer = (r: repo.CustomerRow): Customer => ({
  id: r.id,
  name: r.name,
  companyName: r.companyName,
  email: r.email,
  phone: r.phone,
  address: r.address,
  notes: r.notes,
  archivedAt: r.archivedAt,
})
const toTreatment = (r: repo.TreatmentRow): Treatment => ({
  id: r.id,
  vehicleId: r.vehicleId,
  product: r.product,
  appliedOn: r.appliedOn,
  warrantyMonths: r.warrantyMonths,
  nextMaintenanceOn: r.nextMaintenanceOn,
  notes: r.notes,
})

/** Public API of the Clients module. Other modules use this, never the tables. */
export function createCustomersService(db: Db, bus: Bus) {
  const sizeName = (id: string) => repo.getSize(db, id)?.name ?? ''
  const toVehicle = (r: repo.VehicleRow): Vehicle => ({
    id: r.id,
    customerId: r.customerId,
    make: r.make,
    model: r.model,
    year: r.year,
    color: r.color,
    plate: r.plate,
    vin: r.vin,
    sizeId: r.sizeId,
    conditionNotes: r.conditionNotes,
    archivedAt: r.archivedAt,
    sizeName: sizeName(r.sizeId),
  })
  const customerRow = (id: string) => {
    const row = repo.getCustomer(db, id)
    if (!row) throw new UserError(t.customers.notFound)
    return row
  }
  const vehicleRow = (id: string) => {
    const row = repo.getVehicle(db, id)
    if (!row) throw new UserError(t.vehicles.notFound)
    return row
  }
  const toPhoto = (a: {
    id: string
    relativePath: string
    label: string | null
    originalName: string
    createdAt: string
  }): Photo => ({
    id: a.id,
    url: attachmentUrl(a.relativePath),
    label: a.label === 'before' || a.label === 'after' ? a.label : null,
    originalName: a.originalName,
    createdAt: a.createdAt,
  })

  return {
    search({ q, archived, page }: { q: string; archived: boolean; page: number }) {
      const { rows, total } = repo.searchCustomers(db, normalize(q), archived, PAGE_SIZE, page * PAGE_SIZE)
      return { rows: rows.map(toCustomer), total, pageSize: PAGE_SIZE }
    },

    get(id: string) {
      return { customer: toCustomer(customerRow(id)), vehicles: repo.vehiclesOf(db, id).map(toVehicle) }
    },

    save(input: CustomerInput): Customer {
      const c = { ...input, email: input.email.trim() }
      return tx(db, () => {
        const existed = !!repo.getCustomer(db, c.id)
        repo.upsertCustomer(db, {
          ...c,
          searchText: searchText(c.name, c.companyName, c.email, c.phone),
          metadata: repo.getCustomer(db, c.id)?.metadata ?? {},
        })
        bus.emit('customers', existed ? 'CustomerUpdated' : 'CustomerCreated', { id: c.id })
        return toCustomer(customerRow(c.id))
      })
    },

    archive(id: string, archived: boolean): Customer {
      return tx(db, () => {
        customerRow(id)
        repo.setCustomerArchived(db, id, archived)
        bus.emit('customers', 'CustomerArchived', { id, archived })
        return toCustomer(customerRow(id))
      })
    },

    /** Loi 25, on request: personal information removed for good; invoices keep their frozen copy. */
    anonymize(id: string): Customer {
      return tx(db, () => {
        customerRow(id)
        repo.anonymizeCustomer(db, id, t.customers.anonymized, searchText(t.customers.anonymized))
        bus.emit('customers', 'CustomerAnonymized', { id }) // other modules empty their own notes
        return toCustomer(customerRow(id))
      })
    },

    sizes(): Size[] {
      return repo.listSizes(db).map((s) => ({ id: s.id, name: s.name, archivedAt: s.archivedAt }))
    },

    saveSize(id: string, name: string): Size[] {
      tx(db, () => repo.upsertSize(db, id, name))
      return this.sizes()
    },

    /** "Remove" a size: it is no longer offered; vehicles and prices that use it keep working. */
    archiveSize(id: string, archived: boolean): Size[] {
      tx(db, () => {
        if (!repo.getSize(db, id)) throw new UserError(t.vehicles.sizeNotFound)
        repo.setSizeArchived(db, id, archived)
      })
      return this.sizes()
    },

    getVehicle(id: string) {
      const vehicle = vehicleRow(id)
      return {
        vehicle: toVehicle(vehicle),
        customer: toCustomer(customerRow(vehicle.customerId)),
        treatments: repo.treatmentsOf(db, id).map(toTreatment),
        photos: attachmentsOf(db, 'vehicle', id).map(toPhoto),
      }
    },

    saveVehicle(v: VehicleInput): Vehicle {
      return tx(db, () => {
        customerRow(v.customerId)
        if (!repo.getSize(db, v.sizeId)) throw new UserError(t.vehicles.sizeNotFound)
        const existing = repo.getVehicle(db, v.id)
        if (existing && existing.customerId !== v.customerId) throw new UserError(t.vehicles.notFound)
        repo.upsertVehicle(db, {
          ...v,
          plate: v.plate.toUpperCase(),
          vin: v.vin.toUpperCase(),
          searchText: searchText(v.make, v.model, v.plate, v.vin, v.color),
          metadata: existing?.metadata ?? {},
        })
        if (existing) bus.emit('customers', 'VehicleUpdated', { id: v.id })
        else bus.emit('customers', 'VehicleCreated', { id: v.id, customerId: v.customerId })
        return toVehicle(vehicleRow(v.id))
      })
    },

    archiveVehicle(id: string, archived: boolean): Vehicle {
      return tx(db, () => {
        vehicleRow(id)
        repo.setVehicleArchived(db, id, archived)
        bus.emit('customers', 'VehicleArchived', { id, archived })
        return toVehicle(vehicleRow(id))
      })
    },

    saveTreatment(input: TreatmentInput): Treatment {
      return tx(db, () => {
        vehicleRow(input.vehicleId)
        repo.upsertTreatment(db, { ...input, appointmentId: null })
        return input
      })
    },

    archiveTreatment(id: string) {
      tx(db, () => repo.archiveTreatment(db, id))
      return null
    },

    addPhotos(vehicleId: string, label: 'before' | 'after', files: StoredFile[]): Photo[] {
      return tx(db, () => {
        vehicleRow(vehicleId)
        for (const f of files) {
          const id = crypto.randomUUID()
          insertAttachment(db, { id, ...f, ownerType: 'vehicle', ownerId: vehicleId, label })
          bus.emit('customers', 'AttachmentAdded', { id, ownerType: 'vehicle', ownerId: vehicleId })
        }
        return attachmentsOf(db, 'vehicle', vehicleId).map(toPhoto)
      })
    },

    archivePhoto(id: string) {
      tx(db, () => archiveAttachment(db, id))
      return null
    },

    quickSearch(q: string): SearchHit[] {
      const n = normalize(q)
      if (n.length < 2) return []
      const customers = repo.searchCustomers(db, n, false, 8, 0).rows.map((c): SearchHit => ({
        kind: 'customer',
        id: c.id,
        title: customerLabel(c),
        detail: c.phone || c.email,
      }))
      const vehicles = repo.searchVehicles(db, n, 8).map(({ vehicle: v, customer: c }): SearchHit => ({
        kind: 'vehicle',
        id: v.id,
        title: `${v.plate || t.vehicles.noPlate} — ${vehicleLabel(v)}`,
        detail: customerLabel(c),
      }))
      return [...customers, ...vehicles]
    },
  }
}
export type CustomersService = ReturnType<typeof createCustomersService>
