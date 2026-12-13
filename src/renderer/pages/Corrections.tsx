import { useEffect, useState, type ReactNode } from 'react'
import { t } from '../../core/texts/fr'
import type { Expense, ExpenseYear } from '../../modules/expenses/contract'
import type { Document, DocumentSummary } from '../../modules/invoicing/contract'
import type { Payment } from '../../modules/payments/contract'
import { formatDay, todayInMontreal } from '../../shared/dates'
import { formatCents } from '../../shared/money'
import { invoke } from '../api'
import { useAction } from '../useAction'

const c = t.corrections
type Kind = keyof typeof c.kinds

/**
 * #/corrections: fix one mistake at a time, in fixed steps (what, which one, what changes, confirm).
 * A backup is made just before; nothing is deleted (cancelled = archived; a sent invoice → credit note draft).
 */
export function CorrectionsPage({ onChange }: { onChange: () => void }) {
  const [backupDir, setBackupDir] = useState<string | null | undefined>(undefined)
  const [kind, setKind] = useState<Kind | null>(null)
  const [id, setId] = useState('')
  const [checked, setChecked] = useState(false)
  const [done, setDone] = useState(false)
  const [round, setRound] = useState(0) // a new correction starts from scratch
  const { busy, message, setMessage, run } = useAction()

  useEffect(() => {
    invoke('backup.status').then(
      (s) => setBackupDir(s.dir),
      (e: Error) => setMessage(e.message),
    )
  }, [setMessage])

  const reset = () => {
    setKind(null)
    setId('')
    setChecked(false)
    setDone(false)
    setMessage(null)
    setRound((r) => r + 1)
  }

  return (
    <div className="max-w-3xl space-y-4">
      <h1>{c.title}</h1>
      <p className="muted">{c.intro}</p>
      {message && <p role="status">{message}</p>}

      {backupDir === null && (
        <div className="notice space-y-2">
          <p>{c.needBackup}</p>
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                setBackupDir(await invoke('backup.chooseDir'))
                onChange()
              })
            }
          >
            {c.chooseBackup}
          </button>
        </div>
      )}

      {backupDir && done && (
        <div className="card space-y-3">
          <p className="font-semibold">{c.done}</p>
          <button className="primary" onClick={reset}>
            {c.again}
          </button>
        </div>
      )}

      {backupDir && !done && (
        <>
          <fieldset className="card space-y-2" disabled={busy}>
            <legend className="sr-only">{c.step1}</legend>
            <h2 aria-hidden="true">{c.step1}</h2>
            {(Object.keys(c.kinds) as Kind[]).map((k) => (
              <label key={k} className="flex items-center gap-2 text-[15px] font-normal text-inherit">
                <input
                  type="radio"
                  name="kind"
                  checked={kind === k}
                  onChange={() => {
                    setKind(k)
                    setId('')
                    setChecked(false)
                  }}
                />
                {c.kinds[k]}
              </label>
            ))}
          </fieldset>

          {kind && (
            <Pick
              key={`${kind}-${round}`}
              kind={kind}
              id={id}
              onPick={(next) => {
                setId(next)
                setChecked(false)
              }}
              onError={setMessage}
            >
              {(effect) => (
                <section className="card space-y-3">
                  <h2>{c.step3}</h2>
                  {effect.lines.map((l) => (
                    <p key={l}>{l}</p>
                  ))}
                  <label className="flex items-center gap-2 text-[15px] text-inherit">
                    <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                    {c.checked}
                  </label>
                  <button
                    className="primary"
                    disabled={busy || !checked}
                    onClick={() =>
                      run(async () => {
                        await effect.apply()
                        setDone(kind !== 'invoice')
                      })
                    }
                  >
                    {kind === 'invoice' ? c.createNote : c.apply}
                  </button>
                </section>
              )}
            </Pick>
          )}
        </>
      )}
    </div>
  )
}

type Effect = { lines: string[]; apply: () => Promise<void> }

/** Step 2 (choose one item) and the step-3 effect of cancelling it. */
function Pick(props: {
  kind: Kind
  id: string
  onPick: (id: string) => void
  onError: (message: string) => void
  children: (effect: Effect) => ReactNode
}) {
  const { kind, id, onPick, onError } = props
  const [payments, setPayments] = useState<Payment[]>([])
  const [year, setYear] = useState(() => Number(todayInMontreal().slice(0, 4)))
  const [expenses, setExpenses] = useState<ExpenseYear | null>(null)
  const [invoices, setInvoices] = useState<DocumentSummary[]>([])
  const [doc, setDoc] = useState<Document | null>(null)
  const fail = (e: Error) => onError(e.message)

  useEffect(() => {
    if (kind === 'payment') invoke('payments.list', { documentId: null }).then(setPayments, fail)
    if (kind === 'invoice') {
      const list = (status: 'sent' | 'partially_paid' | 'paid') =>
        invoke('documents.list', { kind: 'invoice', status, customerId: null, archived: false })
      Promise.all([list('sent'), list('partially_paid'), list('paid')]).then(
        (l) => setInvoices(l.flat()),
        fail,
      )
    }
  }, [kind])
  useEffect(() => {
    if (kind === 'expense') invoke('expenses.year', { year }).then(setExpenses, fail)
  }, [kind, year])

  const payment = payments.find((p) => p.id === id)
  const expense = expenses?.rows.find((e) => e.id === id)
  // The invoice a payment counts on, to show its balance before and after.
  useEffect(() => {
    setDoc(null)
    if (payment?.invoiceId) invoke('documents.get', { id: payment.invoiceId }).then(setDoc, fail)
  }, [payment?.invoiceId])

  const options: { id: string; label: string }[] =
    kind === 'payment'
      ? payments.map((p) => ({
          id: p.id,
          label: `${formatDay(p.receivedOn)} — ${p.documentLabel} — ${p.customerName} — ${formatCents(p.amountCents)}`,
        }))
      : kind === 'expense'
        ? (expenses?.rows ?? []).map((e: Expense) => ({
            id: e.id,
            label: `${formatDay(e.spentOn)} — ${e.vendor} — ${e.categoryName} — ${formatCents(e.totalCents)}`,
          }))
        : invoices.map((d) => ({
            id: d.id,
            label: `${t.documents.kinds.invoice} ${d.number} — ${d.customerName} — ${formatCents(d.totalCents)}`,
          }))

  let effect: Effect | null = null
  if (payment) {
    const lines = [c.paymentEffect(formatCents(Math.abs(payment.amountCents)), payment.documentLabel)]
    if (doc && doc.status !== 'draft') {
      const after = Math.max(0, doc.totalCents - (doc.paidCents - payment.amountCents) - doc.creditedCents)
      lines.push(c.balance(formatCents(doc.balanceCents), formatCents(after)))
    }
    lines.push(c.paymentNext)
    effect = {
      lines,
      apply: async () => {
        await invoke('backup.now')
        await invoke('payments.cancel', { id: payment.id })
      },
    }
  } else if (expense && expenses) {
    effect = {
      lines: [
        c.expenseEffect(formatCents(expense.totalCents), expense.vendor),
        c.yearTotal(formatCents(expenses.totalCents), formatCents(expenses.totalCents - expense.totalCents)),
        c.expenseNext,
      ],
      apply: async () => {
        await invoke('backup.now')
        await invoke('expenses.cancel', { id: expense.id })
      },
    }
  } else if (kind === 'invoice' && invoices.some((d) => d.id === id)) {
    effect = {
      lines: [c.invoiceEffect],
      apply: async () => {
        const note = await invoke('documents.creditNote', { invoiceId: id, id: crypto.randomUUID() })
        location.hash = `#/documents/${note.id}`
      },
    }
  }

  return (
    <>
      <section className="card space-y-3">
        <h2>{c.step2}</h2>
        {kind === 'expense' && (
          <label className="flex w-32 flex-col gap-1">
            {c.year}
            <input
              type="number"
              min={2000}
              max={2100}
              value={year}
              onChange={(e) => {
                setYear(Number(e.target.value))
                onPick('')
              }}
            />
          </label>
        )}
        {options.length === 0 ? (
          <p className="muted">{c.none}</p>
        ) : (
          <label className="flex flex-col gap-1">
            {c.kinds[kind]}
            <select value={id} onChange={(e) => onPick(e.target.value)}>
              <option value="">{c.choose}</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
      {effect && props.children(effect)}
    </>
  )
}
