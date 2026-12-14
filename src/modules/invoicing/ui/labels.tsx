import { t } from '../../../core/texts/fr'
import type { DocumentSummary } from '../contract'

export const statusLabel = (d: Pick<DocumentSummary, 'status' | 'overdue'>) =>
  d.overdue ? t.documents.statuses.overdue : t.documents.statuses[d.status]

export const button = 'btn'

const dot: Record<string, string> = {
  draft: 'bg-slate-400',
  sent: 'bg-blue-500',
  partially_paid: 'bg-amber-500',
  paid: 'bg-emerald-500',
  accepted: 'bg-emerald-500',
  declined: 'bg-slate-400',
  cancelled: 'bg-slate-400',
  overdue: 'bg-red-500',
}

/** Status as a coloured dot and its word: the colour tells at a glance what needs attention. */
export function StatusBadge({ doc }: { doc: Pick<DocumentSummary, 'status' | 'overdue'> }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-sm whitespace-nowrap ${doc.status === 'cancelled' ? 'line-through muted' : ''}`}
    >
      <span
        aria-hidden="true"
        className={`size-2 shrink-0 rounded-full ${dot[doc.overdue ? 'overdue' : doc.status]}`}
      />
      {statusLabel(doc)}
    </span>
  )
}
