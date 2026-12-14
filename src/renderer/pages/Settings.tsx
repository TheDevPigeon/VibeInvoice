import { useEffect, useState, type FormEvent } from 'react'
import type { BackupFile, BackupStatus } from '../../core/contract'
import type { Settings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import { attachmentUrl } from '../../shared/attachmentUrl'
import { centsToInput, parseDollars } from '../../shared/money'
import { parsePercent, percentToInput } from '../../shared/tax'
import { invoke } from '../api'

const s = t.settings
const field = 'flex flex-col gap-1'

export function SettingsPage({ onChange }: { onChange: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [threshold, setThreshold] = useState('')
  const [status, setStatus] = useState<BackupStatus | null>(null)
  const [backups, setBackups] = useState<BackupFile[]>([])
  const [syncDir, setSyncDir] = useState<string | null>(null)
  const [pdfDir, setPdfDir] = useState<string | null>(null)
  // Tax rates as typed ("9,975"); parsed on save.
  const [rates, setRates] = useState<{ code: 'TPS' | 'TVQ'; rate: string; effectiveFrom: string }[]>([])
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
        setRates(v.tax.rates.map((r) => ({ ...r, rate: percentToInput(r.rate) })))
      },
      (e: Error) => setMessage(e.message),
    )
    refreshBackups().catch((e: Error) => setMessage(e.message))
    invoke('pdf.dir').then(setPdfDir, (e: Error) => setMessage(e.message))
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
  const tax = (patch: Partial<Settings['tax']>) =>
    setSettings({ ...settings, tax: { ...settings.tax, ...patch } })
  const setRate = (i: number, patch: Partial<(typeof rates)[number]>) =>
    setRates(rates.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  const save = (e: FormEvent) => {
    e.preventDefault()
    const cents = parseDollars(threshold)
    if (cents === null) return setMessage(s.thresholdInvalid)
    const parsedRates: Settings['tax']['rates'] = []
    for (const r of rates) {
      const rate = parsePercent(r.rate)
      if (rate === null || !r.effectiveFrom) return setMessage(s.taxRateInvalid)
      parsedRates.push({ ...r, rate })
    }
    void run(async () => {
      setSettings(
        await invoke('settings.update', {
          ...settings,
          smallSupplierThresholdCents: cents,
          tax: { ...settings.tax, rates: parsedRates },
        }),
      )
      return t.common.saved
    })
  }

  return (
    <div className="max-w-2xl space-y-4">
      <h1>{s.title}</h1>
      {message && <p role="status">{message}</p>}

      <form onSubmit={save} className="space-y-4">
        <div className="card">
          <fieldset className="space-y-3">
            <legend className="mb-2 text-lg font-semibold">{s.company}</legend>
            <label className={field}>
              {s.companyName}
              <input value={settings.company.name} onChange={(e) => company('name', e.target.value)} />
            </label>
            <label className={field}>
              {s.address}
              <textarea
                value={settings.company.address}
                onChange={(e) => company('address', e.target.value)}
              />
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
        </div>
        <div className="card">
          <fieldset className="space-y-3">
            <legend className="mb-2 text-lg font-semibold">{s.taxes}</legend>
            <p className="text-sm muted">{s.taxHint}</p>
            <label className="flex w-fit items-center gap-2" data-tip={t.tips.taxRegistered}>
              <input
                type="checkbox"
                checked={settings.tax.registered}
                onChange={(e) => tax({ registered: e.target.checked })}
              />
              {s.taxRegistered}
            </label>
            <label className={field} data-tip={t.tips.taxEffectiveFrom}>
              {s.taxEffectiveFrom}
              <input
                type="date"
                value={settings.tax.effectiveFrom}
                onChange={(e) => tax({ effectiveFrom: e.target.value })}
              />
            </label>
            <label className={field} data-tip={t.tips.taxNumber}>
              {s.tpsNumber}
              <input value={settings.tax.tpsNumber} onChange={(e) => tax({ tpsNumber: e.target.value })} />
            </label>
            <label className={field} data-tip={t.tips.taxNumber}>
              {s.tvqNumber}
              <input value={settings.tax.tvqNumber} onChange={(e) => tax({ tvqNumber: e.target.value })} />
            </label>
            <p>{s.taxRates}</p>
            {rates.length === 0 && <p className="text-sm muted">{s.taxNoRates}</p>}
            {rates.map((r, i) => (
              <div key={i} className="flex items-end gap-2">
                <select
                  aria-label={`${s.taxRates} ${i + 1}`}
                  value={r.code}
                  onChange={(e) => setRate(i, { code: e.target.value as 'TPS' | 'TVQ' })}
                >
                  <option value="TPS">TPS</option>
                  <option value="TVQ">TVQ</option>
                </select>
                <label className={field} data-tip={t.tips.taxRate}>
                  {s.taxRate}
                  <input
                    inputMode="decimal"
                    value={r.rate}
                    onChange={(e) => setRate(i, { rate: e.target.value })}
                  />
                </label>
                <label className={field}>
                  {s.taxRateFrom}
                  <input
                    type="date"
                    value={r.effectiveFrom}
                    onChange={(e) => setRate(i, { effectiveFrom: e.target.value })}
                  />
                </label>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setRates([...rates, { code: 'TPS', rate: '', effectiveFrom: '' }])}
            >
              {s.taxRateAdd}
            </button>
          </fieldset>
        </div>
        <div className="card">
          <fieldset className="space-y-3">
            <legend className="mb-2 text-lg font-semibold">{s.invoicing}</legend>
            <label className={field}>
              {s.invoicePrefix}
              <input
                value={settings.invoicePrefix}
                onChange={(e) => setSettings({ ...settings, invoicePrefix: e.target.value })}
              />
            </label>
            <label className={field} data-tip={t.tips.paymentTerms}>
              {s.paymentTermsDays}
              <input
                type="number"
                min={0}
                max={365}
                value={settings.paymentTermsDays}
                onChange={(e) => setSettings({ ...settings, paymentTermsDays: Number(e.target.value) })}
              />
            </label>
            <label className={field} data-tip={t.tips.threshold}>
              {s.threshold}
              <input inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
            </label>
            <label className={field} data-tip={t.tips.backupKeep}>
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
        </div>
        <button type="submit" disabled={busy}>
          {busy ? t.common.saving : t.common.save}
        </button>
      </form>

      <section className="card space-y-3">
        <h2>{s.logo}</h2>
        {settings.logo ? (
          <img src={attachmentUrl(settings.logo)} alt={s.logo} className="max-h-20" />
        ) : (
          <p className="muted">{s.logoNone}</p>
        )}
        <button
          disabled={busy}
          data-tip={t.tips.logo}
          onClick={() =>
            run(async () => {
              const { logo } = await invoke('settings.chooseLogo')
              setSettings({ ...settings, logo })
            })
          }
        >
          {s.logoChoose}
        </button>
      </section>

      <section className="card space-y-3">
        <h2>{s.pdfDir}</h2>
        <p>
          {s.pdfDir} : <strong>{pdfDir ?? t.common.none}</strong>
        </p>
        <button
          disabled={busy}
          data-tip={t.tips.pdfDir}
          onClick={() =>
            run(async () => {
              const dir = await invoke('pdf.chooseDir')
              if (dir) setPdfDir(dir)
            })
          }
        >
          {s.pdfChoose}
        </button>
      </section>

      <section className="card space-y-3">
        <h2>{t.backup.title}</h2>
        <p>
          {t.backup.folder} : <strong>{status?.dir ?? t.common.none}</strong>
        </p>
        <p className="text-sm muted">{t.backup.folderHint}</p>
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
            data-tip={t.tips.backupNow}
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
          <p className="muted">{t.backup.empty}</p>
        ) : (
          <ul className="space-y-1">
            {backups.map((b) => (
              <li key={b.file} className="flex items-center justify-between gap-4">
                <span>{new Date(b.at).toLocaleString('fr-CA', { timeZone: 'America/Toronto' })}</span>
                <button
                  disabled={busy}
                  data-tip={t.tips.restore}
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

      <section className="card space-y-3">
        <h2>{t.sync.title}</h2>
        <p>
          {t.sync.folder} : <strong>{syncDir ?? t.common.none}</strong>
        </p>
        <p className="text-sm muted">{t.sync.folderHint}</p>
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
            data-tip={t.tips.syncNow}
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

      <section className="card">
        <button
          disabled={busy}
          data-tip={t.tips.exportAll}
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
