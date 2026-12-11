import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { formatCents } from '../../../shared/money'
import type { DocumentSummary } from '../contract'
import { DocumentsTable } from './DocumentsPage'
import { button } from './labels'

const d = t.documents

/** On the customer page: their documents, total billed and balance due. */
export function CustomerDocuments({ customerId }: { customerId: string }) {
  const [rows, setRows] = useState<DocumentSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    invoke('documents.list', { kind: null, status: null, customerId, archived: false }).then(
      setRows,
      (e: Error) => setError(e.message),
    )
  }, [customerId])

  const invoices = (rows ?? []).filter((r) => r.kind === 'invoice' && r.status !== 'draft')
  const billed = invoices.reduce((sum, r) => sum + r.totalCents - r.creditedCents, 0)
  const balance = invoices.reduce((sum, r) => sum + r.balanceCents, 0)
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{d.history}</h2>
        <div className="flex gap-2">
          <a className={button} href={`#/documents/new/quote/${customerId}`}>
            {d.newQuote}
          </a>
          <a className={button} href={`#/documents/new/invoice/${customerId}`}>
            {d.newInvoice}
          </a>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <p>
        {d.billed} : <strong>{formatCents(billed)}</strong> · {d.balance} :{' '}
        <strong>{formatCents(balance)}</strong>
      </p>
      {rows &&
        (rows.length === 0 ? (
          <p className="text-neutral-500">{d.noDocuments}</p>
        ) : (
          <DocumentsTable rows={rows} />
        ))}
    </section>
  )
}
