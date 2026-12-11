import type { ReactNode } from 'react'
import { DashboardPage } from './DashboardPage'

/** Page of the Tableau de bord module: #/dashboard (also the start page: first in the menu). */
export const dashboardRoute = (path: string): ReactNode | null =>
  path === 'dashboard' ? <DashboardPage /> : null
