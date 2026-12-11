import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import { base, metadata } from '../columns'
import { customers, vehicles } from '../customers/schema'

export const DOCUMENT_KINDS = ['quote', 'invoice', 'credit_note'] as const
export const DOCUMENT_STATUSES = [
  'draft',
  'sent',
  'accepted',
  'declined',
  'partially_paid',
  'paid',
  'cancelled',
] as const

/** Frozen at finalization: what the PDF shows, whatever changes later. */
export type BillingSnapshot = {
  company: { name: string; address: string; phone: string; email: string; logo: string }
  customer: { name: string; companyName: string; address: string; email: string; phone: string }
  vehicle: { label: string; plate: string; vin: string } | null
}
/** null = no tax on this document (not registered, or issued before the effective date). */
export type TaxSnapshot = {
  tps: { rate: number; number: string }
  tvq: { rate: number; number: string }
} | null

/**
 * Quotes, invoices and credit notes (`kind`). Once finalized (status ≠ draft) a document is immutable:
 * a trigger in migration 0003 refuses any change except status, paid/credited amounts and archiving.
 */
export const invoices = sqliteTable(
  'invoices',
  {
    ...base,
    kind: text('kind', { enum: DOCUMENT_KINDS }).notNull(),
    status: text('status', { enum: DOCUMENT_STATUSES }).notNull(),
    /** Assigned at finalization: MAX + 1 for the kind and year, so no gap. */
    numberYear: integer('number_year'),
    numberSeq: integer('number_seq'),
    number: text('number'),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id),
    vehicleId: text('vehicle_id').references(() => vehicles.id),
    /** Invoice converted from this quote. */
    quoteId: text('quote_id'),
    /** Credit note: the invoice it credits. */
    creditedInvoiceId: text('credited_invoice_id'),
    issuedOn: text('issued_on'),
    dueOn: text('due_on'),
    subtotalCents: integer('subtotal_cents').notNull(),
    discountCents: integer('discount_cents').notNull(),
    taxableBaseCents: integer('taxable_base_cents').notNull(),
    tpsCents: integer('tps_cents').notNull(),
    tvqCents: integer('tvq_cents').notNull(),
    totalCents: integer('total_cents').notNull(),
    paidCents: integer('paid_cents').notNull().default(0),
    creditedCents: integer('credited_cents').notNull().default(0),
    taxSnapshot: text('tax_snapshot', { mode: 'json' }).$type<TaxSnapshot>(),
    billingSnapshot: text('billing_snapshot', { mode: 'json' }).$type<BillingSnapshot>(),
    notes: text('notes').notNull(),
    metadata,
  },
  (t) => [
    uniqueIndex('invoices_number').on(t.kind, t.numberYear, t.numberSeq),
    index('invoices_customer').on(t.customerId),
    index('invoices_status').on(t.kind, t.status),
  ],
)

/** Lines of a document. Editing a draft archives its old lines and writes new ones (never DELETE). */
export const invoiceLines = sqliteTable(
  'invoice_lines',
  {
    ...base,
    invoiceId: text('invoice_id')
      .notNull()
      .references(() => invoices.id),
    position: integer('position').notNull(),
    serviceId: text('service_id'),
    description: text('description').notNull(),
    quantity: integer('quantity').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    discountType: text('discount_type', { enum: ['amount', 'percent'] }),
    discountValue: integer('discount_value').notNull(),
    taxable: integer('taxable', { mode: 'boolean' }).notNull(),
    lineTotalCents: integer('line_total_cents').notNull(),
  },
  (t) => [index('invoice_lines_invoice').on(t.invoiceId)],
)
