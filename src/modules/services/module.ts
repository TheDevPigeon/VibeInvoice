import type { ModuleDecl } from '../../core/registry'
import { t } from '../../core/texts/fr'

export const servicesModule: ModuleDecl = {
  id: 'services',
  menu: { label: t.nav.services, path: 'services', order: 70 },
  emits: [],
  listens: [],
  jobs: [],
}
