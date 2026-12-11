import { and, asc, desc, eq, gte, lt, max } from 'drizzle-orm'
import type { Db } from '../client'
import { expenseCategories, expenses } from './schema'

export type ExpenseRow = typeof expenses.$inferSelect
export type CategoryRow = typeof expenseCategories.$inferSelect

const now = () => new Date().toISOString()

export const listCategories = (db: Db) =>
  db.select().from(expenseCategories).orderBy(asc(expenseCategories.position)).all()
export const getCategory = (db: Db, id: string) =>
  db.select().from(expenseCategories).where(eq(expenseCategories.id, id)).get()

export function upsertCategory(db: Db, id: string, name: string) {
  const t = now()
  const position =
    (db
      .select({ p: max(expenseCategories.position) })
      .from(expenseCategories)
      .get()?.p ?? 0) + 1
  db.insert(expenseCategories)
    .values({ id, name, position, createdAt: t, updatedAt: t })
    .onConflictDoUpdate({ target: expenseCategories.id, set: { name, updatedAt: t } })
    .run()
}

export function setCategoryArchived(db: Db, id: string, archived: boolean) {
  db.update(expenseCategories)
    .set({ archivedAt: archived ? now() : null, updatedAt: now() })
    .where(eq(expenseCategories.id, id))
    .run()
}

export const getExpense = (db: Db, id: string) => db.select().from(expenses).where(eq(expenses.id, id)).get()

// The id is chosen by the UI: a double click inserts nothing the second time.
export function insertExpense(db: Db, row: Omit<ExpenseRow, 'createdAt' | 'updatedAt' | 'archivedAt'>) {
  const t = now()
  db.insert(expenses)
    .values({ ...row, createdAt: t, updatedAt: t })
    .onConflictDoNothing()
    .run()
}

/** Expenses spent in [from, to) (YYYY-MM-DD), newest first. */
export const listExpenses = (db: Db, from: string, to: string) =>
  db
    .select()
    .from(expenses)
    .where(and(gte(expenses.spentOn, from), lt(expenses.spentOn, to)))
    .orderBy(desc(expenses.spentOn), desc(expenses.createdAt))
    .all()
