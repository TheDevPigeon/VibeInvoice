import { useEffect, useRef, useState } from 'react'
import type { BackupStatus, SyncView } from '../core/contract'
import { registeredModules } from '../core/registry'
import { t } from '../core/texts/fr'
import '../modules'
import { appointmentsRoute } from '../modules/appointments/ui'
import { customersRoute } from '../modules/customers/ui'
import { dashboardRoute } from '../modules/dashboard/ui'
import { expensesRoute } from '../modules/expenses/ui'
import { documentsRoute } from '../modules/invoicing/ui'
import { paymentsRoute } from '../modules/payments/ui'
import { servicesRoute } from '../modules/services/ui'
import { invoke } from './api'
import { SettingsPage } from './pages/Settings'
import { SearchDialog } from './SearchDialog'
import { SyncBanner } from './SyncBanner'

const settingsItem = { label: t.nav.settings, path: 'settings', order: 1000 }
/** Each module's pages, by hash path. One line per module with screens. */
const moduleRoutes = [
  appointmentsRoute,
  customersRoute,
  dashboardRoute,
  expensesRoute,
  documentsRoute,
  paymentsRoute,
  servicesRoute,
]
/** Cmd/Ctrl+N creates what the current page lists. */
const newPaths: Record<string, string> = {
  services: '#/services/new',
  packages: '#/packages/new',
  documents: '#/documents/new/invoice',
  appointments: '#/appointments/new',
}

function useHashPath() {
  const read = () => location.hash.replace(/^#\/?/, '')
  const [path, setPath] = useState(read)
  useEffect(() => {
    const onChange = () => setPath(read())
    addEventListener('hashchange', onChange)
    return () => removeEventListener('hashchange', onChange)
  }, [])
  return path
}

export function App() {
  const menu = [...registeredModules().flatMap((m) => (m.menu ? [m.menu] : [])), settingsItem].sort(
    (a, b) => a.order - b.order,
  )
  const path = useHashPath() || menu[0]?.path
  const [backup, setBackup] = useState<BackupStatus | null>(null)
  const [sync, setSync] = useState<SyncView | null>(null)
  const refreshSync = () => invoke('sync.status').then(setSync, console.error)
  const search = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const refresh = () => invoke('backup.status').then(setBackup, console.error)
    refresh()
    const id = setInterval(refresh, 60_000)
    return () => clearInterval(id)
  }, [path])

  useEffect(() => {
    void refreshSync()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        search.current?.showModal()
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        location.hash = newPaths[location.hash.split('/')[1] ?? ''] ?? '#/customers/new'
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  const warning = !backup
    ? null
    : !backup.dir
      ? t.backup.noFolder
      : backup.error
        ? `${t.backup.failed} ${backup.error}`
        : backup.stale
          ? t.backup.stale
          : null

  return (
    <div className="flex h-screen">
      <nav
        aria-label="Menu principal"
        className="w-56 shrink-0 border-r border-neutral-200 p-3 dark:border-neutral-700"
      >
        <p className="mb-4 font-semibold">{t.app.name}</p>
        <ul className="space-y-1">
          {menu.map((item) => (
            <li key={item.path}>
              <a
                href={`#/${item.path}`}
                aria-current={path?.split('/')[0] === item.path ? 'page' : undefined}
                className="block rounded px-2 py-1 hover:bg-neutral-100 aria-[current=page]:bg-neutral-200 dark:hover:bg-neutral-800 dark:aria-[current=page]:bg-neutral-700"
              >
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main className="flex-1 overflow-auto p-6">
        {warning && (
          <p
            role="alert"
            className="mb-4 rounded border border-amber-400 bg-amber-50 p-3 text-amber-900 dark:bg-amber-950 dark:text-amber-100"
          >
            {warning}
          </p>
        )}
        {sync && <SyncBanner view={sync} onChange={setSync} />}
        {path === 'settings' ? (
          <SettingsPage
            onChange={() => {
              invoke('backup.status').then(setBackup, console.error)
              void refreshSync()
            }}
          />
        ) : (
          moduleRoutes.map((route) => route(path ?? '')).find(Boolean)
        )}
      </main>
      <SearchDialog ref={search} />
    </div>
  )
}
