import { VehicleAppointments } from '../../appointments/ui/VehicleAppointments'
import { useEffect, useState, type FormEvent } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import type { Channels } from '../../../core/contract'
import type { Size, TreatmentInput } from '../contract'
import { field, VehicleForm } from './forms'

const v = t.vehicles
type Data = Channels['vehicles.get']['output']

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' })
const emptyTreatment = (vehicleId: string): TreatmentInput => ({
  id: crypto.randomUUID(),
  vehicleId,
  product: '',
  appliedOn: today(),
  warrantyMonths: null,
  nextMaintenanceOn: null,
  notes: '',
})

export function VehiclePage({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>(null)
  const [sizes, setSizes] = useState<Size[]>([])
  const [treatment, setTreatment] = useState(() => emptyTreatment(id))
  const { busy, message, setMessage, run } = useAction()
  const reload = async () => setData(await invoke('vehicles.get', { id }))

  useEffect(() => {
    invoke('vehicles.sizes').then(setSizes, (e: Error) => setMessage(e.message))
    invoke('vehicles.get', { id }).then(setData, (e: Error) => setMessage(e.message))
  }, [id, setMessage])

  if (!data) return <p>{message ?? t.common.loading}</p>
  const { vehicle, customer, treatments, photos } = data

  const addTreatment = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      await invoke('treatments.save', treatment)
      setTreatment(emptyTreatment(id))
      await reload()
      return t.common.saved
    })
  }

  return (
    <div className="space-y-6">
      <a href={`#/customers/${customer.id}`} className="underline">
        ← {customer.companyName || customer.name}
      </a>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {[vehicle.year, vehicle.make, vehicle.model].filter(Boolean).join(' ')} —{' '}
          {vehicle.plate || v.noPlate}
          {vehicle.archivedAt && (
            <span className="ml-3 text-base text-amber-700">({t.customers.archived})</span>
          )}
        </h1>
        <button
          disabled={busy}
          onClick={() =>
            (vehicle.archivedAt || confirm(v.archiveConfirm)) &&
            run(async () => {
              await invoke('vehicles.archive', { id, archived: !vehicle.archivedAt })
              await reload()
            })
          }
        >
          {vehicle.archivedAt ? t.customers.unarchive : t.customers.archive}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      <VehicleForm
        key={vehicle.id}
        value={vehicle}
        sizes={sizes}
        busy={busy}
        submitLabel={t.common.save}
        onSave={(input) =>
          run(async () => {
            await invoke('vehicles.save', input)
            await reload()
            return t.common.saved
          })
        }
      />

      <VehicleAppointments vehicleId={id} customerId={customer.id} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{v.photos}</h2>
        <div className="flex gap-2">
          {(['before', 'after'] as const).map((label) => (
            <button
              key={label}
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await invoke('photos.add', { vehicleId: id, label })
                  await reload()
                })
              }
            >
              {label === 'before' ? v.addBefore : v.addAfter}
            </button>
          ))}
        </div>
        {photos.length === 0 ? (
          <p className="text-neutral-500">{v.noPhotos}</p>
        ) : (
          <ul className="grid grid-cols-4 gap-3">
            {photos.map((p) => (
              <li key={p.id} className="space-y-1">
                <img
                  src={p.url}
                  alt={`${p.label === 'after' ? v.after : v.before} — ${p.originalName}`}
                  className="aspect-square w-full rounded object-cover"
                />
                <div className="flex items-center justify-between text-sm">
                  <span>{p.label === 'after' ? v.after : p.label === 'before' ? v.before : ''}</span>
                  <button
                    disabled={busy}
                    onClick={() =>
                      confirm(v.removePhotoConfirm) &&
                      run(async () => {
                        await invoke('photos.archive', { id: p.id })
                        await reload()
                      })
                    }
                  >
                    {v.removePhoto}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{v.treatments}</h2>
        {treatments.length === 0 ? (
          <p className="text-neutral-500">{v.noTreatments}</p>
        ) : (
          <ul className="space-y-1">
            {treatments.map((tr) => (
              <li key={tr.id} className="flex items-center justify-between gap-4">
                <span>
                  {tr.appliedOn} — <strong>{tr.product}</strong>
                  {tr.warrantyMonths !== null && ` · ${v.warrantyMonths} : ${tr.warrantyMonths}`}
                  {tr.nextMaintenanceOn && ` · ${v.nextMaintenanceOn} ${tr.nextMaintenanceOn}`}
                  {tr.notes && ` · ${tr.notes}`}
                </span>
                <button
                  disabled={busy}
                  onClick={() =>
                    confirm(v.removeTreatmentConfirm) &&
                    run(async () => {
                      await invoke('treatments.archive', { id: tr.id })
                      await reload()
                    })
                  }
                >
                  {v.removeTreatment}
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addTreatment} className="grid max-w-2xl grid-cols-2 gap-3">
          <label className={field}>
            {v.product}
            <input
              value={treatment.product}
              onChange={(e) => setTreatment({ ...treatment, product: e.target.value })}
            />
          </label>
          <label className={field}>
            {v.appliedOn}
            <input
              type="date"
              required
              value={treatment.appliedOn}
              onChange={(e) => setTreatment({ ...treatment, appliedOn: e.target.value })}
            />
          </label>
          <label className={field}>
            {v.warrantyMonths}
            <input
              type="number"
              min={0}
              max={600}
              value={treatment.warrantyMonths ?? ''}
              onChange={(e) =>
                setTreatment({ ...treatment, warrantyMonths: e.target.value ? Number(e.target.value) : null })
              }
            />
          </label>
          <label className={field}>
            {v.nextMaintenanceOn}
            <input
              type="date"
              value={treatment.nextMaintenanceOn ?? ''}
              onChange={(e) => setTreatment({ ...treatment, nextMaintenanceOn: e.target.value || null })}
            />
          </label>
          <label className={`${field} col-span-2`}>
            {t.customers.notes}
            <input
              value={treatment.notes}
              onChange={(e) => setTreatment({ ...treatment, notes: e.target.value })}
            />
          </label>
          <div>
            <button type="submit" disabled={busy}>
              {v.addTreatment}
            </button>
          </div>
        </form>
      </section>

      <p className="text-sm text-neutral-500">{v.history}</p>
    </div>
  )
}
