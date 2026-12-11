import { dialog, shell } from 'electron'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Bus } from '../../core/bus'
import type { Db } from '../../main/db/client'
import { chooseFolder } from '../../main/dialogs'
import { storeFile } from '../../main/files/attachments'
import { toUserError, writeFileAtomic } from '../../main/files/fs'
import { prepareImage } from '../../main/files/images'
import { registerIpc } from '../../main/ipc'
import { todayInMontreal } from '../../shared/dates'
import { customerExportInputs, customerInputs } from './contract'
import { customerExport, type CustomerExportDeps } from './export'
import { createCustomersService } from './service'

export function setupCustomers(db: Db, bus: Bus, attachmentsDir: string) {
  const svc = createCustomersService(db, bus)
  registerIpc(customerInputs, {
    'customers.search': (input) => svc.search(input),
    'customers.get': ({ id }) => svc.get(id),
    'customers.save': (input) => svc.save(input),
    'customers.archive': ({ id, archived }) => svc.archive(id, archived),
    'customers.anonymize': ({ id }) => svc.anonymize(id),
    'vehicles.sizes': () => svc.sizes(),
    'sizes.save': ({ id, name }) => svc.saveSize(id, name),
    'sizes.archive': ({ id, archived }) => svc.archiveSize(id, archived),
    'vehicles.get': ({ id }) => svc.getVehicle(id),
    'vehicles.save': (input) => svc.saveVehicle(input),
    'vehicles.archive': ({ id, archived }) => svc.archiveVehicle(id, archived),
    'treatments.save': (input) => svc.saveTreatment(input),
    'treatments.archive': ({ id }) => svc.archiveTreatment(id),
    'photos.add': async ({ vehicleId, label }) => {
      const r = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Photos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'gif', 'bmp'] }],
      })
      if (r.canceled) return svc.getVehicle(vehicleId).photos
      // Check every photo first: one bad file adds nothing.
      const images = r.filePaths.map(prepareImage)
      const files = images.map((i) => storeFile(i.bytes, i.ext, i.mimeType, i.name, attachmentsDir))
      return svc.addPhotos(vehicleId, label, files)
    },
    'photos.archive': ({ id }) => svc.archivePhoto(id),
    'search.quick': ({ q }) => svc.quickSearch(q),
  })
  return svc
}

/** Loi 25 export: one folder with the customer's data as JSON and copies of the vehicle photos. */
export function setupCustomerExport(deps: CustomerExportDeps, attachmentsDir: string) {
  registerIpc(customerExportInputs, {
    'customers.export': async ({ id }) => {
      const { data, photos } = customerExport(deps, id)
      const parent = await chooseFolder()
      if (!parent) return null
      const dir = join(parent, `client-${todayInMontreal()}-${id.slice(0, 8)}`)
      try {
        mkdirSync(join(dir, 'photos'), { recursive: true })
        for (const f of photos) copyFileSync(join(attachmentsDir, f), join(dir, 'photos', f))
      } catch (e) {
        throw toUserError(e)
      }
      writeFileAtomic(join(dir, 'donnees-client.json'), JSON.stringify(data, null, 2))
      shell.showItemInFolder(join(dir, 'donnees-client.json'))
      return dir
    },
  })
}
