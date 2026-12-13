import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import type { Customer, CustomerInput, Size, Vehicle } from '../contract'
import { CustomerDocuments } from '../../invoicing/ui/CustomerDocuments'
import { button } from '../../invoicing/ui/labels'
import { CustomerForm, emptyVehicle, VehicleForm } from './forms'

const c = t.customers

const emptyCustomer = (): CustomerInput => ({
  id: crypto.randomUUID(),
  name: '',
  companyName: '',
  email: '',
  phone: '',
  address: '',
  notes: '',
})

export function CustomerPage({ id }: { id: string }) {
  const [data, setData] = useState<{ customer: Customer; vehicles: Vehicle[] } | null>(null)
  const [sizes, setSizes] = useState<Size[]>([])
  const [vehicleKey, setVehicleKey] = useState(0)
  const [formKey, setFormKey] = useState(0)
  const { busy, message, setMessage, run } = useAction()
  const isNew = id === 'new'

  useEffect(() => {
    invoke('vehicles.sizes').then(setSizes, (e: Error) => setMessage(e.message))
    if (!isNew) invoke('customers.get', { id }).then(setData, (e: Error) => setMessage(e.message))
  }, [id, isNew, setMessage])

  const save = (input: CustomerInput) =>
    run(async () => {
      const customer = await invoke('customers.save', input)
      if (isNew) location.hash = `#/customers/${customer.id}`
      else setData(await invoke('customers.get', { id }))
      return t.common.saved
    })

  if (isNew)
    return (
      <div className="space-y-4">
        <a href="#/customers" className="underline">
          {c.back}
        </a>
        <h1>{c.new}</h1>
        {message && <p role="status">{message}</p>}
        <CustomerForm value={emptyCustomer()} busy={busy} onSave={save} />
      </div>
    )
  if (!data) return <p>{message ?? t.common.loading}</p>

  const { customer, vehicles } = data
  const firstSize = sizes.find((s) => !s.archivedAt)?.id ?? ''
  return (
    <div className="space-y-6">
      <a href="#/customers" className="underline">
        {c.back}
      </a>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>
          {customer.companyName || customer.name}
          {customer.archivedAt && (
            <span className="ml-3 text-base font-normal text-amber-700">({c.archived})</span>
          )}
        </h1>
        <div className="flex gap-2">
          <a className={button} href={`#/appointments/new?customer=${id}`}>
            {t.appointments.new}
          </a>
          <button
            disabled={busy}
            data-tip={customer.archivedAt ? undefined : t.tips.archiveCustomer}
            onClick={() =>
              (customer.archivedAt || confirm(c.archiveConfirm)) &&
              run(async () => {
                await invoke('customers.archive', { id, archived: !customer.archivedAt })
                setData(await invoke('customers.get', { id }))
              })
            }
          >
            {customer.archivedAt ? c.unarchive : c.archive}
          </button>
          <button
            disabled={busy}
            data-tip={t.tips.exportCustomer}
            onClick={() =>
              run(async () => {
                const dir = await invoke('customers.export', { id })
                return dir && c.exported(dir)
              })
            }
          >
            {c.exportData}
          </button>
          <button
            disabled={busy}
            className="danger"
            data-tip={t.tips.anonymize}
            onClick={() =>
              confirm(c.anonymizeConfirm) &&
              run(async () => {
                await invoke('customers.anonymize', { id })
                setData(await invoke('customers.get', { id }))
                setFormKey((k) => k + 1) // the form shows the emptied fields, never the old ones
              })
            }
          >
            {c.anonymize}
          </button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
      <CustomerForm key={`${customer.id}-${formKey}`} value={customer} busy={busy} onSave={save} />

      <CustomerDocuments customerId={id} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{c.vehicles}</h2>
        {vehicles.length === 0 ? (
          <p className="muted">{c.noVehicles}</p>
        ) : (
          <ul className="space-y-1">
            {vehicles.map((v) => (
              <li key={v.id}>
                <a className="underline" href={`#/vehicles/${v.id}`}>
                  {[v.year, v.make, v.model].filter(Boolean).join(' ')} — {v.plate || t.vehicles.noPlate} (
                  {v.sizeName})
                </a>
                {v.archivedAt && <span className="ml-2 text-amber-700">({c.archived})</span>}
              </li>
            ))}
          </ul>
        )}
        <h3 className="font-semibold">{c.addVehicle}</h3>
        {firstSize && (
          <VehicleForm
            key={vehicleKey}
            value={emptyVehicle(id, firstSize)}
            sizes={sizes}
            busy={busy}
            submitLabel={c.addVehicle}
            onSave={(v) =>
              run(async () => {
                await invoke('vehicles.save', v)
                setData(await invoke('customers.get', { id }))
                setVehicleKey((k) => k + 1)
                return t.common.saved
              })
            }
          />
        )}
      </section>
    </div>
  )
}
