import { and, desc, eq, gte, isNull, lt, or, sum } from 'drizzle-orm'
import type { Db } from '../client'
import { payments } from './schema'

export type PaymentRow = typeof payments.$inferSelect

const now = () => new Date().toISOString()

export const getPayment = (db: Db, id: string) => db.select().from(payments).where(eq(payments.id, id)).get()

export function insertPayment(
  db: Db,
  row: Omit<PaymentRow, 'createdAt' | 'updatedAt' | 'archivedAt' | 'metadata'>,
) {
  const t = now()
  return db
    .insert(payments)
    .values({ ...row, createdAt: t, updatedAt: t })
    .returning()
    .get()
}

/** A payment entered by mistake: kept, archived, and no longer read or counted anywhere. */
export function archivePayment(db: Db, id: string) {
  const t = now()
  db.update(payments).set({ archivedAt: t, updatedAt: t }).where(eq(payments.id, id)).run()
}

const kept = isNull(payments.archivedAt)

/** Payments of a document: received on an invoice, deposits on a quote, refunds of a credit note. */
export const paymentsOf = (db: Db, documentId: string) =>
  db
    .select()
    .from(payments)
    .where(
      and(
        kept,
        or(
          eq(payments.invoiceId, documentId),
          eq(payments.quoteId, documentId),
          eq(payments.creditNoteId, documentId),
          eq(payments.appointmentId, documentId),
        ),
      ),
    )
    .orderBy(desc(payments.receivedOn), desc(payments.createdAt))
    .all()

/** All payments, or those received in [from, to) (YYYY-MM-DD), newest first. */
export const listPayments = (db: Db, range?: { from: string; to: string }) =>
  db
    .select()
    .from(payments)
    .where(and(kept, range && and(gte(payments.receivedOn, range.from), lt(payments.receivedOn, range.to))))
    .orderBy(desc(payments.receivedOn), desc(payments.createdAt))
    .all()

type IdColumn =
  | typeof payments.invoiceId
  | typeof payments.quoteId
  | typeof payments.creditNoteId
  | typeof payments.appointmentId
const total = (db: Db, column: IdColumn, id: string) =>
  Number(
    db
      .select({ n: sum(payments.amountCents) })
      .from(payments)
      .where(and(kept, eq(column, id)))
      .get()?.n ?? 0,
  )
export const totalForInvoice = (db: Db, id: string) => total(db, payments.invoiceId, id)
export const totalForQuote = (db: Db, id: string) => total(db, payments.quoteId, id)
export const totalForCreditNote = (db: Db, id: string) => total(db, payments.creditNoteId, id)
export const totalForAppointment = (db: Db, id: string) => total(db, payments.appointmentId, id)

/** Deposits of a quote or an appointment follow the invoice made from it. */
export function linkDeposits(
  db: Db,
  from: { quoteId: string } | { appointmentId: string },
  invoiceId: string,
) {
  const where =
    'quoteId' in from ? eq(payments.quoteId, from.quoteId) : eq(payments.appointmentId, from.appointmentId)
  db.update(payments).set({ invoiceId, updatedAt: now() }).where(where).run()
}
