import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import { appointments } from '../appointments/schema'
import { base, metadata } from '../columns'
import { invoices } from '../invoicing/schema'

export const PAYMENT_METHODS = ['cash', 'interac', 'card', 'transfer', 'cheque'] as const

/**
 * Money received (amount > 0) or refunded (amount < 0). A deposit is taken on a quote (`quoteId`) and linked to
 * the invoice the quote becomes (same for an appointment, `appointmentId`); a refund goes with a credit note (`creditNoteId`).
 */
export const payments = sqliteTable(
  'payments',
  {
    ...base,
    invoiceId: text('invoice_id').references(() => invoices.id),
    quoteId: text('quote_id').references(() => invoices.id),
    creditNoteId: text('credit_note_id').references(() => invoices.id),
    appointmentId: text('appointment_id').references(() => appointments.id),
    receivedOn: text('received_on').notNull(),
    amountCents: integer('amount_cents').notNull(),
    method: text('method', { enum: PAYMENT_METHODS }).notNull(),
    reference: text('reference').notNull(),
    note: text('note').notNull(),
    metadata,
  },
  (t) => [
    index('payments_invoice').on(t.invoiceId),
    index('payments_quote').on(t.quoteId),
    index('payments_credit_note').on(t.creditNoteId),
    index('payments_appointment').on(t.appointmentId),
    index('payments_received').on(t.receivedOn),
  ],
)
