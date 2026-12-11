import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { t } from '../../core/texts/fr'
import { listBackups, snapshotTo } from '../db/backup'
import { openDb, tx } from '../db/client'
import { getSetting, putSetting } from '../db/core/repo'
import { migrateWithBackup, schemaVersion } from '../db/migrate'
import type { Device } from '../device'
import { importWithBackup, keepLocal, push, readManifest, syncStatus, takeLock, type Local } from './sync'

const MIGRATIONS = join(import.meta.dirname, '../db/migrations')
let root: string
let syncDir: string

/** One simulated computer: its own data folder, backup folder and device.json values. */
type Computer = { local: Local; device: Device; backupDir: string }
async function computer(name: string): Promise<Computer> {
  const dataDir = join(root, name)
  const backupDir = join(root, `${name}-backups`)
  mkdirSync(dataDir)
  mkdirSync(backupDir)
  const dbFile = join(dataDir, 'cea.db')
  const db = openDb(dbFile)
  await migrateWithBackup(db, MIGRATIONS, backupDir, join(dataDir, 'attachments'))
  return {
    local: {
      db,
      dbFile,
      dataDir,
      attachmentsDir: join(dataDir, 'attachments'),
      schemaVersion: schemaVersion(db),
    },
    device: {
      deviceId: crypto.randomUUID(),
      deviceName: name,
      backupDir,
      syncDir,
      pdfDir: null,
      baseVersion: 0,
      syncedChangeSeq: 0,
    },
    backupDir,
  }
}
const write = (c: Computer, key: string, value: unknown) =>
  tx(c.local.db, () => putSetting(c.local.db, key, value))
const pushed = async (c: Computer) => Object.assign(c.device, await push(c.local, c.device))
/** Import then "relaunch": reopen the database like the app does after restarting. */
async function imported(c: Computer) {
  Object.assign(c.device, await importWithBackup(c.local, c.device, c.backupDir))
  c.local.db = openDb(c.local.dbFile)
}

function newest(dir: string) {
  const file = listBackups(dir)[0]?.file
  if (!file) throw new Error(`no backup in ${dir}`)
  return join(dir, file)
}

let a: Computer
let b: Computer
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), 'cea-sync-'))
  syncDir = join(root, 'OneDrive')
  mkdirSync(syncDir)
  a = await computer('Mac')
  b = await computer('PC')
})
afterEach(() => {
  for (const c of [a, b]) if (c.local.db.$client.open) c.local.db.$client.close()
  rmSync(root, { recursive: true, force: true })
})

test('A pushes, B imports the same data and attachments, then both are up to date', async () => {
  write(a, 'company', { name: 'Équipe d’Été 🚗' })
  mkdirSync(a.local.attachmentsDir, { recursive: true })
  writeFileSync(join(a.local.attachmentsDir, 'abc.jpg'), 'photo')
  expect(syncStatus(a.local, a.device).kind).toBe('local-newer')
  await pushed(a)
  expect(syncStatus(a.local, a.device).kind).toBe('up-to-date')

  const status = syncStatus(b.local, b.device)
  expect(status.kind).toBe('import')
  await imported(b)
  expect(getSetting(b.local.db, 'company')).toEqual({ name: 'Équipe d’Été 🚗' })
  expect(readFileSync(join(b.local.attachmentsDir, 'abc.jpg'), 'utf8')).toBe('photo')
  expect(syncStatus(b.local, b.device).kind).toBe('up-to-date')
})

test('a backup of local data is made before every import', async () => {
  write(a, 'company', { name: 'A' })
  await pushed(a)
  write(b, 'note', 'données de B avant import')
  b.device.syncedChangeSeq = 1 // pretend B's change was already synced, so this is a plain import
  await imported(b)
  const before = openDb(newest(b.backupDir))
  expect(getSetting(before, 'note')).toBe('données de B avant import')
  before.$client.close()
})

test('changes on both computers are a conflict; nothing is overwritten', async () => {
  write(a, 'company', { name: 'v1' })
  await pushed(a)
  await imported(b)
  write(a, 'company', { name: 'v2 Mac' })
  await pushed(a)
  write(b, 'company', { name: 'v2 PC' })

  const status = syncStatus(b.local, b.device)
  expect(status.kind).toBe('conflict')
  if (status.kind === 'conflict') {
    expect(status.remote.deviceName).toBe('Mac')
    expect(status.local.deviceName).toBe('PC')
  }
  await expect(push(b.local, b.device)).rejects.toThrow(t.sync.remoteNewer)
  expect(readManifest(syncDir)).toMatchObject({ version: 2, deviceName: 'Mac' })
})

test('conflict, keep this computer: the synced version is kept as a dated backup', async () => {
  write(a, 'company', { name: 'v1' })
  await pushed(a)
  await imported(b)
  write(a, 'company', { name: 'Mac' })
  await pushed(a)
  write(b, 'company', { name: 'PC' })
  const backupsBefore = listBackups(b.backupDir).length

  Object.assign(b.device, await keepLocal(b.local, b.device, b.backupDir))
  expect(readManifest(syncDir)).toMatchObject({ version: 3, deviceName: 'PC' })
  expect(listBackups(b.backupDir).length).toBe(backupsBefore + 1)
  const macCopy = openDb(newest(b.backupDir))
  expect(getSetting(macCopy, 'company')).toEqual({ name: 'Mac' })
  macCopy.$client.close()
  expect(syncStatus(a.local, a.device).kind).toBe('import')
})

test('conflict, keep the synced version: local data is backed up then replaced', async () => {
  write(a, 'company', { name: 'v1' })
  await pushed(a)
  await imported(b)
  write(a, 'company', { name: 'Mac' })
  await pushed(a)
  write(b, 'company', { name: 'PC' })

  await imported(b)
  expect(getSetting(b.local.db, 'company')).toEqual({ name: 'Mac' })
  const pcCopy = openDb(newest(b.backupDir))
  expect(getSetting(pcCopy, 'company')).toEqual({ name: 'PC' })
  pcCopy.$client.close()
})

test('import is refused when the snapshot fingerprint does not match', async () => {
  write(a, 'company', { name: 'A' })
  await pushed(a)
  expect(syncStatus(b.local, b.device).kind).toBe('import')
  writeFileSync(join(syncDir, 'snapshot.db'), 'fichier modifié ou incomplet')
  expect(syncStatus(b.local, b.device).kind).toBe('incomplete') // the remembered fingerprint is not reused
  write(b, 'note', 'intact')
  b.device.syncedChangeSeq = 1
  await expect(importWithBackup(b.local, b.device, b.backupDir)).rejects.toThrow(t.sync.incomplete)
  b.local.db = openDb(b.local.dbFile)
  expect(getSetting(b.local.db, 'note')).toBe('intact')
})

test('partially synced folder (truncated manifest or missing attachment) is not imported', async () => {
  mkdirSync(a.local.attachmentsDir, { recursive: true })
  writeFileSync(join(a.local.attachmentsDir, 'abc.jpg'), 'photo')
  write(a, 'company', { name: 'A' })
  await pushed(a)

  rmSync(join(syncDir, 'attachments', 'abc.jpg'))
  expect(syncStatus(b.local, b.device).kind).toBe('incomplete')

  writeFileSync(join(syncDir, 'attachments', 'abc.jpg'), 'photo')
  const manifest = readFileSync(join(syncDir, 'manifest.json'), 'utf8')
  writeFileSync(join(syncDir, 'manifest.json'), manifest.slice(0, 40))
  expect(syncStatus(b.local, b.device).kind).toBe('incomplete')

  writeFileSync(join(syncDir, 'manifest.json'), manifest)
  expect(syncStatus(b.local, b.device).kind).toBe('import')
})

test('crash while pushing: the other computer never imports a half-written state, the next push repairs it', async () => {
  write(a, 'company', { name: 'v1' })
  await pushed(a)
  write(a, 'company', { name: 'v2' })
  // Crash before the rename: only a temp file is left.
  writeFileSync(join(syncDir, 'snapshot.db.tmp'), 'moitié')
  expect(syncStatus(b.local, b.device).kind).toBe('import')
  // Crash after the snapshot rename but before manifest.json: fingerprint mismatch.
  await snapshotTo(a.local.db, join(syncDir, 'snapshot.db'))
  expect(syncStatus(b.local, b.device).kind).toBe('incomplete')

  await pushed(a) // A still has unsynced changes, so it pushes again at next close
  await imported(b)
  expect(getSetting(b.local.db, 'company')).toEqual({ name: 'v2' })
})

test('a snapshot from a newer schema is refused', async () => {
  write(a, 'company', { name: 'A' })
  await pushed(a)
  const file = join(syncDir, 'manifest.json')
  const m = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...m, schemaVersion: m.schemaVersion + 1 }))
  expect(syncStatus(b.local, b.device).kind).toBe('newer-schema')
  await expect(importWithBackup(b.local, b.device, b.backupDir)).rejects.toThrow(t.sync.newerSchema)
})

test('the lock warns when the app is open on another computer', () => {
  expect(takeLock(a.device)).toBeNull()
  expect(takeLock(b.device)).toMatchObject({ deviceName: 'Mac' })
})
