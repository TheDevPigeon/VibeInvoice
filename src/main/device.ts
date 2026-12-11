import { existsSync, readFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { writeFileAtomic } from './files/fs'

/** Per-computer settings: never stored in the database, because the database is copied between computers. */
const DeviceSchema = z.object({
  deviceId: z.uuid(),
  deviceName: z.string(),
  backupDir: z.string().nullable().default(null),
  syncDir: z.string().nullable().default(null),
  pdfDir: z.string().nullable().default(null),
  /** Last sync version this computer pushed or imported. */
  baseVersion: z.number().int().default(0),
  /** Value of the database change counter at that moment: anything above it is a local change. */
  syncedChangeSeq: z.number().int().default(0),
})
export type Device = z.infer<typeof DeviceSchema>

export function loadDevice(dataDir: string): Device {
  const file = join(dataDir, 'device.json')
  if (existsSync(file)) return DeviceSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
  const device = DeviceSchema.parse({ deviceId: crypto.randomUUID(), deviceName: hostname() })
  saveDevice(dataDir, device)
  return device
}

export const saveDevice = (dataDir: string, device: Device) =>
  writeFileAtomic(join(dataDir, 'device.json'), JSON.stringify(device, null, 2))
