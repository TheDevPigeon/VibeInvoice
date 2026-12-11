import { and, asc, eq, gte, isNull, lt } from 'drizzle-orm'
import type { Db } from '../client'
import { appointments, appointmentServices } from './schema'

export type AppointmentRow = typeof appointments.$inferSelect
export type AppointmentServiceRow = typeof appointmentServices.$inferSelect
export type NewService = Omit<
  AppointmentServiceRow,
  'id' | 'appointmentId' | 'position' | 'createdAt' | 'updatedAt' | 'archivedAt'
>

const now = () => new Date().toISOString()

export const getAppointment = (db: Db, id: string) =>
  db.select().from(appointments).where(eq(appointments.id, id)).get()

// Inserts use the id chosen by the UI: a double click inserts nothing the second time.
export function upsertAppointment(
  db: Db,
  row: Omit<AppointmentRow, 'createdAt' | 'updatedAt' | 'archivedAt' | 'metadata' | 'invoiceId'>,
) {
  const t = now()
  db.insert(appointments)
    .values({ ...row, createdAt: t, updatedAt: t })
    .onConflictDoUpdate({ target: appointments.id, set: { ...row, updatedAt: t } })
    .run()
}

export function setAppointment(
  db: Db,
  id: string,
  fields: Partial<Pick<AppointmentRow, 'status' | 'invoiceId'>>,
) {
  db.update(appointments)
    .set({ ...fields, updatedAt: now() })
    .where(eq(appointments.id, id))
    .run()
}

export const servicesOf = (db: Db, appointmentId: string) =>
  db
    .select()
    .from(appointmentServices)
    .where(and(eq(appointmentServices.appointmentId, appointmentId), isNull(appointmentServices.archivedAt)))
    .orderBy(asc(appointmentServices.position))
    .all()

/** Old lines are archived, never deleted. */
export function replaceServices(db: Db, appointmentId: string, lines: NewService[]) {
  const t = now()
  db.update(appointmentServices)
    .set({ archivedAt: t, updatedAt: t })
    .where(and(eq(appointmentServices.appointmentId, appointmentId), isNull(appointmentServices.archivedAt)))
    .run()
  lines.forEach((l, position) =>
    db
      .insert(appointmentServices)
      .values({ ...l, id: crypto.randomUUID(), appointmentId, position, createdAt: t, updatedAt: t })
      .run(),
  )
}

/** Appointments starting in [from, to) (ISO UTC), all of a vehicle, or all done without an invoice; oldest first. */
export const listAppointments = (
  db: Db,
  f: { from?: string; to?: string; vehicleId?: string; uninvoiced?: boolean },
) =>
  db
    .select()
    .from(appointments)
    .where(
      and(
        isNull(appointments.archivedAt),
        f.from ? gte(appointments.startsAt, f.from) : undefined,
        f.to ? lt(appointments.startsAt, f.to) : undefined,
        f.vehicleId ? eq(appointments.vehicleId, f.vehicleId) : undefined,
        f.uninvoiced ? and(eq(appointments.status, 'done'), isNull(appointments.invoiceId)) : undefined,
      ),
    )
    .orderBy(asc(appointments.startsAt))
    .all()
