import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { toCsv } from '../../shared/csv'
import { toUserError } from '../files/fs'
import type { Db } from './client'

/** Full export: one CSV per table + export.json with everything. Returns the created folder. */
export function exportAll(db: Db, parentDir: string, now = new Date()): string {
  const dir = join(parentDir, `cea-export-${now.toISOString().slice(0, 19).replace(/[:T]/g, '-')}`)
  const tables = db.$client
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%' ORDER BY name",
    )
    .all() as { name: string }[]
  const all: Record<string, unknown[]> = {}
  try {
    mkdirSync(dir, { recursive: true })
    for (const { name } of tables) {
      const columns = (db.$client.prepare(`PRAGMA table_info("${name}")`).all() as { name: string }[]).map(
        (c) => c.name,
      )
      const rows = db.$client.prepare(`SELECT * FROM "${name}"`).all() as Record<string, unknown>[]
      all[name] = rows
      writeFileSync(join(dir, `${name}.csv`), toCsv(rows, columns))
    }
    writeFileSync(join(dir, 'export.json'), JSON.stringify(all, null, 2))
  } catch (e) {
    throw toUserError(e)
  }
  return dir
}
