import type { Settings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { addDays, montrealToUtc, todayInMontreal } from '../../shared/dates'
import { centsToInput } from '../../shared/money'
import { toCsv } from '../../shared/csv'
import type { AppointmentsService } from '../appointments/service'
import type { ExpensesService } from '../expenses/service'
import type { DocumentSummary } from '../invoicing/contract'
import type { InvoicingService } from '../invoicing/service'
import type { PaymentsService } from '../payments/service'
import type { Dashboard, Quarter, Threshold } from './contract'

const d = t.dashboard
const c = d.csv

export type DashboardDeps = {
  invoicing: InvoicingService
  payments: PaymentsService
  expenses: ExpensesService
  appointments: AppointmentsService
  settings: () => Settings
  /** Injected so tests can move the clock. */
  now?: () => Date
}

/** First day of the month `n` months after `month` (YYYY-MM), as YYYY-MM-DD. */
const monthStart = (month: string, n = 0) => {
  const [y = 0, m = 1] = month.split('-').map(Number)
  const i = y * 12 + (m - 1) + n
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-01`
}
/** Before taxes; credit notes count negative. */
const net = (doc: DocumentSummary) =>
  (doc.kind === 'credit_note' ? -1 : 1) * (doc.totalCents - doc.tpsCents - doc.tvqCents)
const sign = (doc: DocumentSummary) => (doc.kind === 'credit_note' ? -1 : 1)
/** Spreadsheet number: « -1234,56 » (decimal comma, no currency sign). */
const amount = (cents: number) => (cents < 0 ? '-' : '') + centsToInput(Math.abs(cents))

/**
 * Public API of the Tableau de bord module. Reads only, through the other modules' services: every figure is
 * a sum of rows they return (tested with a known data set).
 */
export function createDashboardService(deps: DashboardDeps) {
  const now = deps.now ?? (() => new Date())
  const sales = (from: string, to: string) =>
    deps.invoicing.issuedBetween(from, to).reduce((sum, doc) => sum + net(doc), 0)

  const threshold = (today: string): Threshold | null => {
    const settings = deps.settings()
    if (settings.tax.registered) return null
    const month = Number(today.slice(5, 7))
    const current = `${today.slice(0, 4)}-${String(month - ((month - 1) % 3)).padStart(2, '0')}`
    const quarters: Quarter[] = [-12, -9, -6, -3, 0].map((n) => {
      const from = monthStart(current, n)
      return {
        label: d.quarter(Math.floor((Number(from.slice(5, 7)) - 1) / 3) + 1, Number(from.slice(0, 4))),
        from,
        salesCents: sales(from, monthStart(from.slice(0, 7), 3)),
      }
    })
    const total = (qs: Quarter[]) => qs.reduce((sum, q) => sum + q.salesCents, 0)
    // The 4 previous quarters, or the last 3 plus the one in progress: whichever is higher.
    const windowCents = Math.max(total(quarters.slice(0, 4)), total(quarters.slice(1)))
    const limit = settings.smallSupplierThresholdCents
    return {
      quarters,
      windowCents,
      thresholdCents: limit,
      level: windowCents > limit ? 'exceeded' : windowCents * 5 >= limit * 4 ? 'warning' : 'ok',
    }
  }

  return {
    get(): Dashboard {
      const today = todayInMontreal(now())
      const month = today.slice(0, 7)
      const from = monthStart(month)
      const to = monthStart(month, 1)

      const issued = deps.invoicing.issuedBetween(monthStart(month, -11), to)
      const months = Array.from({ length: 12 }, (_, i) => ({
        month: monthStart(month, i - 11).slice(0, 7),
        revenueCents: 0,
      }))
      for (const doc of issued) {
        const m = months.find((x) => x.month === doc.issuedOn?.slice(0, 7))
        if (m) m.revenueCents += net(doc)
      }
      const revenueCents = months[11]?.revenueCents ?? 0
      const expensesCents = deps.expenses
        .between(from, to)
        .reduce((sum, e) => sum + e.totalCents - (e.tpsCents ?? 0) - (e.tvqCents ?? 0), 0)

      const unpaidList = (status: 'sent' | 'partially_paid' | 'overdue') =>
        deps.invoicing.list({ kind: 'invoice', status, customerId: null, archived: false })
      const unpaidDocs = [...unpaidList('sent'), ...unpaidList('partially_paid')]
      const overdueDocs = unpaidList('overdue')
      const amountOf = (docs: DocumentSummary[]) => ({
        count: docs.length,
        cents: docs.reduce((sum, x) => sum + x.balanceCents, 0),
      })
      const drafts = (['quote', 'invoice', 'credit_note'] as const).flatMap((kind) =>
        deps.invoicing.list({ kind, status: 'draft', customerId: null, archived: false }),
      )

      const startOf = (day: string) => montrealToUtc(`${day}T00:00`)
      const planned = deps.appointments
        .list({ from: startOf(today), to: startOf(addDays(today, 8)) })
        // Started today or later: list() also returns those still running from before.
        .filter((a) => a.startsAt >= startOf(today) && a.status !== 'cancelled' && a.status !== 'no_show')
      const tomorrow = startOf(addDays(today, 1))

      return {
        month,
        revenueCents,
        collectedCents: deps.payments.between(from, to).reduce((sum, p) => sum + p.amountCents, 0),
        expensesCents,
        profitCents: revenueCents - expensesCents,
        unpaid: amountOf(unpaidDocs),
        overdue: amountOf(overdueDocs),
        today: planned.filter((a) => a.startsAt < tomorrow),
        week: planned.filter((a) => a.startsAt >= tomorrow),
        todo: {
          reminders: unpaidDocs.filter((x) => x.reminder),
          drafts,
          appointments: deps.appointments
            .list({ from: '2000-01-01T00:00:00.000Z', to: now().toISOString() })
            .filter((a) => a.status === 'done' && !a.invoiceId),
        },
        months,
        topServices: deps.invoicing.topServices(monthStart(month, -11), to, 5),
        threshold: threshold(today),
      }
    },

    /** CSV files (name → content) for the accountant, for [from, to] inclusive. */
    exportFiles(from: string, to: string): Record<string, string> {
      const end = addDays(to, 1)
      const suffix = `_${from}_${to}.csv`
      const docs = deps.invoicing.issuedBetween(from, end)
      const expenses = deps.expenses.between(from, end)
      const files: Record<string, string> = {
        [c.invoices + suffix]: toCsv(
          docs.map((x) => ({
            [c.kind]: t.documents.kinds[x.kind],
            [c.number]: x.number,
            [c.date]: x.issuedOn,
            [c.dueOn]: x.dueOn,
            [c.customer]: x.customerName,
            [c.status]: t.documents.statuses[x.status],
            [c.beforeTaxes]: amount(net(x)),
            [c.tps]: amount(sign(x) * x.tpsCents),
            [c.tvq]: amount(sign(x) * x.tvqCents),
            [c.total]: amount(sign(x) * x.totalCents),
            [c.paid]: x.kind === 'invoice' ? amount(x.paidCents) : '',
            [c.credited]: x.kind === 'invoice' ? amount(x.creditedCents) : '',
          })),
          [
            c.kind,
            c.number,
            c.date,
            c.dueOn,
            c.customer,
            c.status,
            c.beforeTaxes,
            c.tps,
            c.tvq,
            c.total,
            c.paid,
            c.credited,
          ],
        ),
        [c.payments + suffix]: toCsv(
          deps.payments
            .between(from, end)
            .reverse()
            .map((p) => ({
              [c.date]: p.receivedOn,
              [c.kind]: t.payments.kinds[p.kind],
              [c.document]: p.documentLabel,
              [c.customer]: p.customerName,
              [c.method]: t.payments.methods[p.method],
              [c.reference]: p.reference,
              [c.note]: p.note,
              [c.amount]: amount(p.amountCents),
            })),
          [c.date, c.kind, c.document, c.customer, c.method, c.reference, c.note, c.amount],
        ),
        [c.expenses + suffix]: toCsv(
          [...expenses].reverse().map((e) => ({
            [c.date]: e.spentOn,
            [c.vendor]: e.vendor,
            [c.category]: e.categoryName,
            [c.method]: t.payments.methods[e.method],
            [c.tps]: e.tpsCents === null ? '' : amount(e.tpsCents),
            [c.tvq]: e.tvqCents === null ? '' : amount(e.tvqCents),
            [c.total]: amount(e.totalCents),
            [c.receipt]: e.receipt?.originalName ?? '',
            [c.note]: e.note,
          })),
          [c.date, c.vendor, c.category, c.method, c.tps, c.tvq, c.total, c.receipt, c.note],
        ),
      }
      if (deps.settings().tax.registered) {
        const collected = (key: 'tpsCents' | 'tvqCents') => docs.reduce((sum, x) => sum + sign(x) * x[key], 0)
        const paid = (key: 'tpsCents' | 'tvqCents') => expenses.reduce((sum, e) => sum + (e[key] ?? 0), 0)
        const rows: [string, number][] = [
          [c.tpsCollected, collected('tpsCents')],
          [c.tvqCollected, collected('tvqCents')],
          [c.tpsPaid, paid('tpsCents')],
          [c.tvqPaid, paid('tvqCents')],
          [c.tpsNet, collected('tpsCents') - paid('tpsCents')],
          [c.tvqNet, collected('tvqCents') - paid('tvqCents')],
        ]
        files[c.taxes + suffix] = toCsv(
          rows.map(([line, cents]) => ({ [c.line]: line, [c.amount]: amount(cents) })),
        )
      }
      return files
    },
  }
}
export type DashboardService = ReturnType<typeof createDashboardService>
