import { and, asc, count, eq, inArray, isNotNull, isNull, max, or, sql, type SQL } from 'drizzle-orm'
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core'
import type { Db } from '../client'
import { attachments } from '../core/schema'
import { customers, vehicles, vehicleSizes, vehicleTreatments } from './schema'

export type CustomerRow = typeof customers.$inferSelect
export type VehicleRow = typeof vehicles.$inferSelect
export type SizeRow = typeof vehicleSizes.$inferSelect
export type TreatmentRow = typeof vehicleTreatments.$inferSelect

const now = () => new Date().toISOString()
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)
const contains = (col: SQLiteColumn, normalized: string): SQL =>
  sql`${col} LIKE ${`%${escapeLike(normalized)}%`} ESCAPE '\\'`
const archivedFilter = (col: SQLiteColumn, archived: boolean) => (archived ? isNotNull(col) : isNull(col))

// Inserts use the id chosen by the UI: a double click inserts nothing the second time.
export function upsertCustomer(db: Db, row: Omit<CustomerRow, 'createdAt' | 'updatedAt' | 'archivedAt'>) {
  const t = now()
  db.insert(customers)
    .values({ ...row, createdAt: t, updatedAt: t })
    .onConflictDoUpdate({ target: customers.id, set: { ...row, updatedAt: t } })
    .run()
}

export const getCustomer = (db: Db, id: string) =>
  db.select().from(customers).where(eq(customers.id, id)).get()

export function setCustomerArchived(db: Db, id: string, archived: boolean) {
  db.update(customers)
    .set({ archivedAt: archived ? now() : null, updatedAt: now() })
    .where(eq(customers.id, id))
    .run()
}

/** Customers whose own fields or one of whose vehicles (plate, model…) match the text. */
export function searchCustomers(
  db: Db,
  normalized: string,
  archived: boolean,
  limit: number,
  offset: number,
) {
  const where = and(
    archivedFilter(customers.archivedAt, archived),
    normalized
      ? or(
          contains(customers.searchText, normalized),
          inArray(
            customers.id,
            db
              .select({ id: vehicles.customerId })
              .from(vehicles)
              .where(contains(vehicles.searchText, normalized)),
          ),
        )
      : undefined,
  )
  const rows = db
    .select()
    .from(customers)
    .where(where)
    .orderBy(asc(customers.searchText))
    .limit(limit)
    .offset(offset)
    .all()
  const total = db.select({ n: count() }).from(customers).where(where).get()?.n ?? 0
  return { rows, total }
}

export function searchVehicles(db: Db, normalized: string, limit: number) {
  return db
    .select({ vehicle: vehicles, customer: customers })
    .from(vehicles)
    .innerJoin(customers, eq(customers.id, vehicles.customerId))
    .where(and(isNull(vehicles.archivedAt), contains(vehicles.searchText, normalized)))
    .orderBy(asc(vehicles.plate))
    .limit(limit)
    .all()
}

export const listSizes = (db: Db) => db.select().from(vehicleSizes).orderBy(asc(vehicleSizes.position)).all()
export const getSize = (db: Db, id: string) =>
  db.select().from(vehicleSizes).where(eq(vehicleSizes.id, id)).get()

export function upsertVehicle(db: Db, row: Omit<VehicleRow, 'createdAt' | 'updatedAt' | 'archivedAt'>) {
  const t = now()
  db.insert(vehicles)
    .values({ ...row, createdAt: t, updatedAt: t })
    .onConflictDoUpdate({ target: vehicles.id, set: { ...row, updatedAt: t } })
    .run()
}

export const getVehicle = (db: Db, id: string) => db.select().from(vehicles).where(eq(vehicles.id, id)).get()

export const vehiclesOf = (db: Db, customerId: string) =>
  db.select().from(vehicles).where(eq(vehicles.customerId, customerId)).orderBy(asc(vehicles.createdAt)).all()

export function setVehicleArchived(db: Db, id: string, archived: boolean) {
  db.update(vehicles)
    .set({ archivedAt: archived ? now() : null, updatedAt: now() })
    .where(eq(vehicles.id, id))
    .run()
}

export function upsertTreatment(db: Db, row: Omit<TreatmentRow, 'createdAt' | 'updatedAt' | 'archivedAt'>) {
  const t = now()
  db.insert(vehicleTreatments)
    .values({ ...row, createdAt: t, updatedAt: t })
    .onConflictDoUpdate({ target: vehicleTreatments.id, set: { ...row, updatedAt: t } })
    .run()
}

export const treatmentsOf = (db: Db, vehicleId: string) =>
  db
    .select()
    .from(vehicleTreatments)
    .where(and(eq(vehicleTreatments.vehicleId, vehicleId), isNull(vehicleTreatments.archivedAt)))
    .orderBy(asc(vehicleTreatments.appliedOn))
    .all()

export function archiveTreatment(db: Db, id: string) {
  db.update(vehicleTreatments)
    .set({ archivedAt: now(), updatedAt: now() })
    .where(eq(vehicleTreatments.id, id))
    .run()
}

/** New sizes go to the end of the list. */
export function upsertSize(db: Db, id: string, name: string) {
  const t = now()
  const position =
    (db
      .select({ p: max(vehicleSizes.position) })
      .from(vehicleSizes)
      .get()?.p ?? 0) + 1
  db.insert(vehicleSizes)
    .values({ id, name, position, createdAt: t, updatedAt: t })
    .onConflictDoUpdate({ target: vehicleSizes.id, set: { name, updatedAt: t } })
    .run()
}

export function setSizeArchived(db: Db, id: string, archived: boolean) {
  db.update(vehicleSizes)
    .set({ archivedAt: archived ? now() : null, updatedAt: now() })
    .where(eq(vehicleSizes.id, id))
    .run()
}

/**
 * Loi 25: removes a customer's personal information, keeps the rows (finalized documents keep their frozen copy).
 * Customer: name replaced, contact and notes emptied, archived. Vehicles: plate, VIN and notes emptied, archived.
 * Treatment notes emptied; photos archived (files are immutable, never rewritten).
 */
export function anonymizeCustomer(db: Db, id: string, name: string, nameSearchText: string) {
  const t = now()
  db.update(customers)
    .set({
      name,
      companyName: '',
      email: '',
      phone: '',
      address: '',
      notes: '',
      searchText: nameSearchText,
      metadata: {},
      archivedAt: sql`coalesce(${customers.archivedAt}, ${t})`,
      updatedAt: t,
    })
    .where(eq(customers.id, id))
    .run()
  const vehicleIds = db
    .select({ id: vehicles.id })
    .from(vehicles)
    .where(eq(vehicles.customerId, id))
    .all()
    .map((v) => v.id)
  if (vehicleIds.length === 0) return
  db.update(vehicles)
    .set({
      plate: '',
      vin: '',
      conditionNotes: '',
      searchText: '',
      metadata: {},
      archivedAt: sql`coalesce(${vehicles.archivedAt}, ${t})`,
      updatedAt: t,
    })
    .where(inArray(vehicles.id, vehicleIds))
    .run()
  db.update(vehicleTreatments)
    .set({ notes: '', updatedAt: t })
    .where(inArray(vehicleTreatments.vehicleId, vehicleIds))
    .run()
  db.update(attachments)
    .set({ archivedAt: sql`coalesce(${attachments.archivedAt}, ${t})`, updatedAt: t })
    .where(and(eq(attachments.ownerType, 'vehicle'), inArray(attachments.ownerId, vehicleIds)))
    .run()
}
