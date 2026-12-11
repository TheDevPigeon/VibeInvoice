import { dialog } from 'electron'
import type { Bus } from '../../core/bus'
import type { Db } from '../../main/db/client'
import { storeFile } from '../../main/files/attachments'
import { prepareImage } from '../../main/files/images'
import { registerIpc } from '../../main/ipc'
import { customerInputs } from './contract'
import { createCustomersService } from './service'

export function setupCustomers(db: Db, bus: Bus, attachmentsDir: string) {
  const svc = createCustomersService(db, bus)
  registerIpc(customerInputs, {
    'customers.search': (input) => svc.search(input),
    'customers.get': ({ id }) => svc.get(id),
    'customers.save': (input) => svc.save(input),
    'customers.archive': ({ id, archived }) => svc.archive(id, archived),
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
