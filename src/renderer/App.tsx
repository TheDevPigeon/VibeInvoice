import { useEffect, useRef, useState } from 'react'
import type { BackupStatus, SyncView } from '../core/contract'
import { registeredModules } from '../core/registry'
import { t } from '../core/texts/fr'
import { invoke } from './api'
import { SettingsPage } from './pages/Settings'
import { SyncBanner } from './SyncBanner'

const settingsItem = { label: t.nav.settings, path: 'settings', order: 1000 }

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
                aria-current={path?.startsWith(item.path) ? 'page' : undefined}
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
        ) : null}
      </main>
      <dialog
        ref={search}
        aria-label={t.search.title}
        className="m-auto w-[32rem] rounded p-4 backdrop:bg-black/30"
      >
        <input autoFocus className="w-full" placeholder={t.search.placeholder} aria-label={t.search.title} />
        <p className="mt-3 text-sm text-neutral-500">{t.search.soon}</p>
      </dialog>
    </div>
  )
}
