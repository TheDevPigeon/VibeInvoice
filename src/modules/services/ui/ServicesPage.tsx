import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import { formatCents } from '../../../shared/money'
import type { Size } from '../../customers/contract'
import type { Package, Service } from '../contract'

const s = t.services
const button = 'rounded border border-neutral-300 px-3 py-1 dark:border-neutral-600'

export function ServicesPage() {
  const [archived, setArchived] = useState(false)
  const [services, setServices] = useState<Service[] | null>(null)
  const [packages, setPackages] = useState<Package[]>([])
  const { message, setMessage } = useAction()

  useEffect(() => {
    const fail = (e: Error) => setMessage(e.message)
    invoke('services.list', { archived }).then(setServices, fail)
    invoke('packages.list', { archived }).then(setPackages, fail)
  }, [archived, setMessage])

  if (!services) return <p>{message ?? t.common.loading}</p>
  const table = (rows: Service[], empty: string) =>
    rows.length === 0 ? (
      <p className="text-neutral-500">{empty}</p>
    ) : (
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-neutral-200 dark:border-neutral-700">
            <th className="py-1">{s.name}</th>
            <th>{s.category}</th>
            <th>{s.durationMin}</th>
            <th>{s.basePrice}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-neutral-100 dark:border-neutral-800">
              <td className="py-1">
                <a className="underline" href={`#/services/${r.id}`}>
                  {r.name}
                </a>
              </td>
              <td>{r.category}</td>
              <td>{r.durationMin}</td>
              <td>{formatCents(r.basePriceCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    )

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{s.title}</h1>
        <div className="flex gap-2">
          <a href="#/services/new" className={button}>
            {s.new}
          </a>
          <a href="#/packages/new" className={button}>
            {s.newPackage}
          </a>
        </div>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
        {s.showArchived}
      </label>
      {message && <p role="alert">{message}</p>}
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{s.catalogue}</h2>
        {table(
          services.filter((r) => !r.isAddon),
          s.emptyServices,
        )}
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{s.addons}</h2>
        {table(
          services.filter((r) => r.isAddon),
          s.emptyAddons,
        )}
      </section>
      <section className="space-y-2">
        <h2 className="text-lg font-semibold">{s.packages}</h2>
        {packages.length === 0 ? (
          <p className="text-neutral-500">{s.emptyPackages}</p>
        ) : (
          <ul className="space-y-1">
            {packages.map((p) => (
              <li key={p.id}>
                <a className="underline" href={`#/packages/${p.id}`}>
                  {p.name}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <SizesSection />
    </div>
  )
}

/** Add, rename, remove (archive) and restore vehicle sizes. */
function SizesSection() {
  const [sizes, setSizes] = useState<Size[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [newName, setNewName] = useState('')
  const { busy, message, setMessage, run } = useAction()

  useEffect(() => {
    invoke('vehicles.sizes').then(setSizes, (e: Error) => setMessage(e.message))
  }, [setMessage])

  const save = (id: string, name: string) =>
    run(async () => {
      setSizes(await invoke('sizes.save', { id, name }))
      return t.common.saved
    })

  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{s.sizes}</h2>
      <p className="text-sm text-neutral-500">{s.sizeNote}</p>
      {message && <p role="status">{message}</p>}
      <ul className="space-y-2">
        {sizes.map((size) => (
          <li key={size.id} className="flex items-center gap-2">
            <input
              aria-label={s.sizeName}
              value={names[size.id] ?? size.name}
              onChange={(e) => setNames({ ...names, [size.id]: e.target.value })}
            />
            <button disabled={busy} onClick={() => save(size.id, names[size.id] ?? size.name)}>
              {s.rename}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  setSizes(await invoke('sizes.archive', { id: size.id, archived: !size.archivedAt }))
                })
              }
            >
              {size.archivedAt ? s.restore : s.remove}
            </button>
            {size.archivedAt && <span className="text-amber-700">({s.archived})</span>}
          </li>
        ))}
      </ul>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void save(crypto.randomUUID(), newName).then(() => setNewName(''))
        }}
      >
        <input
          aria-label={s.sizeName}
          placeholder={s.sizeName}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button type="submit" disabled={busy}>
          {s.addSize}
        </button>
      </form>
    </section>
  )
}
