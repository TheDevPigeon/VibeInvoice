import type { Bus } from '../../core/bus'
import { UserError } from '../../core/errors'
import type { Settings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { tx, type Db } from '../../main/db/client'
import { eventsOfType } from '../../main/db/core/repo'
import * as repo from '../../main/db/invoicing/repo'
import type { BillingSnapshot, TaxSnapshot } from '../../main/db/invoicing/schema'
import { addDays, todayInMontreal } from '../../shared/dates'
import { formatCents } from '../../shared/money'
import { documentTotals, lineTotals, ratesOn, type TaxRates } from '../../shared/tax'
import { customerLabel, vehicleLabel } from '../customers/contract'
import type { CustomersService } from '../customers/service'
import type {
  Document,
  DocumentHit,
  DocumentInput,
  DocumentSummary,
  Kind,
  Line,
  Reminder,
  Status,
} from './contract'

const UNPAID: Status[] = ['sent', 'partially_paid']
const NUMBER_PREFIX: Record<Kind, (settingsPrefix: string) => string> = {
  invoice: (p) => p,
  quote: () => 'S-',
  credit_note: () => 'NC-',
}
const snapshotRates = (s: TaxSnapshot): TaxRates => s && { tps: s.tps.rate, tvq: s.tvq.rate }

export type InvoicingDeps = {
  customers: CustomersService
  settings: () => Settings
  /** YYYY-MM-DD in Montréal. Injected so tests can move the clock. */
  today?: () => string
}

/** Public API of the Soumissions et factures module. */
export function createInvoicingService(db: Db, bus: Bus, deps: InvoicingDeps) {
  const today = deps.today ?? (() => todayInMontreal())
  bus.on('CustomerAnonymized', ({ id }) => repo.clearDraftNotes(db, id))

  const documentRow = (id: string) => {
    const row = repo.getDocument(db, id)
    if (!row) throw new UserError(t.documents.notFound)
    return row
  }
  const customerName = (id: string) => customerLabel(deps.customers.get(id).customer)

  const reminderOf = (r: repo.DocumentRow, day: string): Reminder | null => {
    if (r.kind !== 'invoice' || !UNPAID.includes(r.status) || !r.dueOn) return null
    // Never on the issue day itself: « payable à la réception » would otherwise notify at once.
    if (r.issuedOn && day <= r.issuedOn) return null
    if (day >= addDays(r.dueOn, 7)) return 'late'
    if (day >= r.dueOn) return 'due'
    if (day >= addDays(r.dueOn, -3)) return 'before'
    return null
  }

  const toSummary = (r: repo.DocumentRow, name: string): DocumentSummary => ({
    id: r.id,
    kind: r.kind,
    status: r.status,
    number: r.number,
    customerId: r.customerId,
    customerName: r.billingSnapshot ? customerLabel(r.billingSnapshot.customer) : name,
    issuedOn: r.issuedOn,
    dueOn: r.dueOn,
    totalCents: r.totalCents,
    tpsCents: r.tpsCents,
    tvqCents: r.tvqCents,
    paidCents: r.paidCents,
    balanceCents:
      r.kind === 'invoice' && UNPAID.includes(r.status)
        ? Math.max(0, r.totalCents - r.paidCents - r.creditedCents)
        : 0,
    creditedCents: r.creditedCents,
    overdue: r.kind === 'invoice' && UNPAID.includes(r.status) && !!r.dueOn && r.dueOn < today(),
    reminder: reminderOf(r, today()),
    createdAt: r.createdAt,
    archivedAt: r.archivedAt,
  })

  /** Rates a draft is previewed with: a credit note reuses the taxes of the invoice it credits. */
  const draftRates = (r: Pick<repo.DocumentRow, 'kind' | 'creditedInvoiceId'>): TaxRates | 'missing' =>
    r.kind === 'credit_note' && r.creditedInvoiceId
      ? snapshotRates(documentRow(r.creditedInvoiceId).taxSnapshot)
      : ratesOn(deps.settings().tax, today())

  const get = (id: string): Document => {
    const r = documentRow(id)
    const lines: Line[] = repo.linesOf(db, id).map((l) => ({
      serviceId: l.serviceId,
      description: l.description,
      quantity: l.quantity,
      unitPriceCents: l.unitPriceCents,
      discountType: l.discountType,
      discountValue: l.discountValue,
      taxable: l.taxable,
      lineTotalCents: l.lineTotalCents,
    }))
    // Quote → its invoice; invoice → its quote and credit notes; credit note → the invoice it credits.
    const linked = (otherId: string | null | undefined) => (otherId ? [documentRow(otherId)] : [])
    const related =
      r.kind === 'quote'
        ? linked(repo.invoiceFromQuote(db, id)?.id)
        : r.kind === 'invoice'
          ? [...linked(r.quoteId), ...repo.creditNotesOf(db, id)]
          : linked(r.creditedInvoiceId)
    return {
      ...toSummary(r, customerName(r.customerId)),
      vehicleId: r.vehicleId,
      quoteId: r.quoteId,
      creditedInvoiceId: r.creditedInvoiceId,
      subtotalCents: r.subtotalCents,
      discountCents: r.discountCents,
      taxableBaseCents: r.taxableBaseCents,
      notes: r.notes,
      lines,
      taxSnapshot: r.taxSnapshot,
      billingSnapshot: r.billingSnapshot,
      draftRates: r.status === 'draft' ? draftRates(r) : null,
      related: related.map((x) => ({ id: x.id, kind: x.kind, number: x.number, status: x.status })),
    }
  }

  const checkVehicle = (customerId: string, vehicleId: string | null) => {
    if (vehicleId && deps.customers.getVehicle(vehicleId).vehicle.customerId !== customerId)
      throw new UserError(t.documents.vehicleMismatch)
  }

  /** Writes the lines of a draft and its preview totals. */
  const writeDraft = (
    fields: Omit<repo.DraftFields, keyof ReturnType<typeof documentTotals>>,
    lines: Omit<Line, 'lineTotalCents'>[],
    isNew: boolean,
  ) => {
    const rates = draftRates(fields)
    const totals = documentTotals(lines, rates === 'missing' ? null : rates)
    const row = { ...fields, ...totals }
    if (isNew) repo.insertDraft(db, row)
    else if (!repo.updateDraft(db, row)) throw new UserError(t.documents.immutable)
    repo.replaceLines(
      db,
      fields.id,
      lines.map((l) => ({ ...l, lineTotalCents: lineTotals(l).totalCents })),
    )
  }

  const emitCreated = (
    id: string,
    kind: Kind,
    quoteId: string | null,
    appointmentId: string | null = null,
  ) => {
    if (kind === 'invoice') bus.emit('invoicing', 'InvoiceCreated', { id, quoteId, appointmentId })
  }

  return {
    get,

    list(f: {
      kind: Kind | null
      status: Status | 'overdue' | null
      customerId: string | null
      archived: boolean
    }) {
      const names = new Map<string, string>()
      const name = (id: string) => names.get(id) ?? names.set(id, customerName(id)).get(id) ?? ''
      const rows = repo.listDocuments(db, {
        kind: f.status === 'overdue' ? 'invoice' : (f.kind ?? undefined),
        statuses: f.status === 'overdue' ? UNPAID : f.status ? [f.status] : undefined,
        customerId: f.customerId ?? undefined,
        archived: f.archived,
      })
      const summaries = rows.map((r) => toSummary(r, r.billingSnapshot ? '' : name(r.customerId)))
      return f.status === 'overdue' ? summaries.filter((s) => s.overdue) : summaries
    },

    /** Creates or updates a draft. Same id twice (double click) = one document. */
    save(input: DocumentInput, appointmentId: string | null = null): Document {
      return tx(db, () => {
        const existing = repo.getDocument(db, input.id)
        if (existing && existing.status !== 'draft') throw new UserError(t.documents.immutable)
        if (!existing && input.kind === 'credit_note') throw new UserError(t.documents.creditNoteFromInvoice)
        // A credit note stays on the customer and vehicle of the invoice it credits.
        const customerId = existing?.kind === 'credit_note' ? existing.customerId : input.customerId
        const vehicleId = existing?.kind === 'credit_note' ? existing.vehicleId : input.vehicleId
        deps.customers.get(customerId)
        checkVehicle(customerId, vehicleId)
        writeDraft(
          {
            id: input.id,
            kind: existing?.kind ?? input.kind,
            customerId,
            vehicleId,
            quoteId: existing?.quoteId ?? null,
            creditedInvoiceId: existing?.creditedInvoiceId ?? null,
            notes: input.notes,
          },
          input.lines.map((l) => ({ ...l })),
          !existing,
        )
        if (!existing) emitCreated(input.id, input.kind, null, appointmentId)
        return get(input.id)
      })
    },

    /**
     * Draft → final: number (MAX + 1 in this transaction: no gap, even after a crash), issue date, due date,
     * frozen billing and tax snapshots. Immutable afterwards.
     */
    finalize(id: string): Document {
      return tx(db, () => {
        const doc = documentRow(id)
        if (doc.status !== 'draft') throw new UserError(t.documents.immutable)
        const lines = repo.linesOf(db, id)
        if (lines.length === 0) throw new UserError(t.documents.noLines)
        const day = today()
        const settings = deps.settings()

        let taxSnapshot: TaxSnapshot
        const invoice =
          doc.kind === 'credit_note' && doc.creditedInvoiceId ? documentRow(doc.creditedInvoiceId) : null
        if (invoice) taxSnapshot = invoice.taxSnapshot
        else {
          const rates = ratesOn(settings.tax, day)
          if (rates === 'missing') throw new UserError(t.documents.ratesMissing)
          taxSnapshot = rates && {
            tps: { rate: rates.tps, number: settings.tax.tpsNumber },
            tvq: { rate: rates.tvq, number: settings.tax.tvqNumber },
          }
        }
        const totals = documentTotals(lines, snapshotRates(taxSnapshot))
        if (totals.totalCents <= 0) throw new UserError(t.documents.zeroTotal)
        // Several partial credits are each rounded: allow 1 ¢ per tax so the last one can still close the invoice.
        const remaining = invoice ? invoice.totalCents - invoice.creditedCents : 0
        if (invoice && totals.totalCents > remaining + (taxSnapshot ? 2 : 0))
          throw new UserError(t.documents.creditTooBig(formatCents(remaining)))

        const { customer } = deps.customers.get(doc.customerId)
        const vehicle = doc.vehicleId ? deps.customers.getVehicle(doc.vehicleId).vehicle : null
        const billingSnapshot: BillingSnapshot = {
          company: { ...settings.company, logo: settings.logo },
          customer: {
            name: customer.name,
            companyName: customer.companyName,
            address: customer.address,
            email: customer.email,
            phone: customer.phone,
          },
          vehicle: vehicle && { label: vehicleLabel(vehicle), plate: vehicle.plate, vin: vehicle.vin },
        }
        const year = Number(day.slice(0, 4))
        const seq = repo.nextSeq(db, doc.kind, year)
        const number = `${NUMBER_PREFIX[doc.kind](settings.invoicePrefix)}${year}-${String(seq).padStart(4, '0')}`
        repo.finalize(db, id, {
          status: 'sent',
          numberYear: year,
          numberSeq: seq,
          number,
          issuedOn: day,
          dueOn: doc.kind === 'invoice' ? addDays(day, settings.paymentTermsDays) : null,
          taxSnapshot,
          billingSnapshot,
          ...totals,
        })
        if (invoice) {
          const credited = invoice.creditedCents + totals.totalCents
          repo.setCredited(
            db,
            invoice.id,
            credited,
            credited >= invoice.totalCents ? 'cancelled' : invoice.status,
          )
          bus.emit('invoicing', 'CreditNoteIssued', {
            id,
            invoiceId: invoice.id,
            amountCents: totals.totalCents,
          })
        } else if (doc.kind === 'invoice') bus.emit('invoicing', 'InvoiceSent', { id, number })
        else bus.emit('invoicing', 'QuoteSent', { id, number })
        return get(id)
      })
    },

    archive(id: string, archived: boolean): Document {
      return tx(db, () => {
        if (documentRow(id).status !== 'draft') throw new UserError(t.documents.archiveOnlyDraft)
        repo.setArchived(db, id, archived)
        return get(id)
      })
    },

    quoteStatus(id: string, status: 'accepted' | 'declined'): Document {
      return tx(db, () => {
        const doc = documentRow(id)
        if (doc.kind !== 'quote' || doc.status === 'draft') throw new UserError(t.documents.quoteNotSent)
        repo.setStatus(db, id, status)
        if (status === 'accepted') bus.emit('invoicing', 'QuoteAccepted', { id })
        return get(id)
      })
    },

    /** Accepted quote → invoice draft with the same lines. Twice = the same invoice. */
    convert(quoteId: string, invoiceId: string): Document {
      return tx(db, () => {
        const quote = documentRow(quoteId)
        if (quote.kind !== 'quote' || quote.status !== 'accepted')
          throw new UserError(t.documents.quoteNotAccepted)
        const existing = repo.invoiceFromQuote(db, quoteId)
        if (existing) return get(existing.id)
        writeDraft(
          {
            id: invoiceId,
            kind: 'invoice',
            customerId: quote.customerId,
            vehicleId: quote.vehicleId,
            quoteId,
            creditedInvoiceId: null,
            notes: quote.notes,
          },
          get(quoteId).lines,
          true,
        )
        emitCreated(invoiceId, 'invoice', quoteId)
        return get(invoiceId)
      })
    },

    /** Credit note draft prefilled with the invoice's lines (edit them for a partial credit). */
    creditNote(invoiceId: string, id: string): Document {
      return tx(db, () => {
        if (repo.getDocument(db, id)) return get(id)
        const invoice = documentRow(invoiceId)
        if (invoice.kind !== 'invoice' || invoice.status === 'draft' || invoice.status === 'cancelled')
          throw new UserError(t.documents.creditNoteNotAllowed)
        writeDraft(
          {
            id,
            kind: 'credit_note',
            customerId: invoice.customerId,
            vehicleId: invoice.vehicleId,
            quoteId: null,
            creditedInvoiceId: invoiceId,
            notes: '',
          },
          get(invoiceId).lines,
          true,
        )
        return get(id)
      })
    },

    /**
     * Payments module only: adds a payment (> 0) or a refund (< 0) to an invoice's paid amount and updates its status.
     * Refuses more than the balance, or a refund above what was paid.
     */
    /** `correction`: a payment cancelled by mistake comes back off (or a refund back on), past the balance if need be. */
    addPaid(invoiceId: string, deltaCents: number, correction = false) {
      const r = documentRow(invoiceId)
      if (r.kind !== 'invoice' || r.status === 'draft') throw new UserError(t.payments.invoiceNotFinal)
      const paid = r.paidCents + deltaCents
      const balance = Math.max(0, r.totalCents - r.paidCents - r.creditedCents)
      if (!correction && deltaCents > 0 && deltaCents > balance)
        throw new UserError(t.payments.overBalance(formatCents(balance)))
      if (paid < 0)
        throw new UserError(
          correction ? t.payments.cancelRefundFirst : t.payments.refundOverPaid(formatCents(r.paidCents)),
        )
      const status: Status =
        r.status === 'cancelled'
          ? 'cancelled'
          : paid + r.creditedCents >= r.totalCents
            ? 'paid'
            : paid > 0
              ? 'partially_paid'
              : 'sent'
      repo.setPaid(db, invoiceId, paid, status)
      if (status === 'paid' && r.status !== 'paid') bus.emit('invoicing', 'InvoicePaid', { id: invoiceId })
    },

    /** Rates a new draft would use today. */
    taxRates: () => ratesOn(deps.settings().tax, today()),

    search(q: string): DocumentHit[] {
      const term = q.trim()
      if (term.length < 2) return []
      return repo.searchByNumber(db, term, 8).map((r) => ({
        kind: 'document',
        id: r.id,
        title: `${t.documents.kinds[r.kind]} ${r.number ?? ''}`,
        detail: r.billingSnapshot ? customerLabel(r.billingSnapshot.customer) : '',
      }))
    },

    /** Finalized invoices and credit notes issued in [from, to) (YYYY-MM-DD), oldest first. */
    issuedBetween(from: string, to: string): DocumentSummary[] {
      return repo.listIssued(db, from, to).map((r) => toSummary(r, ''))
    },

    /** Catalogue services on finalized invoices issued in [from, to): quantity and amount, best sellers first. */
    topServices(from: string, to: string, limit: number) {
      return repo.serviceSales(db, from, to, limit)
    },

    /** Invoices reaching a new reminder stage (3 days before, due date, 7 days late), each notified once. */
    newReminders(): { id: string; number: string; stage: Reminder }[] {
      const day = today()
      const done = new Set(
        eventsOfType(db, 'InvoiceReminderNotified').map((e) => {
          const p = e.payload as { id: string; stage: Reminder }
          return `${p.id}:${p.stage}`
        }),
      )
      const due = repo
        .listDocuments(db, { kind: 'invoice', statuses: UNPAID, archived: false })
        .map((r) => ({ id: r.id, number: r.number ?? '', stage: reminderOf(r, day) }))
        .filter(
          (r): r is { id: string; number: string; stage: Reminder } =>
            !!r.stage && !done.has(`${r.id}:${r.stage}`),
        )
      // Write only when there is something to record: a write counts as a local change for sync.
      if (due.length)
        tx(db, () =>
          due.forEach(({ id, stage }) => bus.emit('invoicing', 'InvoiceReminderNotified', { id, stage })),
        )
      return due
    },
  }
}
export type InvoicingService = ReturnType<typeof createInvoicingService>
