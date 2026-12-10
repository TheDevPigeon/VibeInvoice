import { sqliteTable, text } from 'drizzle-orm/sqlite-core'

/** Key/value settings; the key is the id. Values are JSON validated by core/settings.ts. */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value', { mode: 'json' }).$type<unknown>().notNull(),
  updatedAt: text('updated_at').notNull(),
})

/** Append-only journal of domain events. */
export const eventLog = sqliteTable('event_log', {
  id: text('id').primaryKey(),
  type: text('type').notNull(),
  module: text('module').notNull(),
  payload: text('payload', { mode: 'json' }).$type<unknown>().notNull(),
  occurredAt: text('occurred_at').notNull(),
})
