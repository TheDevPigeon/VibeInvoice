import { t } from '../../../core/texts/fr'
import type { DocumentSummary } from '../contract'

export const statusLabel = (d: Pick<DocumentSummary, 'status' | 'overdue'>) =>
  d.overdue ? t.documents.statuses.overdue : t.documents.statuses[d.status]

export const button = 'btn'

const tone: Record<string, string> = {
  draft: 'bg-slate-500/15 text-slate-700 dark:text-slate-300',
  sent: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  partially_paid: 'bg-amber-500/20 text-amber-800 dark:text-amber-300',
  paid: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  accepted: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  declined: 'bg-slate-500/15 text-slate-600 dark:text-slate-400',
  cancelled: 'bg-slate-500/15 text-slate-600 line-through dark:text-slate-400',
  overdue: 'bg-red-500/15 text-red-700 dark:text-red-300',
}

/** Status as a coloured pill: the colour tells at a glance what needs attention. */
export function StatusBadge({ doc }: { doc: Pick<DocumentSummary, 'status' | 'overdue'> }) {
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${tone[doc.overdue ? 'overdue' : doc.status]}`}
    >
      {statusLabel(doc)}
    </span>
  )
}
