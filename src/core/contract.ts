import { z } from 'zod'
import { SettingsSchema, type Settings } from './settings'

export type BackupStatus = { dir: string | null; last: string | null; stale: boolean; error: string | null }
export type BackupFile = { file: string; at: string }

/** Every IPC channel: its input and output. Modules add theirs by declaration merging. */
export interface Channels {
  'settings.get': { input: undefined; output: Settings }
  'settings.update': { input: Settings; output: Settings }
  'backup.status': { input: undefined; output: BackupStatus }
  'backup.chooseDir': { input: undefined; output: string | null }
  'backup.now': { input: undefined; output: string }
  'backup.list': { input: undefined; output: BackupFile[] }
  'backup.restore': { input: { file: string }; output: null }
  'data.export': { input: undefined; output: string | null }
}
export type Channel = keyof Channels

export const BACKUP_NAME = /^cea-\d{8}-\d{6}\.db$/

export const coreInputs: { [K in Channel]: z.ZodType<Channels[K]['input']> } = {
  'settings.get': z.undefined(),
  'settings.update': SettingsSchema,
  'backup.status': z.undefined(),
  'backup.chooseDir': z.undefined(),
  'backup.now': z.undefined(),
  'backup.list': z.undefined(),
  'backup.restore': z.object({ file: z.string().regex(BACKUP_NAME) }),
  'data.export': z.undefined(),
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }
