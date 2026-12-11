import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import type { Document } from '../../invoicing/contract'
import type { Payment } from '../contract'
import { PaymentForm } from './PaymentForm'
import { PaymentsTable } from './PaymentsTable'

const p = t.payments

/** On a document page: its payments (or deposits, or refunds) and the matching action. */
export function DocumentPayments({ doc, onChange }: { doc: Document; onChange: () => void }) {
  const [rows, setRows] = useState<Payment[]>([])
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    invoke('payments.list', { documentId: doc.id }).then(setRows, (e: Error) => setError(e.message))
  }, [doc])

  const converted = doc.related.some((r) => r.kind === 'invoice')
  const action =
    doc.status === 'draft'
      ? null
      : doc.kind === 'invoice' && doc.balanceCents > 0
        ? { label: p.record, suggested: doc.balanceCents }
        : doc.kind === 'quote' && (doc.status === 'sent' || doc.status === 'accepted') && !converted
          ? { label: p.recordDeposit, suggested: 0 }
          : doc.kind === 'credit_note'
            ? { label: p.refund, suggested: 0 }
            : null
  if (!action && rows.length === 0) return null
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{p.title}</h2>
      {error && <p role="alert">{error}</p>}
      {rows.length > 0 ? <PaymentsTable rows={rows} /> : <p className="text-neutral-500">{p.none}</p>}
      {action && (
        <PaymentForm
          key={doc.id + doc.balanceCents}
          documentId={doc.id}
          suggestedCents={action.suggested}
          submitLabel={action.label}
          onDone={onChange}
        />
      )}
    </section>
  )
}
