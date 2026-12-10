import { text } from 'drizzle-orm/sqlite-core'

/** Every table: UUID id, ISO UTC timestamps, soft delete. */
export const base = {
  id: text('id').primaryKey(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
  archivedAt: text('archived_at'),
}
/** Reserved for future extensions and custom fields. */
export const metadata = text('metadata', { mode: 'json' })
  .$type<Record<string, unknown>>()
  .notNull()
  .default({})
