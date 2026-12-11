import { z } from 'zod'
import { SettingsSchema, type Settings } from './settings'

// Validation messages in French, in both processes (this file is imported by both).
z.config(z.locales.frCA())

export type BackupStatus = { dir: string | null; last: string | null; stale: boolean; error: string | null }
export type BackupFile = { file: string; at: string }

/** manifest.json in the sync folder. Written last: it describes a complete snapshot. */
export const ManifestSchema = z.object({
  version: z.number().int().positive(),
  deviceId: z.string(),
  deviceName: z.string(),
  at: z.iso.datetime(),
  sha256: z.string().length(64),
  schemaVersion: z.number().int(),
  counts: z.record(z.string(), z.number().int()),
  attachments: z.array(z.string()),
})
export type Manifest = z.infer<typeof ManifestSchema>

export type SyncSide = { deviceName: string; at: string | null; counts: Record<string, number> }
export type SyncStatus =
  | { kind: 'off' | 'missing-dir' | 'incomplete' | 'newer-schema' | 'up-to-date' | 'local-newer' }
  | { kind: 'import'; remote: SyncSide }
  | { kind: 'conflict'; remote: SyncSide; local: SyncSide }
export type SyncView = {
  dir: string | null
  status: SyncStatus
  openedElsewhere: { deviceName: string; at: string } | null
}

interface CoreChannels {
  'settings.get': { input: undefined; output: Settings }
  'settings.update': { input: Settings; output: Settings }
  'settings.chooseLogo': { input: undefined; output: Settings }
  'pdf.dir': { input: undefined; output: string | null }
  'pdf.chooseDir': { input: undefined; output: string | null }
  'backup.status': { input: undefined; output: BackupStatus }
  'backup.chooseDir': { input: undefined; output: string | null }
  'backup.now': { input: undefined; output: string }
  'backup.list': { input: undefined; output: BackupFile[] }
  'backup.restore': { input: { file: string }; output: null }
  'data.export': { input: undefined; output: string | null }
  'sync.status': { input: undefined; output: SyncView }
  'sync.chooseDir': { input: undefined; output: SyncView }
  'sync.now': { input: undefined; output: SyncView }
  'sync.import': { input: undefined; output: null }
  'sync.resolve': { input: { keep: 'local' | 'remote' }; output: SyncView | null }
}
/** Every IPC channel: its input and output. Modules add theirs by declaration merging (see modules/<name>/contract.ts). */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- filled by declaration merging
export interface Channels extends CoreChannels {}
export type Channel = keyof Channels
export type Inputs<C extends Channel> = { [K in C]: z.ZodType<Channels[K]['input']> }

export const BACKUP_NAME = /^cea-\d{8}-\d{6}(-\d{3})?\.db$/ // milliseconds since step c

export const coreInputs: Inputs<keyof CoreChannels> = {
  'settings.get': z.undefined(),
  'settings.update': SettingsSchema,
  'settings.chooseLogo': z.undefined(),
  'pdf.dir': z.undefined(),
  'pdf.chooseDir': z.undefined(),
  'backup.status': z.undefined(),
  'backup.chooseDir': z.undefined(),
  'backup.now': z.undefined(),
  'backup.list': z.undefined(),
  'backup.restore': z.object({ file: z.string().regex(BACKUP_NAME) }),
  'data.export': z.undefined(),
  'sync.status': z.undefined(),
  'sync.chooseDir': z.undefined(),
  'sync.now': z.undefined(),
  'sync.import': z.undefined(),
  'sync.resolve': z.object({ keep: z.enum(['local', 'remote']) }),
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: string }
