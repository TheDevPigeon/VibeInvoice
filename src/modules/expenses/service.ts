import type { Bus } from '../../core/bus'
import { UserError } from '../../core/errors'
import type { Settings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { tx, type Db } from '../../main/db/client'
import { getAttachment, insertAttachment } from '../../main/db/core/repo'
import * as repo from '../../main/db/expenses/repo'
import type { StoredFile } from '../../main/files/attachments'
import type { Category, Expense, ExpenseInput, ExpenseYear } from './contract'

const e = t.expenses

/** Public API of the Dépenses module. */
export function createExpensesService(db: Db, bus: Bus, settings: () => Settings) {
  const categories = (): Category[] =>
    repo.listCategories(db).map((c) => ({ id: c.id, name: c.name, archivedAt: c.archivedAt }))

  const toExpense = (r: repo.ExpenseRow, names: Map<string, string>): Expense => {
    const receipt = r.receiptAttachmentId ? getAttachment(db, r.receiptAttachmentId) : undefined
    return {
      id: r.id,
      spentOn: r.spentOn,
      vendor: r.vendor,
      categoryId: r.categoryId,
      categoryName: names.get(r.categoryId) ?? '',
      totalCents: r.totalCents,
      tpsCents: r.tpsCents,
      tvqCents: r.tvqCents,
      method: r.method,
      receipt: receipt
        ? { file: receipt.relativePath.split('/').pop() ?? '', originalName: receipt.originalName }
        : null,
      note: r.note,
    }
  }
  const names = () => new Map(repo.listCategories(db).map((c) => [c.id, c.name]))

  return {
    categories,

    saveCategory(id: string, name: string): Category[] {
      tx(db, () => repo.upsertCategory(db, id, name))
      return categories()
    },

    archiveCategory(id: string, archived: boolean): Category[] {
      tx(db, () => {
        if (!repo.getCategory(db, id)) throw new UserError(e.categoryNotFound)
        repo.setCategoryArchived(db, id, archived)
      })
      return categories()
    },

    /** Records an expense with its receipt (already copied, see main.ts). Same id twice = recorded once. */
    record(input: ExpenseInput, receipt: StoredFile | null): Expense {
      return tx(db, () => {
        const existing = repo.getExpense(db, input.id)
        if (existing) return toExpense(existing, names())
        const category = repo.getCategory(db, input.categoryId)
        if (!category) throw new UserError(e.categoryNotFound)
        if (category.archivedAt) throw new UserError(e.categoryArchived)
        let receiptAttachmentId: string | null = null
        if (receipt) {
          receiptAttachmentId = crypto.randomUUID()
          insertAttachment(db, {
            id: receiptAttachmentId,
            ...receipt,
            ownerType: 'expense',
            ownerId: input.id,
            label: 'receipt',
          })
        }
        const registered = settings().tax.registered
        repo.insertExpense(db, {
          id: input.id,
          spentOn: input.spentOn,
          vendor: input.vendor,
          categoryId: input.categoryId,
          totalCents: input.totalCents,
          // The TPS/TVQ detail exists only for a registered business.
          tpsCents: registered ? input.tpsCents : null,
          tvqCents: registered ? input.tvqCents : null,
          method: input.method,
          receiptAttachmentId,
          note: input.note,
        })
        bus.emit('expenses', 'ExpenseRecorded', { id: input.id, totalCents: input.totalCents })
        const row = repo.getExpense(db, input.id)
        if (!row) throw new UserError(t.errors.unexpected)
        return toExpense(row, names())
      })
    },

    /** Cancels an expense entered by mistake: archived (never deleted), with its receipt; re-enter it if needed. */
    cancel(id: string) {
      tx(db, () => {
        const row = repo.getExpense(db, id)
        if (!row) throw new UserError(e.notFound)
        if (row.archivedAt) return
        repo.archiveExpense(db, id)
        bus.emit('expenses', 'ExpenseCancelled', { id, totalCents: row.totalCents })
      })
    },

    /** Expenses spent in [from, to) (YYYY-MM-DD). */
    between(from: string, to: string): Expense[] {
      const n = names()
      return repo.listExpenses(db, from, to).map((r) => toExpense(r, n))
    },

    /** The year's expenses with totals by category and by month (each total = sum of the rows). */
    year(year: number): ExpenseYear {
      const rows = repo.listExpenses(db, `${year}-01-01`, `${year + 1}-01-01`)
      const n = names()
      const byCategory = new Map<string, number>()
      const byMonth = Array.from({ length: 12 }, (_, i) => ({
        month: `${year}-${String(i + 1).padStart(2, '0')}`,
        totalCents: 0,
      }))
      for (const r of rows) {
        byCategory.set(r.categoryId, (byCategory.get(r.categoryId) ?? 0) + r.totalCents)
        const month = byMonth[Number(r.spentOn.slice(5, 7)) - 1]
        if (month) month.totalCents += r.totalCents
      }
      return {
        rows: rows.map((r) => toExpense(r, n)),
        byCategory: [...byCategory]
          .map(([categoryId, totalCents]) => ({ categoryId, name: n.get(categoryId) ?? '', totalCents }))
          .sort((a, b) => b.totalCents - a.totalCents),
        byMonth,
        totalCents: rows.reduce((sum, r) => sum + r.totalCents, 0),
      }
    },
  }
}
export type ExpensesService = ReturnType<typeof createExpensesService>
