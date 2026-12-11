import { useState, type FormEvent } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import { todayInMontreal } from '../../../shared/dates'
import { centsToInput, parseDollars } from '../../../shared/money'
import { PAYMENT_METHODS, type PaymentMethod } from '../contract'

const p = t.payments
const field = 'flex flex-col gap-1'

/** Records a payment, a deposit or a refund on `documentId` (the server decides which from the document). */
export function PaymentForm(props: {
  documentId: string | null
  suggestedCents: number
  submitLabel: string
  onDone: () => void
}) {
  const [id, setId] = useState(() => crypto.randomUUID())
  const [receivedOn, setReceivedOn] = useState(() => todayInMontreal())
  const [amount, setAmount] = useState(props.suggestedCents > 0 ? centsToInput(props.suggestedCents) : '')
  const [method, setMethod] = useState<PaymentMethod>('interac')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const { busy, message, setMessage, run } = useAction()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const amountCents = parseDollars(amount)
    if (!amountCents) return setMessage(p.amountInvalid)
    if (!props.documentId) return setMessage(p.chooseDocument)
    const documentId = props.documentId
    void run(async () => {
      await invoke('payments.record', { id, documentId, receivedOn, amountCents, method, reference, note })
      setId(crypto.randomUUID()) // next submit = a new payment
      setReference('')
      setNote('')
      props.onDone()
      return p.saved
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <label className={field}>
        {p.receivedOn}
        <input type="date" required value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
      </label>
      <label className={field}>
        {p.amount}
        <input
          inputMode="decimal"
          className="w-28"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <label className={field}>
        {p.method}
        <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
          {PAYMENT_METHODS.map((m) => (
            <option key={m} value={m}>
              {p.methods[m]}
            </option>
          ))}
        </select>
      </label>
      <label className={field}>
        {p.reference}
        <input value={reference} onChange={(e) => setReference(e.target.value)} />
      </label>
      <label className={field}>
        {p.note}
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <button type="submit" disabled={busy}>
        {busy ? t.common.saving : props.submitLabel}
      </button>
      {message && (
        <p role="status" className="w-full">
          {message}
        </p>
      )}
    </form>
  )
}
