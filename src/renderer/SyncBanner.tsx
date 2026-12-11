import { useState } from 'react'
import type { SyncSide, SyncView } from '../core/contract'
import { t } from '../core/texts/fr'
import { formatDateTime } from '../shared/dates'
import { invoke } from './api'

const s = t.sync
const alert =
  'mb-4 rounded border border-amber-400 bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-100'
const totals = Object.entries(s.totals) as [string, string][]

/** Sync messages shown above every page: incomplete folder, import offer, conflict screen, open elsewhere. */
export function SyncBanner({ view, onChange }: { view: SyncView; onChange: (v: SyncView) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (action: () => Promise<SyncView | null>) => {
    setBusy(true)
    setError(null)
    try {
      const next = await action()
      if (next) onChange(next)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const { status, openedElsewhere } = view

  return (
    <>
      {error && (
        <p role="alert" className={alert}>
          {error}
        </p>
      )}
      {openedElsewhere && (
        <p role="alert" className={alert}>
          {s.openedElsewhere(openedElsewhere.deviceName, formatDateTime(openedElsewhere.at))}
        </p>
      )}
      {status.kind === 'missing-dir' && (
        <p role="alert" className={alert}>
          {s.missingDir}
        </p>
      )}
      {status.kind === 'newer-schema' && (
        <p role="alert" className={alert}>
          {s.newerSchema}
        </p>
      )}
      {status.kind === 'incomplete' && (
        <p role="alert" className={`${alert} flex items-center justify-between gap-4`}>
          {s.incomplete}
          <button disabled={busy} onClick={() => run(() => invoke('sync.status'))}>
            {s.retry}
          </button>
        </p>
      )}
      {status.kind === 'import' && (
        <p role="alert" className={`${alert} flex items-center justify-between gap-4`}>
          {s.importAvailable(
            status.remote.deviceName,
            status.remote.at ? formatDateTime(status.remote.at) : '',
          )}
          <button
            disabled={busy}
            onClick={() => confirm(s.importConfirm) && run(() => invoke('sync.import'))}
          >
            {s.import}
          </button>
        </p>
      )}
      {status.kind === 'conflict' && (
        <section role="alert" aria-labelledby="conflict-title" className={alert}>
          <h2 id="conflict-title" className="text-lg font-semibold">
            {s.conflictTitle}
          </h2>
          <p className="mb-3">{s.conflictText}</p>
          <table className="w-full text-left">
            <thead>
              <tr>
                <th />
                <th>{s.device}</th>
                <th>{s.date}</th>
                {totals.map(([key, label]) => (
                  <th key={key}>{label}</th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {(
                [
                  [s.thisDevice, status.local, 'local'],
                  [s.remote, status.remote, 'remote'],
                ] as const
              ).map(([label, side, keep]: readonly [string, SyncSide, 'local' | 'remote']) => (
                <tr key={keep}>
                  <th scope="row">{label}</th>
                  <td>{side.deviceName}</td>
                  <td>{side.at ? formatDateTime(side.at) : '—'}</td>
                  {totals.map(([key]) => (
                    <td key={key}>{side.counts[key] ?? 0}</td>
                  ))}
                  <td>
                    <button
                      disabled={busy}
                      onClick={() => confirm(s.keepConfirm) && run(() => invoke('sync.resolve', { keep }))}
                    >
                      {s.keep}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  )
}
