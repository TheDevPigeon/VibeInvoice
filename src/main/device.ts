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
})
export type Device = z.infer<typeof DeviceSchema>

export function loadDevice(dataDir: string): Device {
  const file = join(dataDir, 'device.json')
  if (existsSync(file)) return DeviceSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
  const device: Device = { deviceId: crypto.randomUUID(), deviceName: hostname(), backupDir: null }
  saveDevice(dataDir, device)
  return device
}

export const saveDevice = (dataDir: string, device: Device) =>
  writeFileAtomic(join(dataDir, 'device.json'), JSON.stringify(device, null, 2))
