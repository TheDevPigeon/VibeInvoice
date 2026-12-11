import type { Bus } from '../../core/bus'
import { UserError } from '../../core/errors'
import { t } from '../../core/texts/fr'
import { tx, type Db } from '../../main/db/client'
import * as repo from '../../main/db/payments/repo'
import { formatCents } from '../../shared/money'
import type { Document } from '../invoicing/contract'
import type { InvoicingService } from '../invoicing/service'
import type { Payment, PaymentInput } from './contract'

const p = t.payments

/** Public API of the Paiements module. Invoices are read and updated only through the invoicing service. */
export function createPaymentsService(db: Db, bus: Bus, invoicing: InvoicingService) {
  // A deposit taken on a quote follows the invoice it becomes…
  bus.on('InvoiceCreated', ({ id, quoteId }) => {
    if (quoteId) repo.linkQuoteDeposits(db, quoteId, id)
  })
  // …and counts as paid when that invoice is finalized (same transaction: all or nothing).
  bus.on('InvoiceSent', ({ id }) => {
    const deposits = repo.totalForInvoice(db, id)
    if (deposits === 0) return
    const invoice = invoicing.get(id)
    if (deposits > invoice.totalCents - invoice.creditedCents)
      throw new UserError(p.depositsOverTotal(formatCents(deposits)))
    invoicing.addPaid(id, deposits)
  })

  const toPayment = (r: repo.PaymentRow, doc: (id: string) => Document): Payment => {
    const documentId = r.creditNoteId ?? r.quoteId ?? r.invoiceId ?? ''
    const d = doc(documentId)
    return {
      id: r.id,
      kind: r.creditNoteId ? 'refund' : r.quoteId ? 'deposit' : 'payment',
      documentId,
      documentLabel: `${t.documents.kinds[d.kind]} ${d.number ?? t.documents.draftNumber}`,
      invoiceId: r.invoiceId,
      customerId: d.customerId,
      customerName: d.customerName,
      receivedOn: r.receivedOn,
      amountCents: r.amountCents,
      method: r.method,
      reference: r.reference,
      note: r.note,
    }
  }
  /** Each document read once per call. */
  const documents = () => {
    const cache = new Map<string, Document>()
    return (id: string) => {
      const cached = cache.get(id)
      if (cached) return cached
      const d = invoicing.get(id)
      cache.set(id, d)
      return d
    }
  }

  return {
    list(documentId: string | null): Payment[] {
      const rows = documentId ? repo.paymentsOf(db, documentId) : repo.listPayments(db)
      const doc = documents()
      return rows.map((r) => toPayment(r, doc))
    },

    /** Records a payment, a deposit or a refund. Same id twice (double click) = recorded once. */
    record(input: PaymentInput): Payment {
      return tx(db, () => {
        const existing = repo.getPayment(db, input.id)
        if (existing) return toPayment(existing, documents())
        const doc = invoicing.get(input.documentId)
        const row = {
          id: input.id,
          receivedOn: input.receivedOn,
          method: input.method,
          reference: input.reference,
          note: input.note,
        }
        const amount = input.amountCents
        let saved: repo.PaymentRow

        if (doc.kind === 'invoice') {
          invoicing.addPaid(doc.id, amount)
          saved = repo.insertPayment(db, {
            ...row,
            invoiceId: doc.id,
            quoteId: null,
            creditNoteId: null,
            amountCents: amount,
          })
          bus.emit('payments', 'PaymentReceived', { id: input.id, documentId: doc.id, amountCents: amount })
        } else if (doc.kind === 'quote') {
          if (doc.status === 'draft' || doc.status === 'declined') throw new UserError(p.depositTarget)
          if (doc.related.some((r) => r.kind === 'invoice')) throw new UserError(p.depositConverted)
          const left = doc.totalCents - repo.totalForQuote(db, doc.id)
          if (amount > left) throw new UserError(p.depositOverTotal(formatCents(left)))
          saved = repo.insertPayment(db, {
            ...row,
            invoiceId: null,
            quoteId: doc.id,
            creditNoteId: null,
            amountCents: amount,
          })
          bus.emit('payments', 'PaymentReceived', { id: input.id, documentId: doc.id, amountCents: amount })
        } else {
          if (doc.status === 'draft' || !doc.creditedInvoiceId) throw new UserError(p.refundTarget)
          const left = doc.totalCents + repo.totalForCreditNote(db, doc.id) // refunds are stored negative
          if (amount > left) throw new UserError(p.refundOverCredit(formatCents(left)))
          invoicing.addPaid(doc.creditedInvoiceId, -amount)
          saved = repo.insertPayment(db, {
            ...row,
            invoiceId: doc.creditedInvoiceId,
            quoteId: null,
            creditNoteId: doc.id,
            amountCents: -amount,
          })
          bus.emit('payments', 'PaymentRefunded', { id: input.id, documentId: doc.id, amountCents: amount })
        }
        return toPayment(saved, documents())
      })
    },
  }
}
export type PaymentsService = ReturnType<typeof createPaymentsService>
