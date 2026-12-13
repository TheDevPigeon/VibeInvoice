import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import { formatDayTime } from '../../../shared/dates'
import { button } from '../../invoicing/ui/labels'
import type { Payment } from '../../payments/contract'
import { PaymentForm } from '../../payments/ui/PaymentForm'
import { PaymentsTable } from '../../payments/ui/PaymentsTable'
import type { Appointment } from '../contract'
import { AppointmentForm } from './AppointmentForm'

const a = t.appointments

const back = (
  <a href="#/appointments" className="underline">
    {a.back}
  </a>
)

/** #/appointments/new?start=…&customer=…&vehicle=… */
export function NewAppointmentPage({ query }: { query: URLSearchParams }) {
  const [id] = useState(() => crypto.randomUUID())
  // Default: the next round hour.
  const [start] = useState(
    () => query.get('start') ?? new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000).toISOString(),
  )
  return (
    <div className="space-y-4">
      {back}
      <h1>{a.new}</h1>
      <AppointmentForm
        value={{
          id,
          customerId: query.get('customer'),
          vehicleId: query.get('vehicle'),
          startsAt: start,
          durationMin: 0,
          status: 'planned',
          notes: '',
          lines: [],
        }}
        onSaved={(ap) => {
          location.hash = `#/appointments/${ap.id}`
        }}
      />
    </div>
  )
}

export function AppointmentPage({ id }: { id: string }) {
  const [ap, setAp] = useState<Appointment | null>(null)
  const [company, setCompany] = useState('')
  const { busy, message, setMessage, run } = useAction()
  useEffect(() => {
    invoke('appointments.get', { id }).then(setAp, (e: Error) => setMessage(e.message))
    invoke('settings.get').then((s) => setCompany(s.company.name), console.error)
  }, [id])
  if (!ap) return <p>{message ?? t.common.loading}</p>

  const reminder = a.reminderMessage({
    customer: ap.customerName,
    when: formatDayTime(ap.startsAt),
    services: ap.services,
    company,
  })
  return (
    <div className="space-y-6">
      {back}
      <h1>
        {ap.customerName} — {formatDayTime(ap.startsAt)}{' '}
        <span className="muted text-base font-normal">({a.statuses[ap.status]})</span>
      </h1>
      <div className="flex flex-wrap gap-2">
        {ap.invoiceId ? (
          <a className={button} href={`#/documents/${ap.invoiceId}`}>
            {a.openInvoice}
          </a>
        ) : (
          ap.status === 'done' && (
            <button
              disabled={busy}
              className="primary"
              data-tip={t.tips.createInvoice}
              onClick={() =>
                run(async () => {
                  location.hash = `#/documents/${await invoke('appointments.invoice', { id })}`
                })
              }
            >
              {a.createInvoice}
            </button>
          )
        )}
        <button
          disabled={busy}
          data-tip={t.tips.ics}
          onClick={() => run(() => invoke('appointments.ics', { id }).then(() => null))}
        >
          {a.ics}
        </button>
        <button
          disabled={busy}
          data-tip={t.tips.copyReminder}
          onClick={() => run(() => navigator.clipboard.writeText(reminder).then(() => a.copied))}
        >
          {a.copyReminder}
        </button>
      </div>
      {message && <p role="status">{message}</p>}

      <AppointmentForm key={`${ap.id}:${ap.status}:${ap.startsAt}`} value={ap} onSaved={setAp} />
      <Deposits ap={ap} />
    </div>
  )
}

function Deposits({ ap }: { ap: Appointment }) {
  const [rows, setRows] = useState<Payment[]>([])
  const [error, setError] = useState<string | null>(null)
  const reload = () =>
    invoke('payments.list', { documentId: ap.id }).then(setRows, (e: Error) => setError(e.message))
  useEffect(() => {
    void reload()
  }, [ap.id])
  const open = !ap.invoiceId && (ap.status === 'planned' || ap.status === 'in_progress')
  if (!open && rows.length === 0) return null
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{a.deposit}</h2>
      {error && <p role="alert">{error}</p>}
      {rows.length > 0 ? <PaymentsTable rows={rows} /> : <p className="muted">{t.payments.none}</p>}
      {open && (
        <PaymentForm documentId={ap.id} suggestedCents={0} submitLabel={a.recordDeposit} onDone={reload} />
      )}
    </section>
  )
}
