import type { ReactNode } from 'react'
import { ExpensesPage } from './ExpensesPage'

/** Page of the Dépenses module: #/expenses. */
export const expensesRoute = (path: string): ReactNode | null =>
  path === 'expenses' ? <ExpensesPage /> : null
