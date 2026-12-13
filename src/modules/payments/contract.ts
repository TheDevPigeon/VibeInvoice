import { z } from 'zod'
import type { Inputs } from '../../core/contract'

const id = z.uuid()
const text = (max: number) => z.string().trim().max(max)

export const PAYMENT_METHODS = ['cash', 'interac', 'card', 'transfer', 'cheque'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

/**
 * What the document is decides the kind: an invoice → payment, a quote or an appointment → deposit,
 * a credit note → refund.
 * The amount is always typed positive.
 */
export const PaymentInput = z.object({
  id,
  documentId: id,
  receivedOn: z.iso.date(),
  amountCents: z
    .number()
    .int()
    .min(1, 'Montant invalide : indique un montant plus grand que 0.')
    .max(100_000_000),
  method: z.enum(PAYMENT_METHODS),
  reference: text(100),
  note: text(1000),
})
export type PaymentInput = z.input<typeof PaymentInput>

export type Payment = {
  id: string
  kind: 'payment' | 'deposit' | 'refund'
  /** The document it was recorded on (invoice, quote, credit note) or the appointment (deposit). */
  documentId: string
  /** Hash path of that document or appointment. */
  documentPath: string
  documentLabel: string
  invoiceId: string | null
  customerId: string
  customerName: string
  receivedOn: string
  /** Negative for a refund. */
  amountCents: number
  method: PaymentMethod
  reference: string
  note: string
}

declare module '../../core/contract' {
  interface Channels {
    'payments.list': { input: { documentId: string | null }; output: Payment[] }
    'payments.record': { input: PaymentInput; output: Payment }
    'payments.cancel': { input: { id: string }; output: null }
  }
}

export const paymentsInputs: Inputs<'payments.list' | 'payments.record' | 'payments.cancel'> = {
  'payments.list': z.object({ documentId: id.nullable() }),
  'payments.record': PaymentInput,
  'payments.cancel': z.object({ id }),
}
