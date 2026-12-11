import type { ModuleDecl } from '../../core/registry'
import { t } from '../../core/texts/fr'

/** Reads the other modules' services; listens to nothing (ARCHITECTURE §events). */
export const dashboardModule: ModuleDecl = {
  id: 'dashboard',
  menu: { label: t.nav.dashboard, path: 'dashboard', order: 10 },
  emits: [],
  listens: [],
  jobs: [],
}
