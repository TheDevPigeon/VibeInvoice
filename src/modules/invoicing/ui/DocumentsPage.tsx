import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { formatDay } from '../../../shared/dates'
import { formatCents } from '../../../shared/money'
import { KINDS, STATUSES, type DocumentSummary, type Kind, type Status } from '../contract'
import { button, statusLabel } from './labels'

const d = t.documents

export function DocumentsPage() {
  const [kind, setKind] = useState<Kind | null>(null)
  const [status, setStatus] = useState<Status | 'overdue' | null>(null)
  const [archived, setArchived] = useState(false)
  const [rows, setRows] = useState<DocumentSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    invoke('documents.list', { kind, status, customerId: null, archived }).then(setRows, (e: Error) =>
      setError(e.message),
    )
  }, [kind, status, archived])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{d.title}</h1>
        <div className="flex gap-2">
          <a href="#/documents/new/quote" className={button}>
            {d.newQuote}
          </a>
          <a href="#/documents/new/invoice" className={button}>
            {d.newInvoice}
          </a>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2">
          {d.kind}
          <select value={kind ?? ''} onChange={(e) => setKind((e.target.value || null) as Kind | null)}>
            <option value="">{d.allKinds}</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {d.kindsPlural[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          {d.status}
          <select
            value={status ?? ''}
            onChange={(e) => setStatus((e.target.value || null) as Status | 'overdue' | null)}
          >
            <option value="">{d.all}</option>
            {[...STATUSES, 'overdue' as const].map((s) => (
              <option key={s} value={s}>
                {d.statuses[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
          {d.showArchived}
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {!rows ? (
        <p>{t.common.loading}</p>
      ) : rows.length === 0 ? (
        <p className="text-neutral-500">{kind || status || archived ? d.noMatch : d.empty}</p>
      ) : (
        <DocumentsTable rows={rows} />
      )}
    </div>
  )
}

export function DocumentsTable({ rows }: { rows: DocumentSummary[] }) {
  return (
    <table className="w-full text-left">
      <thead>
        <tr className="border-b border-neutral-200 dark:border-neutral-700">
          <th className="py-1">{d.kind}</th>
          <th>{d.number}</th>
          <th>{d.customer}</th>
          <th>{d.issuedOn}</th>
          <th className="text-right">{d.total}</th>
          <th className="text-right">{d.balance}</th>
          <th className="pl-4">{d.status}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-b border-neutral-100 dark:border-neutral-800">
            <td className="py-1">{d.kinds[r.kind]}</td>
            <td>
              <a className="underline" href={`#/documents/${r.id}`}>
                {r.number ?? d.draftNumber}
              </a>
            </td>
            <td>{r.customerName}</td>
            <td>{r.issuedOn ? formatDay(r.issuedOn) : ''}</td>
            <td className="text-right">{formatCents(r.totalCents)}</td>
            <td className="text-right">
              {r.kind === 'invoice' && r.status !== 'draft' ? formatCents(r.balanceCents) : ''}
            </td>
            <td className={`pl-4 ${r.overdue ? 'font-semibold text-red-700 dark:text-red-400' : ''}`}>
              {statusLabel(r)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
