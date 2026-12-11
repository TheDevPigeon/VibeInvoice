import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { base } from '../columns'
import { vehicleSizes } from '../customers/schema'

export const services = sqliteTable('services', {
  ...base,
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  durationMin: integer('duration_min').notNull(),
  basePriceCents: integer('base_price_cents').notNull(),
  taxable: integer('taxable', { mode: 'boolean' }).notNull(),
  /** Supplement (option added to another service). */
  isAddon: integer('is_addon', { mode: 'boolean' }).notNull(),
})

/** Optional price for one vehicle size; archived = removed. No active row → base price. */
export const servicePrices = sqliteTable(
  'service_prices',
  {
    ...base,
    serviceId: text('service_id')
      .notNull()
      .references(() => services.id),
    sizeId: text('size_id')
      .notNull()
      .references(() => vehicleSizes.id),
    priceCents: integer('price_cents').notNull(),
  },
  (t) => [
    uniqueIndex('service_prices_service_size').on(t.serviceId, t.sizeId),
    index('service_prices_service').on(t.serviceId),
  ],
)

/** A package lists services; documents copy its lines, so editing a package never changes a document. */
export const packages = sqliteTable('packages', {
  ...base,
  name: text('name').notNull(),
  description: text('description').notNull(),
  items: text('items', { mode: 'json' }).$type<{ serviceId: string; quantity: number }[]>().notNull(),
})
