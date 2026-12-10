import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { base, metadata } from '../columns'

export const customers = sqliteTable(
  'customers',
  {
    ...base,
    name: text('name').notNull(),
    companyName: text('company_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    address: text('address').notNull(),
    notes: text('notes').notNull(),
    /** Lowercase, accents removed: what the search matches against. */
    searchText: text('search_text').notNull(),
    metadata,
  },
  (t) => [index('customers_search').on(t.searchText)],
)

/** Editable list (compacte, berline, VUS, camion…). "Remove" = archive: vehicles and prices keep working. */
export const vehicleSizes = sqliteTable('vehicle_sizes', {
  ...base,
  name: text('name').notNull(),
  position: integer('position').notNull(),
})

export const vehicles = sqliteTable(
  'vehicles',
  {
    ...base,
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id),
    make: text('make').notNull(),
    model: text('model').notNull(),
    year: integer('year'),
    color: text('color').notNull(),
    plate: text('plate').notNull(),
    vin: text('vin').notNull(),
    sizeId: text('size_id')
      .notNull()
      .references(() => vehicleSizes.id),
    conditionNotes: text('condition_notes').notNull(),
    searchText: text('search_text').notNull(),
    metadata,
  },
  (t) => [index('vehicles_customer').on(t.customerId), index('vehicles_search').on(t.searchText)],
)

export const vehicleTreatments = sqliteTable(
  'vehicle_treatments',
  {
    ...base,
    vehicleId: text('vehicle_id')
      .notNull()
      .references(() => vehicles.id),
    /** Set once appointments exist (step h). */
    appointmentId: text('appointment_id'),
    product: text('product').notNull(),
    appliedOn: text('applied_on').notNull(),
    warrantyMonths: integer('warranty_months'),
    nextMaintenanceOn: text('next_maintenance_on'),
    notes: text('notes').notNull(),
  },
  (t) => [index('vehicle_treatments_vehicle').on(t.vehicleId)],
)
