import { useEffect, useState, type FormEvent } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import { centsToInput, parseDollars } from '../../../shared/money'
import type { Size } from '../../customers/contract'
import { field } from '../../customers/ui/forms'
import type { Service, ServiceInput } from '../contract'

const s = t.services

const emptyService = (): Service => ({
  id: crypto.randomUUID(),
  name: '',
  description: '',
  category: '',
  durationMin: 60,
  basePriceCents: 0,
  taxable: true,
  isAddon: false,
  prices: {},
  archivedAt: null,
})

export function ServicePage({ id }: { id: string }) {
  const [service, setService] = useState<Service | null>(id === 'new' ? emptyService() : null)
  const [sizes, setSizes] = useState<Size[] | null>(null)
  const { busy, message, setMessage, run } = useAction()
  const isNew = id === 'new'

  useEffect(() => {
    const fail = (e: Error) => setMessage(e.message)
    invoke('vehicles.sizes').then(setSizes, fail)
    if (!isNew) invoke('services.get', { id }).then(setService, fail)
  }, [id, isNew, setMessage])

  if (!service || !sizes) return <p>{message ?? t.common.loading}</p>
  return (
    <div className="space-y-4">
      <a href="#/services" className="underline">
        {s.back}
      </a>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {isNew ? s.new : service.name}
          {service.archivedAt && <span className="ml-3 text-base text-amber-700">({s.archived})</span>}
        </h1>
        {!isNew && (
          <button
            disabled={busy}
            onClick={() =>
              run(async () =>
                setService(await invoke('services.archive', { id, archived: !service.archivedAt })),
              )
            }
          >
            {service.archivedAt ? t.customers.unarchive : t.customers.archive}
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      <ServiceForm
        key={service.id + (service.archivedAt ?? '')}
        value={service}
        sizes={sizes}
        busy={busy}
        onSave={(input) =>
          run(async () => {
            const saved = await invoke('services.save', input)
            if (isNew) location.hash = `#/services/${saved.id}`
            else setService(saved)
            return t.common.saved
          })
        }
        onError={setMessage}
      />
    </div>
  )
}

function ServiceForm(props: {
  value: Service
  sizes: Size[]
  busy: boolean
  onSave: (s: ServiceInput) => void
  onError: (message: string) => void
}) {
  const { prices, basePriceCents, ...initial } = props.value
  const [form, setForm] = useState(initial)
  const [base, setBase] = useState(centsToInput(basePriceCents))
  // Size prices as typed text; empty = base price.
  const [sizePrices, setSizePrices] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(prices).map(([sizeId, c]) => [sizeId, centsToInput(c)])),
  )
  // Archived sizes are shown only if this service still has a price for them.
  const sizes = props.sizes.filter((size) => !size.archivedAt || sizePrices[size.id])
  const set = (key: 'name' | 'description' | 'category') => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const basePriceCents = parseDollars(base)
    if (basePriceCents === null) return props.onError(s.priceInvalid(s.basePrice))
    const prices: Record<string, number> = {}
    for (const size of sizes) {
      const text = sizePrices[size.id]?.trim()
      if (!text) continue
      const cents = parseDollars(text)
      if (cents === null) return props.onError(s.priceInvalid(size.name))
      prices[size.id] = cents
    }
    props.onSave({ ...form, basePriceCents, prices })
  }

  return (
    <form onSubmit={submit} className="grid max-w-2xl grid-cols-2 gap-3">
      <label className={field}>
        {s.name}
        <input value={form.name} onChange={set('name')} autoFocus={!form.name} />
      </label>
      <label className={field}>
        {s.category}
        <input value={form.category} onChange={set('category')} />
      </label>
      <label className={`${field} col-span-2`}>
        {s.description}
        <textarea rows={2} value={form.description} onChange={set('description')} />
      </label>
      <label className={field}>
        {s.durationMin}
        <input
          type="number"
          min={0}
          max={1440}
          value={form.durationMin}
          onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) })}
        />
      </label>
      <label className={field}>
        {s.basePrice}
        <input inputMode="decimal" value={base} onChange={(e) => setBase(e.target.value)} />
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={form.taxable}
          onChange={(e) => setForm({ ...form, taxable: e.target.checked })}
        />
        {s.taxable}
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={form.isAddon}
          onChange={(e) => setForm({ ...form, isAddon: e.target.checked })}
        />
        {s.isAddon}
      </label>
      <fieldset className="col-span-2 grid grid-cols-2 gap-3">
        <legend className="mb-1">{s.sizePrices}</legend>
        {sizes.map((size) => (
          <label key={size.id} className={field}>
            {size.name}
            {size.archivedAt && ` (${s.archived})`}
            <input
              inputMode="decimal"
              value={sizePrices[size.id] ?? ''}
              placeholder={base}
              onChange={(e) => setSizePrices({ ...sizePrices, [size.id]: e.target.value })}
            />
          </label>
        ))}
      </fieldset>
      <div>
        <button type="submit" disabled={props.busy}>
          {props.busy ? t.common.saving : t.common.save}
        </button>
      </div>
    </form>
  )
}
