import { z } from 'zod'
import type { Inputs } from '../../core/contract'
import type { BillingSnapshot, TaxSnapshot } from '../../main/db/invoicing/schema'
import type { TaxRates } from '../../shared/tax'

const id = z.uuid()
const text = (max: number) => z.string().trim().max(max)

export const LineInput = z
  .object({
    serviceId: id.nullable(),
    description: text(1000).min(1, 'Indique la description de chaque ligne.'),
    quantity: z.number().int().min(1).max(9999),
    unitPriceCents: z.number().int().min(0).max(100_000_000),
    discountType: z.enum(['amount', 'percent']).nullable(),
    /** Cents for 'amount', thousandths of a percent for 'percent' (10 % = 10000). */
    discountValue: z.number().int().min(0),
    taxable: z.boolean(),
  })
  .refine((l) => l.discountType !== 'percent' || l.discountValue <= 100_000, {
    message: 'Le rabais ne peut pas dépasser 100 %.',
  })
  .refine((l) => l.discountType !== 'amount' || l.discountValue <= l.quantity * l.unitPriceCents, {
    message: 'Le rabais ne peut pas dépasser le montant de la ligne.',
  })
export type LineInput = z.input<typeof LineInput>

export const KINDS = ['quote', 'invoice', 'credit_note'] as const
export type Kind = (typeof KINDS)[number]
export const STATUSES = [
  'draft',
  'sent',
  'accepted',
  'declined',
  'partially_paid',
  'paid',
  'cancelled',
] as const
export type Status = (typeof STATUSES)[number]

export const DocumentInput = z.object({
  id,
  kind: z.enum(KINDS),
  customerId: id,
  vehicleId: id.nullable(),
  notes: text(5000),
  lines: z.array(LineInput).max(200),
})
export type DocumentInput = z.input<typeof DocumentInput>

export type Line = z.output<typeof LineInput> & { lineTotalCents: number }
export type Reminder = 'before' | 'due' | 'late'
export type DocumentSummary = {
  id: string
  kind: Kind
  status: Status
  number: string | null
  customerId: string
  customerName: string
  issuedOn: string | null
  dueOn: string | null
  totalCents: number
  tpsCents: number
  tvqCents: number
  paidCents: number
  /** Invoices: total − paid − credited. */
  balanceCents: number
  creditedCents: number
  overdue: boolean
  /** Invoice to follow up: before the due date, on it, or 7+ days late. */
  reminder: Reminder | null
  createdAt: string
  archivedAt: string | null
}
export type Document = DocumentSummary & {
  vehicleId: string | null
  quoteId: string | null
  creditedInvoiceId: string | null
  subtotalCents: number
  discountCents: number
  taxableBaseCents: number
  notes: string
  lines: Line[]
  taxSnapshot: TaxSnapshot
  billingSnapshot: BillingSnapshot | null
  /** Draft only: rates the totals are previewed with ('missing' = registered but a rate is not entered). */
  draftRates: TaxRates | 'missing'
  /** Quote: the invoice it was converted to. Invoice: its credit notes. */
  related: { id: string; kind: Kind; number: string | null; status: Status }[]
}
export type DocumentHit = { kind: 'document'; id: string; title: string; detail: string }

declare module '../../core/contract' {
  interface Channels {
    'documents.list': {
      input: {
        kind: Kind | null
        status: Status | 'overdue' | null
        customerId: string | null
        archived: boolean
      }
      output: DocumentSummary[]
    }
    'documents.get': { input: { id: string }; output: Document }
    'documents.save': { input: DocumentInput; output: Document }
    'documents.finalize': { input: { id: string }; output: Document }
    'documents.archive': { input: { id: string; archived: boolean }; output: Document }
    'documents.quoteStatus': { input: { id: string; status: 'accepted' | 'declined' }; output: Document }
    'documents.convert': { input: { id: string; invoiceId: string }; output: Document }
    'documents.creditNote': { input: { invoiceId: string; id: string }; output: Document }
    'documents.taxRates': { input: undefined; output: TaxRates | 'missing' }
    'documents.pdf': { input: { id: string }; output: string | null }
    'documents.send': { input: { id: string }; output: string | null }
    'documents.search': { input: { q: string }; output: DocumentHit[] }
  }
}

const idOnly = z.object({ id })
export const invoicingInputs: Inputs<
  | 'documents.list'
  | 'documents.get'
  | 'documents.save'
  | 'documents.finalize'
  | 'documents.archive'
  | 'documents.quoteStatus'
  | 'documents.convert'
  | 'documents.creditNote'
  | 'documents.taxRates'
  | 'documents.pdf'
  | 'documents.send'
  | 'documents.search'
> = {
  'documents.list': z.object({
    kind: z.enum(KINDS).nullable(),
    status: z.enum([...STATUSES, 'overdue']).nullable(),
    customerId: id.nullable(),
    archived: z.boolean(),
  }),
  'documents.get': idOnly,
  'documents.save': DocumentInput,
  'documents.finalize': idOnly,
  'documents.archive': z.object({ id, archived: z.boolean() }),
  'documents.quoteStatus': z.object({ id, status: z.enum(['accepted', 'declined']) }),
  'documents.convert': z.object({ id, invoiceId: id }),
  'documents.creditNote': z.object({ invoiceId: id, id }),
  'documents.taxRates': z.undefined(),
  'documents.pdf': idOnly,
  'documents.send': idOnly,
  'documents.search': z.object({ q: z.string().max(100) }),
}
