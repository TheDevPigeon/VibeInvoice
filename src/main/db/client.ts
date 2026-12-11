import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import * as appointments from './appointments/schema'
import * as core from './core/schema'
import * as customers from './customers/schema'
import * as expenses from './expenses/schema'
import * as invoicing from './invoicing/schema'
import * as payments from './payments/schema'
import * as services from './services/schema'
import { getSetting, putSetting } from './core/repo'

export function openDb(file: string) {
  const sqlite = new Database(file)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  return drizzle(sqlite, {
    schema: { ...core, ...customers, ...services, ...invoicing, ...payments, ...appointments, ...expenses },
  })
}
export type Db = ReturnType<typeof openDb>

export const CHANGE_SEQ = 'sync.changeSeq'

/** One business action = one transaction. Bumps the change counter that tells sync there are local changes. */
export function tx<T>(db: Db, fn: () => T): T {
  return db.$client.transaction(() => {
    const result = fn()
    putSetting(db, CHANGE_SEQ, Number(getSetting(db, CHANGE_SEQ) ?? 0) + 1)
    return result
  })()
}
