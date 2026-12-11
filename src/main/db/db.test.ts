import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createBus } from '../../core/bus'
import { UserError } from '../../core/errors'
import { defaultSettings, SettingsSchema } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { toUserError } from '../files/fs'
import { backupDb, checkBackup, listBackups, pruneBackups, restoreFiles } from './backup'
import { CHANGE_SEQ, openDb, tx, type Db } from './client'
import { allSettings, appendEvent, eventsOfType, getSetting, putSetting } from './core/repo'
import { exportAll } from './export'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { migrateWithBackup, schemaVersion } from './migrate'

const MIGRATIONS = join(import.meta.dirname, 'migrations')
let dir: string
let dbFile: string
let backups: string
let attachments: string
let db: Db

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'cea-test-'))
  dbFile = join(dir, 'cea.db')
  backups = join(dir, 'backups')
  attachments = join(dir, 'attachments')
  cpSync(MIGRATIONS, join(dir, 'migrations'), { recursive: true })
  for (const d of [backups, attachments]) mkdirSync(d)
  db = openDb(dbFile)
  await migrateWithBackup(db, join(dir, 'migrations'), backups, attachments)
})

afterEach(() => {
  if (db.$client.open) db.$client.close()
  rmSync(dir, { recursive: true, force: true })
})

const dump = (d: Db) => ({ settings: allSettings(d), events: eventsOfType(d, 'Test').length })

test('fresh database is migrated without a pre-migration backup', () => {
  expect(schemaVersion(db)).toBe(readMigrationFiles({ migrationsFolder: MIGRATIONS }).length)
  expect(listBackups(backups)).toEqual([])
})

test('pending migration on an existing database makes a backup first', async () => {
  const folder = join(dir, 'migrations')
  const journal = JSON.parse(readFileSync(join(folder, 'meta/_journal.json'), 'utf8'))
  const last = journal.entries.at(-1)
  const before = journal.entries.length
  journal.entries.push({ ...last, idx: before, when: last.when + 1, tag: '9999_test' })
  writeFileSync(join(folder, 'meta/_journal.json'), JSON.stringify(journal))
  writeFileSync(join(folder, '9999_test.sql'), 'CREATE TABLE `extra` (`id` text PRIMARY KEY NOT NULL);')

  expect(await migrateWithBackup(db, folder, backups, attachments)).toBe(before + 1)
  expect(schemaVersion(db)).toBe(before + 1)
  expect(listBackups(backups)).toHaveLength(1)
})

test('tx commits and bumps the change counter, or rolls everything back', () => {
  tx(db, () => putSetting(db, 'a', 1))
  expect(getSetting(db, CHANGE_SEQ)).toBe(1)
  expect(() =>
    tx(db, () => {
      putSetting(db, 'a', 2)
      throw new Error('boom')
    }),
  ).toThrow('boom')
  expect(getSetting(db, 'a')).toBe(1)
  expect(getSetting(db, CHANGE_SEQ)).toBe(1)
})

test('every default setting can be saved and read back', () => {
  tx(db, () => {
    for (const [key, value] of Object.entries(defaultSettings)) putSetting(db, key, value)
  })
  expect(SettingsSchema.parse({ ...defaultSettings, ...allSettings(db) })).toEqual(defaultSettings)
})

test('a failing listener rolls back the action and its event', () => {
  const bus = createBus((type, module, payload) => appendEvent(db, type, module, payload))
  bus.on('SettingsChanged', () => {
    throw new Error('listener failed')
  })
  expect(() =>
    tx(db, () => {
      putSetting(db, 'a', 1)
      bus.emit('core', 'SettingsChanged', {})
    }),
  ).toThrow('listener failed')
  expect(getSetting(db, 'a')).toBeUndefined()
  expect(eventsOfType(db, 'SettingsChanged')).toHaveLength(0)
})

test('backup then restore gives back exactly the same data and attachments', async () => {
  tx(db, () => {
    putSetting(db, 'company', { name: 'Équipe d’Été 🚗', note: "l'apostrophe" })
    appendEvent(db, 'Test', 'core', { n: 1 })
  })
  writeFileSync(join(attachments, 'abc123.jpg'), 'photo')
  const before = dump(db)
  const file = await backupDb(db, backups, attachments)

  tx(db, () => {
    putSetting(db, 'company', { name: 'Changé' })
    appendEvent(db, 'Test', 'core', { n: 2 })
  })
  rmSync(join(attachments, 'abc123.jpg'))
  db.$client.close()

  restoreFiles(file, dbFile, join(backups, 'attachments'), attachments)
  db = openDb(dbFile)
  expect(dump(db)).toEqual(before)
  expect(readFileSync(join(attachments, 'abc123.jpg'), 'utf8')).toBe('photo')
})

test('backup to a missing folder fails clearly and leaves nothing behind', async () => {
  rmSync(backups, { recursive: true })
  await expect(backupDb(db, backups, attachments)).rejects.toThrow(t.backup.folderMissing)
  expect(existsSync(backups)).toBe(false)
})

test('restoring a corrupt backup is refused and the database is untouched', () => {
  tx(db, () => putSetting(db, 'a', 1))
  const bad = join(backups, 'cea-20260101-000000-000.db')
  writeFileSync(bad, 'pas une base')
  // Checked while the live database is still open: a refusal never leaves the app without data.
  expect(() => checkBackup(bad)).toThrow(t.backup.corrupt)
  expect(() => checkBackup(join(backups, 'absent.db'))).toThrow(t.backup.notFound)
  db.$client.close()
  expect(() => restoreFiles(bad, dbFile, join(backups, 'attachments'), attachments)).toThrow(t.backup.corrupt)
  db = openDb(dbFile)
  expect(getSetting(db, 'a')).toBe(1)
})

test('two backups in the same second never overwrite each other', async () => {
  const now = new Date(2026, 0, 1)
  await backupDb(db, backups, attachments, now)
  await backupDb(db, backups, attachments, now)
  expect(listBackups(backups)).toHaveLength(2)
})

test('a temp file left by a crash does not block the next backup', async () => {
  const now = new Date(2026, 0, 1)
  writeFileSync(join(backups, 'cea-20260101-000000-000.db.tmp'), 'moitié')
  await backupDb(db, backups, attachments, now)
  expect(listBackups(backups)).toHaveLength(1)
})

test('prune keeps the N most recent backups', async () => {
  for (let i = 1; i <= 4; i++) await backupDb(db, backups, attachments, new Date(2026, 0, i))
  pruneBackups(backups, 2)
  expect(listBackups(backups).map((b) => b.file)).toEqual([
    'cea-20260104-000000-000.db',
    'cea-20260103-000000-000.db',
  ])
})

test('disk errors become clear French messages', () => {
  const err = (code: string) => Object.assign(new Error(code), { code })
  expect((toUserError(err('ENOSPC')) as UserError).message).toBe(t.errors.diskFull)
  expect(toUserError(err('ENOSPC'))).toBeInstanceOf(UserError)
  const other = new Error('x')
  expect(toUserError(other)).toBe(other)
})

test('export writes one CSV per table with BOM, plus JSON', () => {
  tx(db, () => putSetting(db, 'company', { name: 'Éric' }))
  const out = exportAll(db, dir)
  expect(readdirSync(out)).toEqual(expect.arrayContaining(['event_log.csv', 'export.json', 'settings.csv']))
  expect(readFileSync(join(out, 'settings.csv'), 'utf8')).toMatch(/^\uFEFFkey;value;updated_at/)
  expect(readFileSync(join(out, 'settings.csv'), 'utf8')).toContain('Éric')
})
