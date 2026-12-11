import { useEffect, useState, type ReactNode } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { formatCents } from '../../../shared/money'
import type { DocumentSummary } from '../../invoicing/contract'
import type { Payment } from '../contract'
import { PaymentForm } from './PaymentForm'
import { PaymentsTable } from './PaymentsTable'

const p = t.payments

/** #/payments: every payment, and a form to record one on any open document. */
export function paymentsRoute(path: string): ReactNode | null {
  return path === 'payments' ? <PaymentsPage /> : null
}

function PaymentsPage() {
  const [rows, setRows] = useState<Payment[] | null>(null)
  const [open, setOpen] = useState<DocumentSummary[]>([])
  const [documentId, setDocumentId] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fail = (e: Error) => setError(e.message)
    invoke('payments.list', { documentId: null }).then(setRows, fail)
    const list = (
      kind: 'invoice' | 'quote' | 'credit_note',
      status: 'sent' | 'partially_paid' | 'accepted',
    ) => invoke('documents.list', { kind, status, customerId: null, archived: false })
    Promise.all([
      list('invoice', 'sent'),
      list('invoice', 'partially_paid'),
      list('quote', 'sent'),
      list('quote', 'accepted'),
      list('credit_note', 'sent'),
    ]).then((lists) => setOpen(lists.flat()), fail)
  }, [version])

  const chosen = open.find((d) => d.id === documentId)
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{p.title}</h1>
      {error && <p role="alert">{error}</p>}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{p.record}</h2>
        <label className="flex flex-col gap-1">
          {p.document}
          <select value={documentId ?? ''} onChange={(e) => setDocumentId(e.target.value || null)}>
            <option value="">{p.chooseDocument}</option>
            {open.map((d) => (
              <option key={d.id} value={d.id}>
                {t.documents.kinds[d.kind]} {d.number} — {d.customerName} —{' '}
                {formatCents(d.kind === 'invoice' ? d.balanceCents : d.totalCents)}
              </option>
            ))}
          </select>
        </label>
        <PaymentForm
          key={documentId ?? ''}
          documentId={documentId}
          suggestedCents={chosen?.kind === 'invoice' ? chosen.balanceCents : 0}
          submitLabel={p.save}
          onDone={() => setVersion((v) => v + 1)}
        />
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{p.list}</h2>
        {!rows ? (
          <p>{t.common.loading}</p>
        ) : rows.length === 0 ? (
          <p className="text-neutral-500">{p.empty}</p>
        ) : (
          <PaymentsTable rows={rows} />
        )}
      </section>
    </div>
  )
}
