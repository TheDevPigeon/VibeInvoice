import type { Bus } from '../../core/bus'
import { UserError } from '../../core/errors'
import { t } from '../../core/texts/fr'
import { tx, type Db } from '../../main/db/client'
import { formatDay, todayInMontreal } from '../../shared/dates'
import * as repo from '../../main/db/payments/repo'
import { formatCents } from '../../shared/money'
import type { AppointmentsService } from '../appointments/service'
import type { InvoicingService } from '../invoicing/service'
import type { Payment, PaymentInput } from './contract'

const p = t.payments

/** Public API of the Paiements module. Invoices are read and updated only through the invoicing service. */
export function createPaymentsService(
  db: Db,
  bus: Bus,
  invoicing: InvoicingService,
  appointments: AppointmentsService,
) {
  // A deposit taken on a quote or an appointment follows the invoice made from it…
  bus.on('InvoiceCreated', ({ id, quoteId, appointmentId }) => {
    if (quoteId) repo.linkDeposits(db, { quoteId }, id)
    if (appointmentId) repo.linkDeposits(db, { appointmentId }, id)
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

  type Target = { path: string; label: string; customerId: string; customerName: string }
  const toPayment = (r: repo.PaymentRow, target: (id: string, appointment: boolean) => Target): Payment => {
    const documentId = r.creditNoteId ?? r.quoteId ?? r.appointmentId ?? r.invoiceId ?? ''
    const d = target(documentId, !!r.appointmentId && !r.creditNoteId)
    return {
      id: r.id,
      kind: r.creditNoteId ? 'refund' : r.quoteId || r.appointmentId ? 'deposit' : 'payment',
      documentId,
      documentPath: d.path,
      documentLabel: d.label,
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
  /** Each document or appointment read once per call. */
  const documents = () => {
    const cache = new Map<string, Target>()
    return (id: string, appointment: boolean) => {
      const cached = cache.get(id)
      if (cached) return cached
      let target: Target
      if (appointment) {
        const ap = appointments.get(id)
        const day = formatDay(todayInMontreal(new Date(ap.startsAt)))
        target = { ...ap, path: `appointments/${id}`, label: p.appointmentLabel(day) }
      } else {
        const d = invoicing.get(id)
        const label = `${t.documents.kinds[d.kind]} ${d.number ?? t.documents.draftNumber}`
        target = { ...d, path: `documents/${id}`, label }
      }
      cache.set(id, target)
      return target
    }
  }

  return {
    list(documentId: string | null): Payment[] {
      const rows = documentId ? repo.paymentsOf(db, documentId) : repo.listPayments(db)
      const doc = documents()
      return rows.map((r) => toPayment(r, doc))
    },

    /** Payments received in [from, to) (YYYY-MM-DD), refunds negative. */
    between(from: string, to: string): Payment[] {
      const doc = documents()
      return repo.listPayments(db, { from, to }).map((r) => toPayment(r, doc))
    },

    /** Cancels a payment, deposit or refund entered by mistake: archived (never deleted), it no longer counts. */
    cancel(id: string) {
      tx(db, () => {
        const r = repo.getPayment(db, id)
        if (!r) throw new UserError(p.paymentNotFound)
        if (r.archivedAt) return
        // On an invoice it counts once the invoice is finalized (a deposit waits until then).
        if (r.invoiceId && invoicing.get(r.invoiceId).status !== 'draft')
          invoicing.addPaid(r.invoiceId, -r.amountCents, true)
        repo.archivePayment(db, id)
        bus.emit('payments', 'PaymentCancelled', { id, amountCents: r.amountCents })
      })
    },

    /** Records a payment, a deposit or a refund. Same id twice (double click) = recorded once. */
    record(input: PaymentInput): Payment {
      return tx(db, () => {
        const existing = repo.getPayment(db, input.id)
        if (existing) return toPayment(existing, documents())
        const row = {
          id: input.id,
          receivedOn: input.receivedOn,
          method: input.method,
          reference: input.reference,
          note: input.note,
          appointmentId: null,
        }
        const amount = input.amountCents
        const appointment = appointments.find(input.documentId)
        if (appointment) {
          if (appointment.invoiceId) throw new UserError(p.appointmentInvoiced)
          if (appointment.status !== 'planned' && appointment.status !== 'in_progress')
            throw new UserError(p.appointmentDepositTarget)
          const saved = repo.insertPayment(db, {
            ...row,
            appointmentId: appointment.id,
            invoiceId: null,
            quoteId: null,
            creditNoteId: null,
            amountCents: amount,
          })
          bus.emit('payments', 'PaymentReceived', {
            id: input.id,
            documentId: appointment.id,
            amountCents: amount,
          })
          return toPayment(saved, documents())
        }
        const doc = invoicing.get(input.documentId)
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
