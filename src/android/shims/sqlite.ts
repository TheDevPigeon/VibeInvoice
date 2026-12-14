/**
 * better-sqlite3, as much as Drizzle and the main code use, over Android's own SQLite (a real file, through the
 * Java bridge). Nested transactions use savepoints, exactly like better-sqlite3.
 */
import { fromBase64, isWire, native, SqliteError, toBase64, type Wire } from '../native'

type Param = string | number | boolean | null | Uint8Array | bigint | undefined
type Row = Record<string, unknown>

const toWire = (v: Param): unknown =>
  v instanceof Uint8Array ? { $b64: toBase64(v) } : typeof v === 'bigint' ? Number(v) : (v ?? null)
const fromWire = (v: unknown): unknown => (isWire(v) ? fromBase64((v as Wire).$b64) : v)
const TX = /^\s*(BEGIN|COMMIT|ROLLBACK)\b[^;]*;?\s*$/i

class Statement {
  private arrays = false
  constructor(
    private db: Database,
    private sql: string,
  ) {}

  /** Rows as arrays (Drizzle's mapping for selected fields and joins). */
  raw(on = true) {
    this.arrays = on
    return this
  }
  run(...params: Param[]): { changes: number; lastInsertRowid: number } {
    // Drizzle's migrator opens its own transaction with plain SQL: route it through the savepoint logic.
    const tx = TX.exec(this.sql)?.[1]?.toUpperCase()
    if (tx === 'BEGIN') this.db.begin()
    else if (tx === 'COMMIT') this.db.commit()
    else if (tx === 'ROLLBACK') this.db.rollback()
    else return this.db.exec('run', this.sql, params) as { changes: number; lastInsertRowid: number }
    return { changes: 0, lastInsertRowid: 0 }
  }
  all(...params: Param[]): unknown[] {
    const { columns, rows } = this.db.exec('all', this.sql, params) as {
      columns: string[]
      rows: unknown[][]
    }
    const values = rows.map((r) => r.map(fromWire))
    return this.arrays
      ? values
      : values.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]])) as Row)
  }
  get(...params: Param[]): unknown {
    return this.all(...params)[0]
  }
}

export default class Database {
  static SqliteError = SqliteError
  open = true
  private id: number
  private depth = 0

  constructor(file: string, options: { readonly?: boolean; fileMustExist?: boolean } = {}) {
    this.id = native<number>('db.open', {
      file,
      readonly: !!options.readonly,
      mustExist: !!options.fileMustExist,
    })
  }

  exec(mode: 'run' | 'all', sql: string, params: Param[]): unknown {
    return native('db.exec', { id: this.id, mode, sql, params: params.map(toWire) })
  }
  prepare(sql: string) {
    return new Statement(this, sql)
  }
  pragma(text: string, options: { simple?: boolean } = {}) {
    const rows = this.prepare(`PRAGMA ${text}`).all() as Row[]
    return options.simple ? Object.values(rows[0] ?? {})[0] : rows
  }

  begin() {
    if (this.depth === 0) native('db.begin', { id: this.id })
    else this.exec('run', `SAVEPOINT s${this.depth}`, [])
    this.depth++
  }
  commit() {
    this.depth--
    if (this.depth === 0) native('db.commit', { id: this.id })
    else this.exec('run', `RELEASE s${this.depth}`, [])
  }
  rollback() {
    this.depth--
    if (this.depth === 0) native('db.rollback', { id: this.id })
    else {
      // Leading comment: older Android versions read any statement starting with ROLLBACK as the end of the whole transaction.
      this.exec('run', `/* nested */ ROLLBACK TO s${this.depth}`, [])
      this.exec('run', `RELEASE s${this.depth}`, [])
    }
  }
  transaction<A extends unknown[], R>(fn: (...args: A) => R) {
    const run = (...args: A): R => {
      this.begin()
      try {
        const result = fn(...args)
        this.commit()
        return result
      } catch (e) {
        this.rollback()
        throw e
      }
    }
    return Object.assign(run, { deferred: run, immediate: run, exclusive: run })
  }

  /** Consistent copy of the open database (SQLite's VACUUM INTO). */
  backup(file: string): Promise<void> {
    native('db.vacuumInto', { id: this.id, file })
    return Promise.resolve()
  }
  close() {
    if (this.open) native('db.close', { id: this.id })
    this.open = false
  }
}
