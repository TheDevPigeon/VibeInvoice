import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { base } from '../columns'
import { attachments } from '../core/schema'
import { PAYMENT_METHODS } from '../payments/schema'

/** Editable list, prefilled by migration 0006. Removing one archives it: its expenses keep it. */
export const expenseCategories = sqliteTable('expense_categories', {
  ...base,
  name: text('name').notNull(),
  position: integer('position').notNull(),
})

/** Money spent, taxes included. TPS/TVQ detail only when registered for taxes. */
export const expenses = sqliteTable(
  'expenses',
  {
    ...base,
    spentOn: text('spent_on').notNull(),
    vendor: text('vendor').notNull(),
    categoryId: text('category_id')
      .notNull()
      .references(() => expenseCategories.id),
    totalCents: integer('total_cents').notNull(),
    tpsCents: integer('tps_cents'),
    tvqCents: integer('tvq_cents'),
    method: text('method', { enum: PAYMENT_METHODS }).notNull(),
    receiptAttachmentId: text('receipt_attachment_id').references(() => attachments.id),
    note: text('note').notNull(),
  },
  (t) => [index('expenses_spent').on(t.spentOn)],
)
