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
import { Icon } from './icons'
import { CorrectionsPage } from './pages/Corrections'
import { SettingsPage } from './pages/Settings'
import { SearchDialog } from './SearchDialog'
import { SyncBanner } from './SyncBanner'

const settingsItem = { label: t.nav.settings, path: 'settings', order: 1000 }
const correctionsItem = { label: t.nav.corrections, path: 'corrections', order: 990 }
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
  const menu = [
    ...registeredModules().flatMap((m) => (m.menu ? [m.menu] : [])),
    correctionsItem,
    settingsItem,
  ].sort((a, b) => a.order - b.order)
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

  // Phone: the menu bar scrolls sideways; keep the current page's item in view.
  useEffect(() => {
    document.querySelector('nav [aria-current=page]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [path])

  useEffect(() => {
    void refreshSync()
    // Coming back to the app (another computer may have synced meanwhile).
    window.addEventListener('focus', refreshSync)
    return () => window.removeEventListener('focus', refreshSync)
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

  const isMac = navigator.userAgent.includes('Mac')
  return (
    // Phone (under md): the menu is a bar on top, its items scroll sideways.
    <div className="flex h-screen flex-col gap-2 p-2 md:flex-row md:gap-4 md:p-4">
      <nav
        aria-label="Menu principal"
        className="glass-bar relative z-10 flex shrink-0 items-center gap-2 p-2 [--gx:0.5rem] [--gy:0.5rem] md:w-[17rem] md:flex-col md:items-stretch md:gap-4 md:p-3 md:[--gx:1rem] md:[--gy:1rem]"
      >
        <div className="flex items-center gap-2.5 px-2 pt-1 max-md:hidden">
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-lg bg-[var(--ink)] font-semibold text-white dark:text-neutral-900"
          >
            C
          </span>
          <span className="leading-tight font-medium">{t.app.name}</span>
        </div>
        <button
          className="shrink-0 justify-between rounded-xl font-normal"
          data-tip={t.nav.searchTip}
          data-tip-side="right"
          onClick={() => search.current?.showModal()}
        >
          <span className="flex items-center gap-2 muted">
            <Icon name="search" className="size-4" />
            <span className="max-md:sr-only">{t.nav.search}</span>
          </span>
          <kbd className="rounded-md border border-[var(--line)] px-1.5 font-mono text-xs muted max-md:hidden">
            {isMac ? '⌘K' : 'Ctrl+K'}
          </kbd>
        </button>
        <ul className="flex gap-1 overflow-x-auto max-md:[scrollbar-width:none] md:block md:space-y-1">
          {menu.map((item) => (
            <li key={item.path} data-tip={t.nav.tips[item.path]} data-tip-side="right">
              <a
                href={`#/${item.path}`}
                aria-current={path?.split('/')[0] === item.path ? 'page' : undefined}
                className="flex h-9 items-center gap-2.5 rounded-xl px-3 text-[15px] whitespace-nowrap no-underline transition-colors hover:bg-white/40 aria-[current=page]:bg-white/75 aria-[current=page]:font-medium aria-[current=page]:text-[var(--accent)] aria-[current=page]:ring-1 aria-[current=page]:ring-[var(--line)] dark:hover:bg-white/10 dark:aria-[current=page]:bg-white/15 dark:aria-[current=page]:text-white"
              >
                <Icon name={item.path} />
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {/* The scroller is inside: the glass layer of <main> must not scroll with the page. */}
      <main className="glass min-h-0 min-w-0 flex-1 overflow-hidden [--gx:0.5rem] [--gy:4.5rem] md:[--gx:19rem] md:[--gy:1rem]">
        <div className="h-full overflow-auto p-3 md:p-8">
          <div className="mx-auto max-w-6xl space-y-4">
            {warning && (
              <p role="alert" className="notice">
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
            ) : path === 'corrections' ? (
              <CorrectionsPage onChange={() => invoke('backup.status').then(setBackup, console.error)} />
            ) : (
              moduleRoutes.map((route) => route(path ?? '')).find(Boolean)
            )}
          </div>
        </div>
      </main>
      <SearchDialog ref={search} />
    </div>
  )
}
