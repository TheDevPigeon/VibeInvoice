import { forwardRef, useEffect, useState } from 'react'
import { t } from '../core/texts/fr'
import type { SearchHit } from '../modules/customers/contract'
import type { DocumentHit } from '../modules/invoicing/contract'
import { invoke } from './api'

/** Cmd/Ctrl+K: customers, plates and document numbers. */
export const SearchDialog = forwardRef<HTMLDialogElement>(function SearchDialog(_props, ref) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<(SearchHit | DocumentHit)[]>([])
  useEffect(() => {
    let current = true
    const timer = setTimeout(
      () =>
        Promise.all([invoke('search.quick', { q }), invoke('documents.search', { q })]).then(
          ([people, documents]) => current && setHits([...people, ...documents]),
          console.error,
        ),
      120,
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [q])
  const close = () => (ref && typeof ref === 'object' ? ref.current?.close() : undefined)

  return (
    <dialog
      ref={ref}
      aria-label={t.search.title}
      className="glass-pop m-auto mt-[15vh] w-[36rem] p-4 [--gx:calc((100vw_-_36rem)/2)] [--gy:15vh]"
      onClose={() => setQ('')}
    >
      <input
        autoFocus
        className="w-full"
        placeholder={t.search.placeholder}
        aria-label={t.search.title}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {q.trim().length < 2 ? (
        <p className="mt-3 text-sm muted">{t.search.hint}</p>
      ) : hits.length === 0 ? (
        <p className="mt-3 text-sm muted">{t.search.none}</p>
      ) : (
        <ul className="mt-3 space-y-1">
          {hits.map((h) => (
            <li key={`${h.kind}-${h.id}`}>
              <a
                className="block rounded-xl px-3 py-2 no-underline hover:bg-white/50 dark:hover:bg-white/10"
                href={`#/${{ customer: 'customers', vehicle: 'vehicles', document: 'documents' }[h.kind]}/${h.id}`}
                onClick={close}
              >
                <span className="font-medium">{h.title}</span>
                {h.detail && <span className="ml-2 text-sm muted">{h.detail}</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
    </dialog>
  )
})
