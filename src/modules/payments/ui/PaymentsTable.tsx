import { t } from '../../../core/texts/fr'
import { formatDay } from '../../../shared/dates'
import { formatCents } from '../../../shared/money'
import type { Payment } from '../contract'

const p = t.payments

export function PaymentsTable({ rows }: { rows: Payment[] }) {
  return (
    <table className="w-full text-left">
      <thead>
        <tr className="border-b border-neutral-200 dark:border-neutral-700">
          <th className="py-1">{p.receivedOn}</th>
          <th>{t.documents.kind}</th>
          <th>{p.document}</th>
          <th>{t.documents.customer}</th>
          <th>{p.method}</th>
          <th>{p.reference}</th>
          <th className="text-right">{t.documents.total}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-b border-neutral-100 dark:border-neutral-800">
            <td className="py-1">{formatDay(r.receivedOn)}</td>
            <td>{p.kinds[r.kind]}</td>
            <td>
              <a className="underline" href={`#/documents/${r.documentId}`}>
                {r.documentLabel}
              </a>
            </td>
            <td>
              <a className="underline" href={`#/customers/${r.customerId}`}>
                {r.customerName}
              </a>
            </td>
            <td>{p.methods[r.method]}</td>
            <td>{[r.reference, r.note].filter(Boolean).join(' · ')}</td>
            <td className="text-right">{formatCents(r.amountCents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
