import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { base, metadata } from '../columns'
import { customers, vehicles } from '../customers/schema'
import { invoices } from '../invoicing/schema'

export const APPOINTMENT_STATUSES = ['planned', 'in_progress', 'done', 'cancelled', 'no_show'] as const

/** `startsAt` is an ISO UTC instant: shown in Montréal time, so DST changes never move an appointment. */
export const appointments = sqliteTable(
  'appointments',
  {
    ...base,
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id),
    vehicleId: text('vehicle_id').references(() => vehicles.id),
    startsAt: text('starts_at').notNull(),
    durationMin: integer('duration_min').notNull(),
    status: text('status', { enum: APPOINTMENT_STATUSES }).notNull(),
    notes: text('notes').notNull(),
    invoiceId: text('invoice_id').references(() => invoices.id),
    metadata,
  },
  (t) => [index('appointments_starts').on(t.startsAt), index('appointments_vehicle').on(t.vehicleId)],
)

/** Services planned for an appointment, copied from the catalogue (prices of that day). */
export const appointmentServices = sqliteTable(
  'appointment_services',
  {
    ...base,
    appointmentId: text('appointment_id')
      .notNull()
      .references(() => appointments.id),
    position: integer('position').notNull(),
    serviceId: text('service_id'),
    description: text('description').notNull(),
    quantity: integer('quantity').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    durationMin: integer('duration_min').notNull(),
    taxable: integer('taxable', { mode: 'boolean' }).notNull(),
  },
  (t) => [index('appointment_services_appointment').on(t.appointmentId)],
)
