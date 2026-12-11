import { useEffect, useState, type FormEvent } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { NamesEditor } from '../../../renderer/NamesEditor'
import { useAction } from '../../../renderer/useAction'
import { formatDay, todayInMontreal } from '../../../shared/dates'
import { formatCents, parseDollars } from '../../../shared/money'
import { PAYMENT_METHODS, type PaymentMethod } from '../../payments/contract'
import type { Category, ExpenseYear, Receipt } from '../contract'

const e = t.expenses
const field = 'flex flex-col gap-1'
const monthName = new Intl.DateTimeFormat('fr-CA', { month: 'long', timeZone: 'UTC' })

export function ExpensesPage() {
  const [year, setYear] = useState(() => Number(todayInMontreal().slice(0, 4)))
  const [data, setData] = useState<ExpenseYear | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [error, setError] = useState<string | null>(null)
  const reload = () => invoke('expenses.year', { year }).then(setData, (err: Error) => setError(err.message))
  useEffect(() => {
    void reload()
  }, [year])

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">{e.title}</h1>
      {error && <p role="alert">{error}</p>}
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{e.add}</h2>
        <ExpenseForm categories={categories.filter((c) => !c.archivedAt)} onDone={reload} />
      </section>

      <label className="flex items-center gap-2">
        {e.year}
        <input
          type="number"
          className="w-24"
          min={2000}
          max={2100}
          value={year}
          onChange={(ev) => Number(ev.target.value) >= 2000 && setYear(Number(ev.target.value))}
        />
      </label>
      {data && (
        <>
          <div className="flex flex-wrap gap-12">
            <table aria-label={e.byCategory} className="text-left">
              <caption className="text-left font-semibold">{e.byCategory}</caption>
              <tbody>
                {data.byCategory.map((c) => (
                  <tr key={c.categoryId}>
                    <td className="pr-6">{c.name}</td>
                    <td className="text-right">{formatCents(c.totalCents)}</td>
                  </tr>
                ))}
                <tr className="font-semibold">
                  <td className="pr-6">{e.yearTotal}</td>
                  <td className="text-right">{formatCents(data.totalCents)}</td>
                </tr>
              </tbody>
            </table>
            <table aria-label={e.byMonth} className="text-left">
              <caption className="text-left font-semibold">{e.byMonth}</caption>
              <tbody>
                {data.byMonth.map((m) => (
                  <tr key={m.month}>
                    <td className="pr-6">{monthName.format(new Date(`${m.month}-01T00:00:00Z`))}</td>
                    <td className="text-right">{formatCents(m.totalCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2 className="text-lg font-semibold">{e.list}</h2>
          {data.rows.length === 0 ? (
            <p className="text-neutral-500">{e.empty}</p>
          ) : (
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-700">
                  <th className="py-1">{e.spentOn}</th>
                  <th>{e.vendor}</th>
                  <th>{e.category}</th>
                  <th>{e.method}</th>
                  <th>{e.receipt}</th>
                  <th className="text-right">{e.amount}</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.id} className="border-b border-neutral-100 dark:border-neutral-800">
                    <td className="py-1">{formatDay(r.spentOn)}</td>
                    <td>
                      {r.vendor}
                      {r.note && <span className="text-sm text-neutral-500"> · {r.note}</span>}
                    </td>
                    <td>{r.categoryName}</td>
                    <td>{t.payments.methods[r.method]}</td>
                    <td>
                      {r.receipt && (
                        <button
                          type="button"
                          className="underline"
                          onClick={() =>
                            r.receipt &&
                            invoke('expenses.openReceipt', { file: r.receipt.file }).catch((err: Error) =>
                              setError(err.message),
                            )
                          }
                        >
                          {e.openReceipt}
                        </button>
                      )}
                    </td>
                    <td className="text-right">{formatCents(r.totalCents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      <NamesEditor
        title={e.categories}
        note={e.categoryNote}
        nameLabel={e.categoryName}
        addLabel={e.addCategory}
        load={() => invoke('expenses.categories')}
        save={(id, name) => invoke('categories.save', { id, name })}
        archive={(id, archived) => invoke('categories.archive', { id, archived })}
        onChange={setCategories}
      />
    </div>
  )
}

function ExpenseForm({ categories, onDone }: { categories: Category[]; onDone: () => void }) {
  const [id, setId] = useState(() => crypto.randomUUID())
  const [spentOn, setSpentOn] = useState(() => todayInMontreal())
  const [vendor, setVendor] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [total, setTotal] = useState('')
  const [tps, setTps] = useState('')
  const [tvq, setTvq] = useState('')
  const [method, setMethod] = useState<PaymentMethod>('card')
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [note, setNote] = useState('')
  const [registered, setRegistered] = useState(false)
  const { busy, message, setMessage, run } = useAction()
  useEffect(() => {
    invoke('settings.get').then((s) => setRegistered(s.tax.registered), console.error)
  }, [])

  const submit = (ev: FormEvent) => {
    ev.preventDefault()
    const totalCents = parseDollars(total)
    if (!totalCents) return setMessage(e.amountInvalid)
    const tpsCents = registered && tps ? parseDollars(tps) : null
    const tvqCents = registered && tvq ? parseDollars(tvq) : null
    if ((registered && tps && tpsCents === null) || (registered && tvq && tvqCents === null))
      return setMessage(e.taxInvalid)
    void run(async () => {
      await invoke('expenses.save', {
        id,
        spentOn,
        vendor,
        categoryId: categoryId || (categories[0]?.id ?? ''),
        totalCents,
        tpsCents,
        tvqCents,
        method,
        receipt,
        note,
      })
      setId(crypto.randomUUID()) // next submit = a new expense
      setVendor('')
      setTotal('')
      setTps('')
      setTvq('')
      setReceipt(null)
      setNote('')
      onDone()
      return e.saved
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <label className={field}>
        {e.spentOn}
        <input type="date" required value={spentOn} onChange={(ev) => setSpentOn(ev.target.value)} />
      </label>
      <label className={field}>
        {e.vendor}
        <input required value={vendor} onChange={(ev) => setVendor(ev.target.value)} />
      </label>
      <label className={field}>
        {e.category}
        <select value={categoryId} onChange={(ev) => setCategoryId(ev.target.value)}>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        {e.total}
        <input
          inputMode="decimal"
          className="w-32"
          value={total}
          onChange={(ev) => setTotal(ev.target.value)}
        />
      </label>
      {registered && (
        <>
          <label className={field}>
            {e.tps}
            <input
              inputMode="decimal"
              className="w-24"
              value={tps}
              onChange={(ev) => setTps(ev.target.value)}
            />
          </label>
          <label className={field}>
            {e.tvq}
            <input
              inputMode="decimal"
              className="w-24"
              value={tvq}
              onChange={(ev) => setTvq(ev.target.value)}
            />
          </label>
        </>
      )}
      <label className={field}>
        {e.method}
        <select value={method} onChange={(ev) => setMethod(ev.target.value as PaymentMethod)}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {t.payments.methods[m]}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        {e.note}
        <input value={note} onChange={(ev) => setNote(ev.target.value)} />
      </label>
      <div className={field}>
        <span>{e.receipt}</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const r = await invoke('expenses.chooseReceipt')
                if (r) setReceipt(r)
              })
            }
          >
            {e.chooseReceipt}
          </button>
          <span className="text-sm text-neutral-500">{receipt?.originalName ?? e.noReceipt}</span>
        </div>
      </div>
      <button type="submit" disabled={busy || categories.length === 0}>
        {busy ? t.common.saving : e.save}
      </button>
      {message && (
        <p role="status" className="w-full">
          {message}
        </p>
      )}
    </form>
  )
}
