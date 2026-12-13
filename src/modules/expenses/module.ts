import type { ModuleDecl } from '../../core/registry'
import { t } from '../../core/texts/fr'

declare module '../../core/bus' {
  interface DomainEvents {
    ExpenseRecorded: { id: string; totalCents: number }
    ExpenseCancelled: { id: string; totalCents: number }
  }
}

export const expensesModule: ModuleDecl = {
  id: 'expenses',
  menu: { label: t.nav.expenses, path: 'expenses', order: 60 },
  emits: ['ExpenseRecorded', 'ExpenseCancelled'],
  listens: [],
  jobs: [],
}
