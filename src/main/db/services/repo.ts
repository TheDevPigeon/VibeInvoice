import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm'
import type { Db } from '../client'
import { packages, servicePrices, services } from './schema'

export type ServiceRow = typeof services.$inferSelect
export type PackageRow = typeof packages.$inferSelect

const now = () => new Date().toISOString()
const archivedFilter = (archived: boolean) => (archived ? isNotNull : isNull)

export function upsertService(db: Db, row: Omit<ServiceRow, 'createdAt' | 'updatedAt' | 'archivedAt'>) {
  const t = now()
  db.insert(services)
    .values({ ...row, createdAt: t, updatedAt: t })
    .onConflictDoUpdate({ target: services.id, set: { ...row, updatedAt: t } })
    .run()
}

export const getService = (db: Db, id: string) => db.select().from(services).where(eq(services.id, id)).get()

export const listServices = (db: Db, archived: boolean) =>
  db
    .select()
    .from(services)
    .where(archivedFilter(archived)(services.archivedAt))
    .orderBy(asc(services.isAddon), asc(services.category), asc(services.name))
    .all()

export function setServiceArchived(db: Db, id: string, archived: boolean) {
  db.update(services)
    .set({ archivedAt: archived ? now() : null, updatedAt: now() })
    .where(eq(services.id, id))
    .run()
}

/** Active size prices, as { sizeId: cents }. */
export function pricesOf(db: Db, serviceId: string): Record<string, number> {
  const rows = db
    .select()
    .from(servicePrices)
    .where(and(eq(servicePrices.serviceId, serviceId), isNull(servicePrices.archivedAt)))
    .all()
  return Object.fromEntries(rows.map((r) => [r.sizeId, r.priceCents]))
}

/** Makes the active prices exactly `prices`: others are archived, never deleted. */
export function setPrices(db: Db, serviceId: string, prices: Record<string, number>) {
  const t = now()
  for (const sizeId of Object.keys(pricesOf(db, serviceId))) {
    if (!(sizeId in prices))
      db.update(servicePrices)
        .set({ archivedAt: t, updatedAt: t })
        .where(and(eq(servicePrices.serviceId, serviceId), eq(servicePrices.sizeId, sizeId)))
        .run()
  }
  for (const [sizeId, priceCents] of Object.entries(prices)) {
    db.insert(servicePrices)
      .values({ id: crypto.randomUUID(), serviceId, sizeId, priceCents, createdAt: t, updatedAt: t })
      .onConflictDoUpdate({
        target: [servicePrices.serviceId, servicePrices.sizeId],
        set: { priceCents, archivedAt: null, updatedAt: t },
      })
      .run()
  }
}

export function upsertPackage(db: Db, row: Omit<PackageRow, 'createdAt' | 'updatedAt' | 'archivedAt'>) {
  const t = now()
  db.insert(packages)
    .values({ ...row, createdAt: t, updatedAt: t })
    .onConflictDoUpdate({ target: packages.id, set: { ...row, updatedAt: t } })
    .run()
}

export const getPackage = (db: Db, id: string) => db.select().from(packages).where(eq(packages.id, id)).get()

export const listPackages = (db: Db, archived: boolean) =>
  db
    .select()
    .from(packages)
    .where(archivedFilter(archived)(packages.archivedAt))
    .orderBy(asc(packages.name))
    .all()

export function setPackageArchived(db: Db, id: string, archived: boolean) {
  db.update(packages)
    .set({ archivedAt: archived ? now() : null, updatedAt: now() })
    .where(eq(packages.id, id))
    .run()
}
