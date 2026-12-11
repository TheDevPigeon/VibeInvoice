import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { base } from '../columns'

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

/** Files copied into the data folder, named by the SHA-256 of their content, never modified. */
export const attachments = sqliteTable('attachments', {
  ...base,
  sha256: text('sha256').notNull(),
  relativePath: text('relative_path').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  originalName: text('original_name').notNull(),
  ownerType: text('owner_type', { enum: ['vehicle', 'appointment', 'expense', 'company'] }).notNull(),
  ownerId: text('owner_id').notNull(),
  label: text('label', { enum: ['before', 'after', 'receipt', 'logo'] }),
})
