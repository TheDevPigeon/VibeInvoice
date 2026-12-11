import type { Db } from '../../main/db/client'
import { registerIpc } from '../../main/ipc'
import { servicesInputs } from './contract'
import { createServicesService } from './service'

export function setupServices(db: Db) {
  const svc = createServicesService(db)
  registerIpc(servicesInputs, {
    'services.list': ({ archived }) => svc.list(archived),
    'services.get': ({ id }) => svc.get(id),
    'services.save': (input) => svc.save(input),
    'services.archive': ({ id, archived }) => svc.archive(id, archived),
    'services.line': ({ serviceId, sizeId }) => svc.lineFor(serviceId, sizeId),
    'packages.lines': ({ packageId, sizeId }) => svc.packageLines(packageId, sizeId),
    'packages.list': ({ archived }) => svc.listPackages(archived),
    'packages.get': ({ id }) => svc.getPackage(id),
    'packages.save': (input) => svc.savePackage(input),
    'packages.archive': ({ id, archived }) => svc.archivePackage(id, archived),
  })
  return svc
}
