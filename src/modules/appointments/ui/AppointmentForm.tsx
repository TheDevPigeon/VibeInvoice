import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import { montrealToUtc, utcToMontreal } from '../../../shared/dates'
import { formatCents } from '../../../shared/money'
import { customerLabel, vehicleLabel, type Customer, type Vehicle } from '../../customers/contract'
import { CustomerPicker } from '../../invoicing/ui/Editor'
import type { Package, Service, ServiceLine } from '../../services/contract'
import {
  APPOINTMENT_STATUSES,
  type Appointment,
  type AppointmentInput,
  type AppointmentLine,
} from '../contract'

const a = t.appointments
const field = 'flex flex-col gap-1'

export type FormValue = Omit<AppointmentInput, 'customerId' | 'confirmed'> & { customerId: string | null }

/** Creates or edits an appointment; overlap and past warnings are confirmed with a dialog. */
export function AppointmentForm(props: { value: FormValue; onSaved: (a: Appointment) => void }) {
  const v = props.value
  const [customerId, setCustomerId] = useState(v.customerId)
  const [customer, setCustomer] = useState<{ customer: Customer; vehicles: Vehicle[] } | null>(null)
  const [vehicleId, setVehicleId] = useState(v.vehicleId)
  const [start, setStart] = useState(() => utcToMontreal(v.startsAt))
  const [duration, setDuration] = useState(v.durationMin ? String(v.durationMin) : '')
  const [status, setStatus] = useState(v.status)
  const [notes, setNotes] = useState(v.notes)
  const [lines, setLines] = useState(() => v.lines.map((l) => ({ ...l, key: crypto.randomUUID() })))
  const [services, setServices] = useState<Service[]>([])
  const [packages, setPackages] = useState<Package[]>([])
  const { busy, message, setMessage, run } = useAction()

  useEffect(() => {
    invoke('services.list', { archived: false }).then(setServices, (e: Error) => setMessage(e.message))
    invoke('packages.list', { archived: false }).then(setPackages, (e: Error) => setMessage(e.message))
  }, [])
  useEffect(() => {
    if (customerId)
      invoke('customers.get', { id: customerId }).then(setCustomer, (e: Error) => setMessage(e.message))
  }, [customerId])

  const sizeId = customer?.vehicles.find((x) => x.id === vehicleId)?.sizeId ?? null
  const add = (more: ServiceLine[]) =>
    setLines([...lines, ...more.map((l) => ({ ...l, key: crypto.randomUUID() }))])
  const autoDuration = lines.reduce((sum, l) => sum + l.durationMin * l.quantity, 0) || 60
  const estimate = lines.reduce((sum, l) => sum + l.unitPriceCents * l.quantity, 0)

  const submit = () => {
    if (!customerId) return setMessage(t.documents.chooseCustomer)
    const input: AppointmentInput = {
      id: v.id,
      customerId,
      vehicleId,
      startsAt: montrealToUtc(start),
      durationMin: Number(duration) || autoDuration,
      status,
      notes,
      lines: lines.map((l): AppointmentLine => ({
        serviceId: l.serviceId,
        description: l.description,
        quantity: l.quantity,
        unitPriceCents: l.unitPriceCents,
        durationMin: l.durationMin,
        taxable: l.taxable,
      })),
      confirmed: false,
    }
    void run(async () => {
      let r = await invoke('appointments.save', input)
      if (!r.appointment && confirm(a.confirmWarnings(r.warnings)))
        r = await invoke('appointments.save', { ...input, confirmed: true })
      if (!r.appointment) return null
      props.onSaved(r.appointment)
      return a.saved
    })
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <div className="flex flex-wrap items-end gap-4">
        {v.customerId ? (
          <p>
            {a.customer} : <strong>{customer ? customerLabel(customer.customer) : t.common.loading}</strong>
          </p>
        ) : (
          <CustomerPicker
            onPick={(id) => {
              setCustomerId(id)
              setVehicleId(null)
            }}
          />
        )}
        <label className={field}>
          {a.vehicle}
          <select value={vehicleId ?? ''} onChange={(e) => setVehicleId(e.target.value || null)}>
            <option value="">{a.noVehicle}</option>
            {customer?.vehicles
              .filter((x) => !x.archivedAt || x.id === vehicleId)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {vehicleLabel(x)}
                  {x.plate ? ` — ${x.plate}` : ''}
                </option>
              ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <label className={field}>
          {a.start}
          <input type="datetime-local" required value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className={field}>
          {a.duration}
          <input
            type="number"
            min={5}
            max={1440}
            step={5}
            className="w-28"
            placeholder={String(autoDuration)}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </label>
        <label className={field}>
          {a.status}
          <select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            {APPOINTMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {a.statuses[s]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-sm text-neutral-500">{a.durationHint}</p>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{a.services}</h2>
        {lines.length === 0 ? (
          <p className="text-neutral-500">{a.noServices}</p>
        ) : (
          <table className="w-full text-left">
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.key} className="border-b border-neutral-100 dark:border-neutral-800">
                  <td className="py-1">{l.description}</td>
                  <td>
                    <input
                      aria-label={`${a.quantity} ${i + 1}`}
                      type="number"
                      min={1}
                      className="w-16"
                      value={l.quantity}
                      onChange={(e) =>
                        setLines(
                          lines.map((x) =>
                            x.key === l.key
                              ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) }
                              : x,
                          ),
                        )
                      }
                    />
                  </td>
                  <td>{l.durationMin} min</td>
                  <td className="text-right">{formatCents(l.unitPriceCents)}</td>
                  <td className="pl-4">
                    <button type="button" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>
                      {a.remove}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="flex flex-wrap gap-2">
          <select
            aria-label={a.addService}
            value=""
            onChange={(e) =>
              e.target.value &&
              invoke('services.line', { serviceId: e.target.value, sizeId }).then(
                (l) => add([l]),
                (err: Error) => setMessage(err.message),
              )
            }
          >
            <option value="">{a.addService}</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            aria-label={a.addPackage}
            value=""
            onChange={(e) =>
              e.target.value &&
              invoke('packages.lines', { packageId: e.target.value, sizeId }).then(add, (err: Error) =>
                setMessage(err.message),
              )
            }
          >
            <option value="">{a.addPackage}</option>
            {packages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <p>
          {a.estimate} : <strong>{formatCents(estimate)}</strong>
        </p>
      </section>

      <label className="flex max-w-2xl flex-col gap-1">
        {a.notes}
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <button type="submit" disabled={busy}>
        {busy ? t.common.saving : a.save}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  )
}
