import { z } from 'zod'
import type { Inputs } from '../../core/contract'
import { PAYMENT_METHODS, type PaymentMethod } from '../payments/contract'

const id = z.uuid()
const text = (max: number) => z.string().trim().max(max)
const cents = z.number().int().min(0).max(100_000_000)

/** A receipt already copied into the data folder by `expenses.chooseReceipt` (named by its SHA-256). */
const Receipt = z.object({
  file: z.string().regex(/^[a-f0-9]{64}\.(jpg|png|pdf)$/),
  originalName: text(255),
})
export type Receipt = z.output<typeof Receipt>

export const ExpenseInput = z
  .object({
    id,
    spentOn: z.iso.date(),
    vendor: text(200).min(1, 'Indique le fournisseur.'),
    categoryId: id,
    totalCents: cents.min(1, 'Montant invalide : indique un montant plus grand que 0.'),
    /** Only when registered for taxes; null otherwise. */
    tpsCents: cents.nullable(),
    tvqCents: cents.nullable(),
    method: z.enum(PAYMENT_METHODS),
    receipt: Receipt.nullable(),
    note: text(2000),
  })
  .refine((e) => (e.tpsCents ?? 0) + (e.tvqCents ?? 0) < e.totalCents, {
    message: 'Les taxes ne peuvent pas dépasser le montant total.',
  })
export type ExpenseInput = z.input<typeof ExpenseInput>

export type Expense = {
  id: string
  spentOn: string
  vendor: string
  categoryId: string
  categoryName: string
  totalCents: number
  tpsCents: number | null
  tvqCents: number | null
  method: PaymentMethod
  receipt: Receipt | null
  note: string
}
export type Category = { id: string; name: string; archivedAt: string | null }
export type ExpenseYear = {
  rows: Expense[]
  byCategory: { categoryId: string; name: string; totalCents: number }[]
  /** 12 months, January first ('2026-01'). */
  byMonth: { month: string; totalCents: number }[]
  totalCents: number
}

declare module '../../core/contract' {
  interface Channels {
    'expenses.year': { input: { year: number }; output: ExpenseYear }
    'expenses.save': { input: ExpenseInput; output: Expense }
    'expenses.cancel': { input: { id: string }; output: null }
    'expenses.chooseReceipt': { input: undefined; output: Receipt | null }
    'expenses.openReceipt': { input: { file: string }; output: null }
    'expenses.categories': { input: undefined; output: Category[] }
    'categories.save': { input: { id: string; name: string }; output: Category[] }
    'categories.archive': { input: { id: string; archived: boolean }; output: Category[] }
  }
}

export const expensesInputs: Inputs<
  | 'expenses.year'
  | 'expenses.save'
  | 'expenses.cancel'
  | 'expenses.chooseReceipt'
  | 'expenses.openReceipt'
  | 'expenses.categories'
  | 'categories.save'
  | 'categories.archive'
> = {
  'expenses.year': z.object({ year: z.number().int().min(2000).max(2100) }),
  'expenses.save': ExpenseInput,
  'expenses.cancel': z.object({ id }),
  'expenses.chooseReceipt': z.undefined(),
  'expenses.openReceipt': Receipt.pick({ file: true }),
  'expenses.categories': z.undefined(),
  'categories.save': z.object({ id, name: text(60).min(1, 'Indique le nom de la catégorie.') }),
  'categories.archive': z.object({ id, archived: z.boolean() }),
}
