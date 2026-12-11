import Database from 'better-sqlite3'
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { BACKUP_NAME, type BackupFile } from '../../core/contract'
import { UserError } from '../../core/errors'
import { t } from '../../core/texts/fr'
import { toUserError } from '../files/fs'
import { CHANGE_SEQ, type Db } from './client'

const pad = (n: number) => String(n).padStart(2, '0')
const stamp = (d: Date) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${String(d.getMilliseconds()).padStart(3, '0')}`

/** A backup file name that does not exist yet: two backups never overwrite each other. */
export function newBackupPath(dir: string, now = new Date()): string {
  let t = now.getTime()
  while (existsSync(join(dir, `cea-${stamp(new Date(t))}.db`))) t++
  return join(dir, `cea-${stamp(new Date(t))}.db`)
}

function isIntact(file: string): boolean {
  let db: Database.Database | undefined
  try {
    db = new Database(file, { readonly: true, fileMustExist: true })
    return db.pragma('integrity_check', { simple: true }) === 'ok'
  } catch (e) {
    if (e instanceof Database.SqliteError) return false // not a database, or damaged
    throw e
  } finally {
    db?.close()
  }
}

/** Throws a clear message unless `file` is an intact database. Call it before closing the live database. */
export function checkBackup(file: string) {
  if (!existsSync(file)) throw new UserError(t.backup.notFound)
  if (!isIntact(file)) throw new UserError(t.backup.corrupt)
}

/** Attachments are immutable and named by hash: copy only the ones the target lacks. */
export function copyMissing(fromDir: string, toDir: string) {
  if (!existsSync(fromDir)) return
  mkdirSync(toDir, { recursive: true })
  for (const name of readdirSync(fromDir)) {
    if (!existsSync(join(toDir, name))) copyFileSync(join(fromDir, name), join(toDir, name))
  }
}

/** Consistent online copy of the live database, verified before it gets its final name. */
export async function snapshotTo(db: Db, file: string) {
  const tmp = `${file}.tmp`
  try {
    rmSync(tmp, { force: true }) // leftover of a crash: SQLite cannot back up onto it
    await db.$client.backup(tmp)
    if (!isIntact(tmp)) throw new Error('integrity_check failed on fresh snapshot')
    renameSync(tmp, file)
  } catch (e) {
    rmSync(tmp, { force: true })
    throw toUserError(e)
  }
}

/** Change counter and row counts of a database file, read without touching the live database. */
export function inspectSnapshot(file: string): { changeSeq: number; counts: Record<string, number> } {
  const db = new Database(file, { readonly: true, fileMustExist: true })
  try {
    const seq = db.prepare('SELECT value FROM settings WHERE key = ?').get(CHANGE_SEQ) as
      { value: string } | undefined
    const tables = db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%'",
      )
      .all() as { name: string }[]
    const counts = Object.fromEntries(
      tables.map(({ name }) => [
        name,
        (db.prepare(`SELECT count(*) AS n FROM "${name}"`).get() as { n: number }).n,
      ]),
    )
    return { changeSeq: seq ? Number(JSON.parse(seq.value)) : 0, counts }
  } finally {
    db.close()
  }
}

/** Database + attachments copied to the backup folder. */
export async function backupDb(
  db: Db,
  dir: string,
  attachmentsDir: string,
  now = new Date(),
): Promise<string> {
  if (!existsSync(dir)) throw new UserError(t.backup.folderMissing)
  const file = newBackupPath(dir, now)
  await snapshotTo(db, file)
  try {
    copyMissing(attachmentsDir, join(dir, 'attachments'))
  } catch (e) {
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
  checkBackup(backupFile)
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
