import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  max,
  ne,
  sql,
  sum,
  type SQL,
} from 'drizzle-orm'
import type { Db } from '../client'
import { invoiceLines, invoices } from './schema'

export type DocumentRow = typeof invoices.$inferSelect
export type LineRow = typeof invoiceLines.$inferSelect
export type Kind = DocumentRow['kind']
export type Status = DocumentRow['status']
type Totals = Pick<
  DocumentRow,
  'subtotalCents' | 'discountCents' | 'taxableBaseCents' | 'tpsCents' | 'tvqCents' | 'totalCents'
>
export type DraftFields = Pick<
  DocumentRow,
  'id' | 'kind' | 'customerId' | 'vehicleId' | 'quoteId' | 'creditedInvoiceId' | 'notes'
> &
  Totals
export type NewLine = Omit<
  LineRow,
  'id' | 'createdAt' | 'updatedAt' | 'archivedAt' | 'invoiceId' | 'position'
>

const now = () => new Date().toISOString()

export const getDocument = (db: Db, id: string) => db.select().from(invoices).where(eq(invoices.id, id)).get()

export const linesOf = (db: Db, invoiceId: string) =>
  db
    .select()
    .from(invoiceLines)
    .where(and(eq(invoiceLines.invoiceId, invoiceId), isNull(invoiceLines.archivedAt)))
    .orderBy(asc(invoiceLines.position))
    .all()

/** Insert a new draft; same id twice (double click) does nothing. */
export function insertDraft(db: Db, row: DraftFields) {
  const t = now()
  db.insert(invoices)
    .values({ ...row, status: 'draft', createdAt: t, updatedAt: t })
    .onConflictDoNothing()
    .run()
}

/** Updates a draft only: returns false if the document is no longer a draft. */
export function updateDraft(db: Db, row: Omit<DraftFields, 'kind' | 'quoteId' | 'creditedInvoiceId'>) {
  const { id, ...set } = row
  const r = db
    .update(invoices)
    .set({ ...set, updatedAt: now() })
    .where(and(eq(invoices.id, id), eq(invoices.status, 'draft')))
    .run()
  return r.changes === 1
}

/** Old lines are archived, new ones written: lines are never updated in place nor deleted. */
export function replaceLines(db: Db, invoiceId: string, lines: NewLine[]) {
  const t = now()
  db.update(invoiceLines)
    .set({ archivedAt: t, updatedAt: t })
    .where(and(eq(invoiceLines.invoiceId, invoiceId), isNull(invoiceLines.archivedAt)))
    .run()
  lines.forEach((l, position) =>
    db
      .insert(invoiceLines)
      .values({ ...l, id: crypto.randomUUID(), invoiceId, position, createdAt: t, updatedAt: t })
      .run(),
  )
}

/** Next number for a kind and year: MAX + 1. Called inside the finalizing transaction, so never a gap. */
export function nextSeq(db: Db, kind: Kind, year: number): number {
  const row = db
    .select({ seq: max(invoices.numberSeq) })
    .from(invoices)
    .where(and(eq(invoices.kind, kind), eq(invoices.numberYear, year)))
    .get()
  return (row?.seq ?? 0) + 1
}

export function finalize(
  db: Db,
  id: string,
  fields: Pick<
    DocumentRow,
    | 'status'
    | 'numberYear'
    | 'numberSeq'
    | 'number'
    | 'issuedOn'
    | 'dueOn'
    | 'taxSnapshot'
    | 'billingSnapshot'
  > &
    Totals,
) {
  const r = db
    .update(invoices)
    .set({ ...fields, updatedAt: now() })
    .where(and(eq(invoices.id, id), eq(invoices.status, 'draft')))
    .run()
  return r.changes === 1
}

export function setStatus(db: Db, id: string, status: Status) {
  db.update(invoices).set({ status, updatedAt: now() }).where(eq(invoices.id, id)).run()
}

export function setPaid(db: Db, id: string, paidCents: number, status: Status) {
  db.update(invoices).set({ paidCents, status, updatedAt: now() }).where(eq(invoices.id, id)).run()
}

export function setCredited(db: Db, id: string, creditedCents: number, status: Status) {
  db.update(invoices).set({ creditedCents, status, updatedAt: now() }).where(eq(invoices.id, id)).run()
}

export function setArchived(db: Db, id: string, archived: boolean) {
  db.update(invoices)
    .set({ archivedAt: archived ? now() : null, updatedAt: now() })
    .where(eq(invoices.id, id))
    .run()
}

export function listDocuments(
  db: Db,
  f: { kind?: Kind; statuses?: Status[]; customerId?: string; archived: boolean },
) {
  const where: SQL[] = [f.archived ? isNotNull(invoices.archivedAt) : isNull(invoices.archivedAt)]
  if (f.kind) where.push(eq(invoices.kind, f.kind))
  if (f.statuses) where.push(inArray(invoices.status, f.statuses))
  if (f.customerId) where.push(eq(invoices.customerId, f.customerId))
  return db
    .select()
    .from(invoices)
    .where(and(...where))
    .orderBy(desc(invoices.createdAt))
    .all()
}

export const invoiceFromQuote = (db: Db, quoteId: string) =>
  db
    .select()
    .from(invoices)
    .where(and(eq(invoices.quoteId, quoteId), isNull(invoices.archivedAt)))
    .get()

export const creditNotesOf = (db: Db, invoiceId: string) =>
  db.select().from(invoices).where(eq(invoices.creditedInvoiceId, invoiceId)).all()

/** Number contains `q` (characters `%` and `_` are taken literally). */
export const searchByNumber = (db: Db, q: string, limit: number) =>
  db
    .select()
    .from(invoices)
    .where(sql`${invoices.number} LIKE ${`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`} ESCAPE '\\'`)
    .orderBy(desc(invoices.createdAt))
    .limit(limit)
    .all()

/** Finalized invoices and credit notes issued in [from, to) (YYYY-MM-DD). Finalized documents always have a billing snapshot. */
export const listIssued = (db: Db, from: string, to: string) =>
  db
    .select()
    .from(invoices)
    .where(
      and(
        inArray(invoices.kind, ['invoice', 'credit_note']),
        ne(invoices.status, 'draft'),
        gte(invoices.issuedOn, from),
        lt(invoices.issuedOn, to),
      ),
    )
    .orderBy(asc(invoices.issuedOn), asc(invoices.number))
    .all()

/** Sales by catalogue service on finalized invoices issued in [from, to): best sellers (by amount) first. */
export const serviceSales = (db: Db, from: string, to: string, limit: number) =>
  db
    .select({
      serviceId: sql<string>`${invoiceLines.serviceId}`,
      name: sql<string>`max(${invoiceLines.description})`,
      quantity: sql<number>`sum(${invoiceLines.quantity})`,
      cents: sql<number>`sum(${invoiceLines.lineTotalCents})`,
    })
    .from(invoiceLines)
    .innerJoin(invoices, eq(invoiceLines.invoiceId, invoices.id))
    .where(
      and(
        eq(invoices.kind, 'invoice'),
        ne(invoices.status, 'draft'),
        gte(invoices.issuedOn, from),
        lt(invoices.issuedOn, to),
        isNull(invoiceLines.archivedAt),
        isNotNull(invoiceLines.serviceId),
      ),
    )
    .groupBy(invoiceLines.serviceId)
    .orderBy(desc(sum(invoiceLines.lineTotalCents)))
    .limit(limit)
    .all()

/** Loi 25: empties the notes of a customer's drafts (finalized documents are immutable). */
export function clearDraftNotes(db: Db, customerId: string) {
  db.update(invoices)
    .set({ notes: '', updatedAt: now() })
    .where(and(eq(invoices.customerId, customerId), eq(invoices.status, 'draft')))
    .run()
}
