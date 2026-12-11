import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { ManifestSchema, type Manifest, type SyncSide, type SyncStatus } from '../../core/contract'
import { UserError } from '../../core/errors'
import { t } from '../../core/texts/fr'
import { backupDb, copyMissing, inspectSnapshot, newBackupPath, restoreFiles, snapshotTo } from '../db/backup'
import { CHANGE_SEQ, type Db } from '../db/client'
import { getSetting, settingUpdatedAt } from '../db/core/repo'
import type { Device } from '../device'
import { toUserError, writeFileAtomic } from './fs'

/** Everything sync needs about this computer. Paths come from the caller: tests simulate two computers. */
export type Local = { db: Db; dbFile: string; dataDir: string; attachmentsDir: string; schemaVersion: number }

const paths = (dir: string) => ({
  snapshot: join(dir, 'snapshot.db'),
  manifest: join(dir, 'manifest.json'),
  lock: join(dir, 'lock.json'),
  attachments: join(dir, 'attachments'),
})
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex')
/** The status is checked every minute: re-hash the synced snapshot only when its size or date changes. */
let lastHash: { key: string; hash: string } | null = null
function snapshotHash(file: string) {
  const s = statSync(file)
  const key = `${file}|${s.size}|${s.mtimeMs}`
  if (lastHash?.key !== key) lastHash = { key, hash: sha256(file) }
  return lastHash.hash
}
const LockSchema = z.object({ deviceId: z.string(), deviceName: z.string(), at: z.string() })

/** Parsed manifest; 'invalid' while the cloud client is still writing it; null when nothing was ever synced. */
export function readManifest(dir: string): Manifest | 'invalid' | null {
  const file = paths(dir).manifest
  if (!existsSync(file)) return null
  let json: unknown
  try {
    json = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return 'invalid' // half-synced file: not an error, just not ready yet
  }
  const parsed = ManifestSchema.safeParse(json)
  return parsed.success ? parsed.data : 'invalid'
}

/**
 * True when snapshot.db and every attachment listed in the manifest have fully arrived.
 * `copy`: a local copy about to be imported, always fully hashed.
 */
function isComplete(dir: string, m: Manifest, copy?: string): boolean {
  const snapshot = copy ?? paths(dir).snapshot
  return (
    existsSync(snapshot) &&
    (copy ? sha256(copy) : snapshotHash(snapshot)) === m.sha256 &&
    m.attachments.every((a) => existsSync(join(paths(dir).attachments, a)))
  )
}

export const hasLocalChanges = (db: Db, device: Device) =>
  Number(getSetting(db, CHANGE_SEQ) ?? 0) !== device.syncedChangeSeq

export function syncStatus(local: Local, device: Device): SyncStatus {
  const dir = device.syncDir
  if (!dir) return { kind: 'off' }
  if (!existsSync(dir)) return { kind: 'missing-dir' }
  const remote = readManifest(dir)
  const changed = hasLocalChanges(local.db, device)
  if (remote === null) return { kind: changed ? 'local-newer' : 'up-to-date' }
  if (remote === 'invalid' || !isComplete(dir, remote)) return { kind: 'incomplete' }
  if (remote.schemaVersion > local.schemaVersion) return { kind: 'newer-schema' }
  if (remote.version <= device.baseVersion) return { kind: changed ? 'local-newer' : 'up-to-date' }
  const remoteSide: SyncSide = { deviceName: remote.deviceName, at: remote.at, counts: remote.counts }
  if (!changed) return { kind: 'import', remote: remoteSide }
  const localSide: SyncSide = {
    deviceName: device.deviceName,
    at: settingUpdatedAt(local.db, CHANGE_SEQ),
    counts: inspectSnapshot(local.dbFile).counts,
  }
  return { kind: 'conflict', remote: remoteSide, local: localSide }
}

/**
 * Publishes this computer's data: attachments, then a verified snapshot, then manifest.json LAST.
 * Refuses if the sync folder holds a newer version: nothing is ever overwritten.
 * Returns the values the caller stores in device.json.
 */
export async function push(
  local: Local,
  device: Device,
): Promise<{ baseVersion: number; syncedChangeSeq: number }> {
  const dir = device.syncDir
  if (!dir || !existsSync(dir)) throw new UserError(t.sync.missingDir)
  const remote = readManifest(dir)
  if (remote === 'invalid') throw new UserError(t.sync.incomplete)
  if (remote && remote.version > device.baseVersion) throw new UserError(t.sync.remoteNewer)
  if (remote && remote.schemaVersion > local.schemaVersion) throw new UserError(t.sync.newerSchema)
  const p = paths(dir)
  try {
    const attachments = existsSync(local.attachmentsDir) ? readdirSync(local.attachmentsDir) : []
    copyMissing(local.attachmentsDir, p.attachments)
    await snapshotTo(local.db, p.snapshot)
    const { changeSeq, counts } = inspectSnapshot(p.snapshot)
    const manifest: Manifest = {
      version: Math.max(remote?.version ?? 0, device.baseVersion) + 1,
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      at: new Date().toISOString(),
      sha256: sha256(p.snapshot),
      schemaVersion: local.schemaVersion,
      counts,
      attachments,
    }
    writeFileAtomic(p.manifest, JSON.stringify(manifest, null, 2))
    return { baseVersion: manifest.version, syncedChangeSeq: changeSeq }
  } catch (e) {
    throw toUserError(e)
  }
}

/**
 * Backs up the local data, closes the database, then replaces it with the synced snapshot.
 * Used for "import" and for "keep the synced version" in a conflict. The caller relaunches the app.
 */
export async function importWithBackup(local: Local, device: Device, backupDir: string) {
  await backupDb(local.db, backupDir, local.attachmentsDir)
  local.db.$client.close()
  return importRemote(local, device)
}

/** The snapshot is copied first, then verified: the cloud client cannot swap it mid-check. */
function importRemote(local: Local, device: Device): { baseVersion: number; syncedChangeSeq: number } {
  const dir = device.syncDir
  if (!dir || !existsSync(dir)) throw new UserError(t.sync.missingDir)
  const remote = readManifest(dir)
  if (!remote || remote === 'invalid') throw new UserError(t.sync.incomplete)
  if (remote.schemaVersion > local.schemaVersion) throw new UserError(t.sync.newerSchema)
  const copy = join(local.dataDir, 'import.db.tmp')
  try {
    copyFileSync(paths(dir).snapshot, copy)
    if (!isComplete(dir, remote, copy)) throw new UserError(t.sync.incomplete)
    const { changeSeq } = inspectSnapshot(copy)
    restoreFiles(copy, local.dbFile, paths(dir).attachments, local.attachmentsDir)
    return { baseVersion: remote.version, syncedChangeSeq: changeSeq }
  } catch (e) {
    throw toUserError(e)
  } finally {
    rmSync(copy, { force: true })
  }
}

/** Conflict, "keep mine": the synced version becomes a dated backup, then this computer's data is pushed over it. */
export async function keepLocal(local: Local, device: Device, backupDir: string) {
  const dir = device.syncDir
  const remote = dir ? readManifest(dir) : null
  if (!dir || !remote || remote === 'invalid') throw new UserError(t.sync.incomplete)
  try {
    copyFileSync(paths(dir).snapshot, newBackupPath(backupDir))
    copyMissing(paths(dir).attachments, join(backupDir, 'attachments'))
  } catch (e) {
    throw toUserError(e)
  }
  return push(local, { ...device, baseVersion: remote.version })
}

/** Advisory lock: the sync folder lags, so it only warns. Returns the other computer's lock, if any. */
export function takeLock(device: Device): z.infer<typeof LockSchema> | null {
  if (!device.syncDir || !existsSync(device.syncDir)) return null
  const file = paths(device.syncDir).lock
  const current = readLock(file)
  const other = current && current.deviceId !== device.deviceId ? current : null
  writeFileAtomic(
    file,
    JSON.stringify({
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      at: new Date().toISOString(),
    }),
  )
  return other
}

export function releaseLock(device: Device) {
  if (!device.syncDir) return
  const file = paths(device.syncDir).lock
  if (readLock(file)?.deviceId === device.deviceId) rmSync(file)
}

function readLock(file: string) {
  if (!existsSync(file)) return null
  try {
    return LockSchema.safeParse(JSON.parse(readFileSync(file, 'utf8'))).data ?? null
  } catch {
    return null // half-synced lock file: same as no lock, it is only advisory
  }
}
