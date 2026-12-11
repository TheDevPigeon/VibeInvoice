import { t } from '../../../core/texts/fr'
import type { DocumentSummary } from '../contract'

export const statusLabel = (d: Pick<DocumentSummary, 'status' | 'overdue'>) =>
  d.overdue ? t.documents.statuses.overdue : t.documents.statuses[d.status]

export const button = 'rounded border border-neutral-300 px-3 py-1 dark:border-neutral-600'
