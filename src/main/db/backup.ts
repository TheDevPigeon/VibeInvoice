import Database from 'better-sqlite3'
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { BACKUP_NAME, type BackupFile } from '../../core/contract'
import { UserError } from '../../core/errors'
import { t } from '../../core/texts/fr'
import { toUserError } from '../files/fs'
import type { Db } from './client'

const pad = (n: number) => String(n).padStart(2, '0')
const stamp = (d: Date) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`

function isIntact(file: string): boolean {
  const db = new Database(file, { readonly: true, fileMustExist: true })
  try {
    return db.pragma('integrity_check', { simple: true }) === 'ok'
  } finally {
    db.close()
  }
}

/** Attachments are immutable and named by hash: copy only the ones the target lacks. */
function copyMissing(fromDir: string, toDir: string) {
  if (!existsSync(fromDir)) return
  mkdirSync(toDir, { recursive: true })
  for (const name of readdirSync(fromDir)) {
    if (!existsSync(join(toDir, name))) copyFileSync(join(fromDir, name), join(toDir, name))
  }
}

/** Consistent online copy of the database (+ attachments), verified before it gets its final name. */
export async function backupDb(
  db: Db,
  dir: string,
  attachmentsDir: string,
  now = new Date(),
): Promise<string> {
  if (!existsSync(dir)) throw new UserError(t.backup.folderMissing)
  const file = join(dir, `cea-${stamp(now)}.db`)
  const tmp = `${file}.tmp`
  try {
    await db.$client.backup(tmp)
    if (!isIntact(tmp)) throw new Error('integrity_check failed on fresh backup')
    renameSync(tmp, file)
    copyMissing(attachmentsDir, join(dir, 'attachments'))
  } catch (e) {
    rmSync(tmp, { force: true })
    throw toUserError(e)
  }
  return file
}

export function listBackups(dir: string): BackupFile[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => BACKUP_NAME.test(f))
    .sort()
    .reverse()
    .map((file) => ({ file, at: statSync(join(dir, file)).mtime.toISOString() }))
}

/** Keeps the `keep` most recent backups. Shared attachments are never pruned. */
export function pruneBackups(dir: string, keep: number) {
  for (const { file } of listBackups(dir).slice(keep)) rmSync(join(dir, file))
}

/**
 * Replaces the database file with a backup. The caller must have backed up and closed the live database first.
 * WAL/SHM files of the old database are removed so SQLite cannot replay them onto the restored file.
 */
export function restoreFiles(
  backupFile: string,
  dbFile: string,
  backupAttachmentsDir: string,
  attachmentsDir: string,
) {
  if (!existsSync(backupFile)) throw new UserError(t.backup.notFound)
  if (!isIntact(backupFile)) throw new UserError(t.backup.corrupt)
  const tmp = `${dbFile}.tmp`
  try {
    copyFileSync(backupFile, tmp)
    rmSync(`${dbFile}-wal`, { force: true })
    rmSync(`${dbFile}-shm`, { force: true })
    renameSync(tmp, dbFile)
    copyMissing(backupAttachmentsDir, attachmentsDir)
  } catch (e) {
    rmSync(tmp, { force: true })
    throw toUserError(e)
  }
}
