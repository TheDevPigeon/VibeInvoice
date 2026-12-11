import { shell } from 'electron'
import { chooseFolder } from '../../main/dialogs'
import { join } from 'node:path'
import { writeFileAtomic } from '../../main/files/fs'
import { registerIpc } from '../../main/ipc'
import { dashboardInputs } from './contract'
import { createDashboardService, type DashboardDeps } from './service'

export function setupDashboard(deps: DashboardDeps) {
  const svc = createDashboardService(deps)
  registerIpc(dashboardInputs, {
    'dashboard.get': () => svc.get(),
    'dashboard.export': async ({ from, to }) => {
      const dir = await chooseFolder()
      if (!dir) return null
      const files = Object.entries(svc.exportFiles(from, to))
      for (const [name, content] of files) writeFileAtomic(join(dir, name), content)
      if (files[0]) shell.showItemInFolder(join(dir, files[0][0]))
      return dir
    },
  })
  return svc
}
