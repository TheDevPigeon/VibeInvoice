import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import type { Db } from './client'
import { backupDb } from './backup'

/** Schema version = number of applied migrations (migrations are never edited or removed). */
export function schemaVersion(db: Db): number {
  const exists = db.$client
    .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'")
    .get()
  if (!exists) return 0
  return (db.$client.prepare('SELECT count(*) AS n FROM __drizzle_migrations').get() as { n: number }).n
}

/** Backs up an existing database before applying pending migrations. Returns the new schema version. */
export async function migrateWithBackup(
  db: Db,
  migrationsFolder: string,
  backupDir: string,
  attachmentsDir: string,
) {
  const total = readMigrationFiles({ migrationsFolder }).length
  const applied = schemaVersion(db)
  if (applied > 0 && applied < total) await backupDb(db, backupDir, attachmentsDir)
  migrate(db, { migrationsFolder })
  return total
}
