import { useEffect, useState, type FormEvent } from 'react'
import type { BackupFile, BackupStatus } from '../../core/contract'
import type { Settings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { centsToInput, parseDollars } from '../../shared/money'
import { invoke } from '../api'

const s = t.settings
const field = 'flex flex-col gap-1'

export function SettingsPage({ onChange }: { onChange: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [threshold, setThreshold] = useState('')
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [backups, setBackups] = useState<BackupFile[]>([])
  const [syncDir, setSyncDir] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refreshBackups = async () => {
    setStatus(await invoke('backup.status'))
    setBackups(await invoke('backup.list'))
    setSyncDir((await invoke('sync.status')).dir)
    onChange()
  }
  useEffect(() => {
    invoke('settings.get').then(
      (v) => {
        setSettings(v)
        setThreshold(centsToInput(v.smallSupplierThresholdCents))
      },
      (e: Error) => setMessage(e.message),
    )
    refreshBackups().catch((e: Error) => setMessage(e.message))
  }, [])

  /** Disables every button while an action runs: a double click cannot run it twice. */
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setMessage(null)
    try {
      const done = await action()
      if (typeof done === 'string') setMessage(done)
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!settings) return <p>{message ?? t.common.loading}</p>
  const company = (key: keyof Settings['company'], value: string) =>
    setSettings({ ...settings, company: { ...settings.company, [key]: value } })

  const save = (e: FormEvent) => {
    e.preventDefault()
    const cents = parseDollars(threshold)
    if (cents === null) return setMessage(s.thresholdInvalid)
    void run(async () => {
      setSettings(await invoke('settings.update', { ...settings, smallSupplierThresholdCents: cents }))
      return t.common.saved
    })
  }

  return (
    <div className="max-w-2xl space-y-8">
      <h1 className="text-2xl font-semibold">{s.title}</h1>
      {message && <p role="status">{message}</p>}

      <form onSubmit={save} className="space-y-6">
        <fieldset className="space-y-3">
          <legend className="mb-2 text-lg font-semibold">{s.company}</legend>
          <label className={field}>
            {s.companyName}
            <input value={settings.company.name} onChange={(e) => company('name', e.target.value)} />
          </label>
          <label className={field}>
            {s.address}
            <textarea value={settings.company.address} onChange={(e) => company('address', e.target.value)} />
          </label>
          <label className={field}>
            {s.phone}
            <input
              type="tel"
              value={settings.company.phone}
              onChange={(e) => company('phone', e.target.value)}
            />
          </label>
          <label className={field}>
            {s.email}
            <input
              type="email"
              value={settings.company.email}
              onChange={(e) => company('email', e.target.value)}
            />
          </label>
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="mb-2 text-lg font-semibold">{s.invoicing}</legend>
          <label className={field}>
            {s.invoicePrefix}
            <input
              value={settings.invoicePrefix}
              onChange={(e) => setSettings({ ...settings, invoicePrefix: e.target.value })}
            />
          </label>
          <label className={field}>
            {s.paymentTermsDays}
            <input
              type="number"
              min={0}
              max={365}
              value={settings.paymentTermsDays}
              onChange={(e) => setSettings({ ...settings, paymentTermsDays: Number(e.target.value) })}
            />
          </label>
          <label className={field}>
            {s.threshold}
            <input inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </label>
          <label className={field}>
            {t.backup.keep}
            <input
              type="number"
              min={1}
              max={365}
              value={settings.backupKeep}
              onChange={(e) => setSettings({ ...settings, backupKeep: Number(e.target.value) })}
            />
          </label>
        </fieldset>
        <button type="submit" disabled={busy}>
          {busy ? t.common.saving : t.common.save}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t.backup.title}</h2>
        <p>
          {t.backup.folder} : <strong>{status?.dir ?? t.common.none}</strong>
        </p>
        <p className="text-sm text-neutral-500">{t.backup.folderHint}</p>
        <div className="flex gap-2">
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                await invoke('backup.chooseDir')
                await refreshBackups()
              })
            }
          >
            {t.backup.choose}
          </button>
          <button
            disabled={busy || !status?.dir}
            onClick={() =>
              run(async () => {
                await invoke('backup.now')
                await refreshBackups()
                return t.backup.done
              })
            }
          >
            {t.backup.now}
          </button>
        </div>
        <h3 className="font-semibold">{t.backup.list}</h3>
        {backups.length === 0 ? (
          <p className="text-neutral-500">{t.backup.empty}</p>
        ) : (
          <ul className="space-y-1">
            {backups.map((b) => (
              <li key={b.file} className="flex items-center justify-between gap-4">
                <span>{new Date(b.at).toLocaleString('fr-CA', { timeZone: 'America/Toronto' })}</span>
                <button
                  disabled={busy}
                  onClick={() =>
                    confirm(t.backup.restoreConfirm) && run(() => invoke('backup.restore', { file: b.file }))
                  }
                >
                  {t.backup.restore}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">{t.sync.title}</h2>
        <p>
          {t.sync.folder} : <strong>{syncDir ?? t.common.none}</strong>
        </p>
        <p className="text-sm text-neutral-500">{t.sync.folderHint}</p>
        <div className="flex gap-2">
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                await invoke('sync.chooseDir')
                await refreshBackups()
              })
            }
          >
            {t.sync.choose}
          </button>
          <button
            disabled={busy || !syncDir}
            onClick={() =>
              run(async () => {
                await invoke('sync.now')
                await refreshBackups()
                return t.sync.pushed
              })
            }
          >
            {t.sync.now}
          </button>
        </div>
      </section>

      <section>
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              const dir = await invoke('data.export')
              return dir && `${t.export.done} ${dir}`
            })
          }
        >
          {t.export.title}
        </button>
      </section>
    </div>
  )
}
