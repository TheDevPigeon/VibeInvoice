import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBus } from '../../core/bus'
import { openDb } from './client'
import { appendEvent } from './core/repo'
import { migrateWithBackup } from './migrate'

/** Fresh migrated database in a temp folder, fictive data only. Call cleanup() in afterEach. */
export async function testDb() {
  const dir = mkdtempSync(join(tmpdir(), 'cea-test-'))
  const dbFile = join(dir, 'cea.db')
  const db = openDb(dbFile)
  await migrateWithBackup(db, join(import.meta.dirname, 'migrations'), dir, join(dir, 'attachments'))
  const bus = createBus((type, module, payload) => appendEvent(db, type, module, payload))
  const cleanup = () => {
    if (db.$client.open) db.$client.close()
    rmSync(dir, { recursive: true, force: true })
  }
  return { db, dbFile, dir, bus, cleanup }
}
