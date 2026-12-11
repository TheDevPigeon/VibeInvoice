import { UserError } from '../../core/errors'
import { t } from '../../core/texts/fr'
import { tx, type Db } from '../../main/db/client'
import * as repo from '../../main/db/services/repo'
import type { Package, PackageInput, Service, ServiceInput, ServiceLine } from './contract'

/** Public API of the Services module: catalogue, price for a vehicle size, package prefill. */
export function createServicesService(db: Db) {
  const toService = (r: repo.ServiceRow): Service => ({
    id: r.id,
    name: r.name,
    description: r.description,
    category: r.category,
    durationMin: r.durationMin,
    basePriceCents: r.basePriceCents,
    taxable: r.taxable,
    isAddon: r.isAddon,
    prices: repo.pricesOf(db, r.id),
    archivedAt: r.archivedAt,
  })
  const toPackage = (r: repo.PackageRow): Package => ({
    id: r.id,
    name: r.name,
    description: r.description,
    items: r.items,
    archivedAt: r.archivedAt,
  })
  const serviceRow = (id: string) => {
    const row = repo.getService(db, id)
    if (!row) throw new UserError(t.services.notFound)
    return row
  }
  const packageRow = (id: string) => {
    const row = repo.getPackage(db, id)
    if (!row) throw new UserError(t.services.packageNotFound)
    return row
  }

  /** Price for a vehicle size: the size's own price if set, else the base price. */
  const priceFor = (serviceId: string, sizeId: string | null): number =>
    (sizeId ? repo.pricesOf(db, serviceId)[sizeId] : undefined) ?? serviceRow(serviceId).basePriceCents

  const lineFor = (serviceId: string, sizeId: string | null, quantity = 1): ServiceLine => {
    const s = serviceRow(serviceId)
    return {
      serviceId,
      description: s.name,
      quantity,
      unitPriceCents: priceFor(serviceId, sizeId),
      taxable: s.taxable,
      durationMin: s.durationMin,
    }
  }

  return {
    list: (archived: boolean) => repo.listServices(db, archived).map(toService),
    get: (id: string) => toService(serviceRow(id)),

    save(input: ServiceInput): Service {
      return tx(db, () => {
        const { prices, ...row } = input
        repo.upsertService(db, row)
        repo.setPrices(db, input.id, prices)
        return toService(serviceRow(input.id))
      })
    },

    archive(id: string, archived: boolean): Service {
      return tx(db, () => {
        serviceRow(id)
        repo.setServiceArchived(db, id, archived)
        return toService(serviceRow(id))
      })
    },

    priceFor,
    lineFor,

    /** Lines a package prefills, priced for the vehicle's size. Copies: later catalogue edits do not change them. */
    packageLines: (packageId: string, sizeId: string | null): ServiceLine[] =>
      packageRow(packageId).items.map((i) => lineFor(i.serviceId, sizeId, i.quantity)),

    getPackage: (id: string) => toPackage(packageRow(id)),
    listPackages: (archived: boolean) => repo.listPackages(db, archived).map(toPackage),

    savePackage(input: PackageInput): Package {
      return tx(db, () => {
        for (const item of input.items) serviceRow(item.serviceId)
        repo.upsertPackage(db, input)
        return toPackage(packageRow(input.id))
      })
    },

    archivePackage(id: string, archived: boolean): Package {
      return tx(db, () => {
        packageRow(id)
        repo.setPackageArchived(db, id, archived)
        return toPackage(packageRow(id))
      })
    },
  }
}
export type ServicesService = ReturnType<typeof createServicesService>
