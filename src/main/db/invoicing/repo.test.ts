import { sql } from 'drizzle-orm'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { testDb } from '../testing'
import * as repo from './repo'

// The database itself refuses to change a finalized document, whatever code (or future script) tries.
let env: Awaited<ReturnType<typeof testDb>>
const customerId = crypto.randomUUID()
const t = '2026-12-11T00:00:00.000Z'
const totals = {
  subtotalCents: 100,
  discountCents: 0,
  taxableBaseCents: 100,
  tpsCents: 0,
  tvqCents: 0,
  totalCents: 100,
}
const line = {
  serviceId: null,
  description: 'x',
  quantity: 1,
  unitPriceCents: 100,
  discountType: null,
  discountValue: 0,
  taxable: true,
  lineTotalCents: 100,
}

const newDoc = (id = crypto.randomUUID()) => {
  repo.insertDraft(env.db, {
    id,
    kind: 'invoice',
    customerId,
    vehicleId: null,
    quoteId: null,
    creditedInvoiceId: null,
    notes: '',
    ...totals,
  })
  repo.replaceLines(env.db, id, [line])
  return id
}
const finalize = (id: string, seq: number) =>
  repo.finalize(env.db, id, {
    status: 'sent',
    numberYear: 2026,
    numberSeq: seq,
    number: `2026-${seq}`,
    issuedOn: '2026-12-11',
    dueOn: '2026-12-11',
    taxSnapshot: null,
    billingSnapshot: null,
    ...totals,
  })

beforeEach(async () => {
  env = await testDb()
  env.db
    .run(sql`INSERT INTO customers (id, created_at, updated_at, name, company_name, email, phone, address, notes, search_text)
    VALUES (${customerId}, ${t}, ${t}, 'Client Fictif', '', '', '', '', '', '')`)
})
afterEach(() => env.cleanup())

const fails = (fn: () => unknown, pattern: RegExp) => {
  let error: unknown = null
  try {
    fn()
  } catch (e) {
    error = e
  }
  // Drizzle wraps the SQLite error: its message is in `cause`.
  expect(String((error as { cause?: unknown } | null)?.cause ?? error)).toMatch(pattern)
}

test('a finalized document cannot be changed, reverted to draft, deleted, nor can its lines', () => {
  const id = newDoc()
  expect(finalize(id, 1)).toBe(true)
  fails(() => env.db.run(sql`UPDATE invoices SET total_cents = 1 WHERE id = ${id}`), /immutable/)
  fails(() => env.db.run(sql`UPDATE invoices SET notes = 'x' WHERE id = ${id}`), /immutable/)
  fails(() => env.db.run(sql`UPDATE invoices SET status = 'draft' WHERE id = ${id}`), /immutable/)
  fails(
    () => env.db.run(sql`UPDATE invoice_lines SET unit_price_cents = 1 WHERE invoice_id = ${id}`),
    /immutable/,
  )
  fails(() => repo.replaceLines(env.db, id, [line]), /immutable/)
  fails(() => env.db.run(sql`DELETE FROM invoices WHERE id = ${id}`), /never deleted/)
  fails(() => env.db.run(sql`DELETE FROM invoice_lines WHERE invoice_id = ${id}`), /never deleted/)
  expect(finalize(id, 1)).toBe(false)
  // Payments (step g) may still update the status and the paid amount.
  env.db.run(sql`UPDATE invoices SET paid_cents = 50, status = 'partially_paid' WHERE id = ${id}`)
  expect(repo.getDocument(env.db, id)).toMatchObject({
    paidCents: 50,
    status: 'partially_paid',
    totalCents: 100,
  })
})

test('two documents of the same kind and year never share a number', () => {
  finalize(newDoc(), 1)
  fails(() => finalize(newDoc(), 1), /UNIQUE/)
  expect(repo.nextSeq(env.db, 'invoice', 2026)).toBe(2)
  expect(repo.nextSeq(env.db, 'quote', 2026)).toBe(1)
})

test('a draft can be edited; its old lines are archived, never deleted', () => {
  const id = newDoc()
  repo.replaceLines(env.db, id, [line, line])
  expect(repo.linesOf(env.db, id)).toHaveLength(2)
  expect(env.db.all(sql`SELECT id FROM invoice_lines WHERE invoice_id = ${id}`)).toHaveLength(3)
})
