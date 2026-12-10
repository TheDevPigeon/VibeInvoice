import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import type { Customer } from '../contract'

const c = t.customers

export function CustomersPage() {
  const [q, setQ] = useState('')
  const [archived, setArchived] = useState(false)
  const [page, setPage] = useState(0)
  const [result, setResult] = useState<{ rows: Customer[]; total: number; pageSize: number } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    // Small delay: one query per pause in typing, not one per key.
    const timer = setTimeout(() => {
      invoke('customers.search', { q, archived, page }).then(
        (r) => current && setResult(r),
        (e: Error) => setError(e.message),
      )
    }, 150)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [q, archived, page])

  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{c.title}</h1>
        <a
          href="#/customers/new"
          className="rounded border border-neutral-300 px-3 py-1 dark:border-neutral-600"
        >
          {c.new}
        </a>
      </div>
      <div className="flex items-center gap-4">
        <input
          type="search"
          className="w-96"
          aria-label={c.searchLabel}
          placeholder={c.searchLabel}
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPage(0)
          }}
        />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={archived}
            onChange={(e) => {
              setArchived(e.target.checked)
              setPage(0)
            }}
          />
          {c.showArchived}
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {!result ? (
        <p>{t.common.loading}</p>
      ) : result.total === 0 ? (
        <p className="text-neutral-500">{q || archived ? c.noMatch : c.empty}</p>
      ) : (
        <>
          <p className="text-sm text-neutral-500">{c.count(result.total)}</p>
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-700">
                <th className="py-1">{c.name}</th>
                <th>{c.companyName}</th>
                <th>{c.phone}</th>
                <th>{c.email}</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((r) => (
                <tr key={r.id} className="border-b border-neutral-100 dark:border-neutral-800">
                  <td className="py-1">
                    <a className="underline" href={`#/customers/${r.id}`}>
                      {r.name || r.companyName}
                    </a>
                  </td>
                  <td>{r.name ? r.companyName : ''}</td>
                  <td>{r.phone}</td>
                  <td>{r.email}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pages > 1 && (
            <nav className="flex items-center gap-3" aria-label="Pagination">
              <button disabled={page === 0} onClick={() => setPage(page - 1)}>
                {c.previous}
              </button>
              <span>{c.page(page + 1, pages)}</span>
              <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                {c.next}
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  )
}
