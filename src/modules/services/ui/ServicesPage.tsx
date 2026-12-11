import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { NamesEditor } from '../../../renderer/NamesEditor'
import { useAction } from '../../../renderer/useAction'
import { formatCents } from '../../../shared/money'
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
      <NamesEditor
        title={s.sizes}
        note={s.sizeNote}
        nameLabel={s.sizeName}
        addLabel={s.addSize}
        load={() => invoke('vehicles.sizes')}
        save={(id, name) => invoke('sizes.save', { id, name })}
        archive={(id, archived) => invoke('sizes.archive', { id, archived })}
      />
    </div>
  )
}
