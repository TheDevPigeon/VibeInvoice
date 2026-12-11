import { useEffect, useState, type FormEvent } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import { field } from '../../customers/ui/forms'
import type { Package, PackageInput, Service } from '../contract'

const s = t.services

const emptyPackage = (): Package => ({
  id: crypto.randomUUID(),
  name: '',
  description: '',
  items: [],
  archivedAt: null,
})

export function PackagePage({ id }: { id: string }) {
  const [pkg, setPkg] = useState<Package | null>(id === 'new' ? emptyPackage() : null)
  const [services, setServices] = useState<Service[] | null>(null)
  const { busy, message, setMessage, run } = useAction()
  const isNew = id === 'new'

  useEffect(() => {
    const fail = (e: Error) => setMessage(e.message)
    // Archived services too: an existing package may still list one.
    Promise.all([
      invoke('services.list', { archived: false }),
      invoke('services.list', { archived: true }),
    ]).then(([active, archived]) => setServices([...active, ...archived]), fail)
    if (!isNew) invoke('packages.get', { id }).then(setPkg, fail)
  }, [id, isNew, setMessage])

  if (!pkg || !services) return <p>{message ?? t.common.loading}</p>
  return (
    <div className="space-y-4">
      <a href="#/services" className="underline">
        {s.back}
      </a>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {isNew ? s.newPackage : pkg.name}
          {pkg.archivedAt && <span className="ml-3 text-base text-amber-700">({s.archived})</span>}
        </h1>
        {!isNew && (
          <button
            disabled={busy}
            onClick={() =>
              run(async () => setPkg(await invoke('packages.archive', { id, archived: !pkg.archivedAt })))
            }
          >
            {pkg.archivedAt ? t.customers.unarchive : t.customers.archive}
          </button>
        )}
      </div>
      <p className="text-sm text-neutral-500">{s.packageNote}</p>
      {message && <p role="status">{message}</p>}
      <PackageForm
        key={pkg.id + (pkg.archivedAt ?? '')}
        value={pkg}
        services={services}
        busy={busy}
        onSave={(input) =>
          run(async () => {
            const saved = await invoke('packages.save', input)
            if (isNew) location.hash = `#/packages/${saved.id}`
            else setPkg(saved)
            return t.common.saved
          })
        }
      />
    </div>
  )
}

function PackageForm(props: {
  value: Package
  services: Service[]
  busy: boolean
  onSave: (p: PackageInput) => void
}) {
  const [form, setForm] = useState(props.value)
  const [pick, setPick] = useState('')
  const name = (serviceId: string) => props.services.find((x) => x.id === serviceId)?.name ?? '?'
  const setQuantity = (index: number, quantity: number) =>
    setForm({ ...form, items: form.items.map((it, i) => (i === index ? { ...it, quantity } : it)) })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    props.onSave(form)
  }

  return (
    <form onSubmit={submit} className="grid max-w-2xl grid-cols-1 gap-3">
      <label className={field}>
        {s.name}
        <input
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          autoFocus={!form.name}
        />
      </label>
      <label className={field}>
        {s.description}
        <textarea
          rows={2}
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
      </label>
      <fieldset className="space-y-2">
        <legend className="mb-1">{s.packageItems}</legend>
        {form.items.map((item, i) => (
          <div key={`${item.serviceId}-${i}`} className="flex items-center gap-2">
            <span className="flex-1">{name(item.serviceId)}</span>
            <label className="flex items-center gap-1">
              {s.quantity}
              <input
                type="number"
                min={1}
                max={999}
                className="w-20"
                value={item.quantity}
                onChange={(e) => setQuantity(i, Number(e.target.value))}
              />
            </label>
            <button
              type="button"
              onClick={() => setForm({ ...form, items: form.items.filter((_, j) => j !== i) })}
            >
              {s.removeItem}
            </button>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <select aria-label={s.chooseService} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">{s.chooseService}</option>
            {props.services
              .filter((x) => !x.archivedAt)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            disabled={!pick}
            onClick={() => {
              setForm({ ...form, items: [...form.items, { serviceId: pick, quantity: 1 }] })
              setPick('')
            }}
          >
            {s.addItem}
          </button>
        </div>
      </fieldset>
      <div>
        <button type="submit" disabled={props.busy}>
          {props.busy ? t.common.saving : t.common.save}
        </button>
      </div>
    </form>
  )
}
