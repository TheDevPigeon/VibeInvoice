import { and, asc, eq, isNull } from 'drizzle-orm'
import type { Db } from '../client'
import { attachments, eventLog, settings } from './schema'

export const allSettings = (db: Db): Record<string, unknown> =>
  Object.fromEntries(
    db
      .select()
      .from(settings)
      .all()
      .map((r) => [r.key, r.value]),
  )

export const getSetting = (db: Db, key: string): unknown =>
  db.select().from(settings).where(eq(settings.key, key)).get()?.value

export function putSetting(db: Db, key: string, value: unknown) {
  const updatedAt = new Date().toISOString()
  db.insert(settings)
    .values({ key, value, updatedAt })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt } })
    .run()
}

export function appendEvent(db: Db, type: string, module: string, payload: unknown) {
  db.insert(eventLog)
    .values({ id: crypto.randomUUID(), type, module, payload, occurredAt: new Date().toISOString() })
    .run()
}

export const eventsOfType = (db: Db, type: string) =>
  db.select().from(eventLog).where(eq(eventLog.type, type)).all()

export const settingUpdatedAt = (db: Db, key: string): string | null =>
  db.select().from(settings).where(eq(settings.key, key)).get()?.updatedAt ?? null

export type AttachmentRow = typeof attachments.$inferSelect

export function insertAttachment(db: Db, row: Omit<AttachmentRow, 'createdAt' | 'updatedAt' | 'archivedAt'>) {
  const t = new Date().toISOString()
  db.insert(attachments)
    .values({ ...row, createdAt: t, updatedAt: t })
    .run()
}

export const getAttachment = (db: Db, id: string) =>
  db.select().from(attachments).where(eq(attachments.id, id)).get()

export const attachmentsOf = (db: Db, ownerType: AttachmentRow['ownerType'], ownerId: string) =>
  db
    .select()
    .from(attachments)
    .where(
      and(
        eq(attachments.ownerType, ownerType),
        eq(attachments.ownerId, ownerId),
        isNull(attachments.archivedAt),
      ),
    )
    .orderBy(asc(attachments.createdAt))
    .all()

export function archiveAttachment(db: Db, id: string) {
  const t = new Date().toISOString()
  db.update(attachments).set({ archivedAt: t, updatedAt: t }).where(eq(attachments.id, id)).run()
}
