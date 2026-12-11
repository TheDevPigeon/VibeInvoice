import { useEffect, useState, type ReactNode } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import { formatDayTime, todayInMontreal } from '../../../shared/dates'
import { formatCents } from '../../../shared/money'
import type { AppointmentSummary } from '../../appointments/contract'
import type { DocumentSummary } from '../../invoicing/contract'
import { button } from '../../invoicing/ui/labels'
import type { Dashboard, Threshold } from '../contract'

const d = t.dashboard
const shortMonth = new Intl.DateTimeFormat('fr-CA', { month: 'short', timeZone: 'UTC' })
const longMonth = new Intl.DateTimeFormat('fr-CA', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`)

export function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    invoke('dashboard.get').then(setData, (e: Error) => setError(e.message))
  }, [])
  if (!data) return <p>{error ?? t.common.loading}</p>

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">{d.title}</h1>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Tile label={d.revenue} value={formatCents(data.revenueCents)} hint={d.revenueHint} />
        <Tile label={d.collected} value={formatCents(data.collectedCents)} href="#/payments" />
        <Tile label={d.expenses} value={formatCents(data.expensesCents)} href="#/expenses" />
        <Tile label={d.profit} value={formatCents(data.profitCents)} hint={d.profitHint} />
        <Tile
          label={d.unpaid}
          value={formatCents(data.unpaid.cents)}
          hint={d.count(data.unpaid.count)}
          href="#/documents"
        />
        <Tile
          label={d.overdue}
          value={formatCents(data.overdue.cents)}
          hint={d.count(data.overdue.count)}
          href="#/documents"
        />
      </div>

      {data.threshold && <ThresholdPanel threshold={data.threshold} />}

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title={d.today}>
          <Appointments rows={data.today} />
        </Section>
        <Section title={d.week}>
          <Appointments rows={data.week} />
        </Section>
      </div>

      <Section title={d.todo}>
        {data.todo.reminders.length + data.todo.drafts.length + data.todo.appointments.length === 0 ? (
          <p className="text-neutral-500">{d.nothingToDo}</p>
        ) : (
          <div className="grid gap-6 lg:grid-cols-3">
            <Documents title={d.toRemind} rows={data.todo.reminders} />
            <Documents title={d.drafts} rows={data.todo.drafts} />
            <div>
              <h3 className="font-semibold">{d.toInvoice}</h3>
              <Appointments rows={data.todo.appointments} />
            </div>
          </div>
        )}
      </Section>

      <Section title={d.chart}>
        <RevenueChart months={data.months} />
      </Section>

      <Section title={d.topServices}>
        {data.topServices.length === 0 ? (
          <p className="text-neutral-500">{d.noSales}</p>
        ) : (
          <table className="text-left">
            <thead>
              <tr>
                <th className="pr-8"></th>
                <th className="pr-8 text-right">{d.quantity}</th>
                <th className="text-right">{d.amount}</th>
              </tr>
            </thead>
            <tbody>
              {data.topServices.map((s) => (
                <tr key={s.serviceId}>
                  <td className="pr-8">
                    <a className="underline" href={`#/services/${s.serviceId}`}>
                      {s.name}
                    </a>
                  </td>
                  <td className="pr-8 text-right">{s.quantity}</td>
                  <td className="text-right">{formatCents(s.cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Export />
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Tile(props: { label: string; value: string; hint?: string; href?: string }) {
  const body = (
    <>
      <span className="text-sm text-neutral-500">{props.label}</span>
      <span className="text-2xl font-semibold">{props.value}</span>
      {props.hint && <span className="text-sm text-neutral-500">{props.hint}</span>}
    </>
  )
  const box = 'flex flex-col gap-1 rounded border border-neutral-200 p-4 dark:border-neutral-700'
  return props.href ? (
    <a href={props.href} className={`${box} hover:bg-neutral-50 dark:hover:bg-neutral-800`}>
      {body}
    </a>
  ) : (
    <div className={box}>{body}</div>
  )
}

function Appointments({ rows }: { rows: AppointmentSummary[] }) {
  if (rows.length === 0) return <p className="text-neutral-500">{d.noAppointments}</p>
  return (
    <ul className="space-y-1">
      {rows.map((a) => (
        <li key={a.id}>
          <a className="underline" href={`#/appointments/${a.id}`}>
            {formatDayTime(a.startsAt)}
          </a>{' '}
          — {a.customerName}
          {a.services && <span className="text-neutral-500"> · {a.services}</span>}
        </li>
      ))}
    </ul>
  )
}

function Documents({ title, rows }: { title: string; rows: DocumentSummary[] }) {
  return (
    <div>
      <h3 className="font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-neutral-500">{t.common.none}</p>
      ) : (
        <ul className="space-y-1">
          {rows.map((x) => (
            <li key={x.id}>
              <a className="underline" href={`#/documents/${x.id}`}>
                {t.documents.kinds[x.kind]} {x.number ?? t.documents.draftNumber}
              </a>{' '}
              — {x.customerName}
              {x.balanceCents > 0 && (
                <span className="text-neutral-500"> · {formatCents(x.balanceCents)}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** One series, one hue; exact values on hover and in the table below. */
function RevenueChart({ months }: { months: Dashboard['months'] }) {
  const max = Math.max(1, ...months.map((m) => m.revenueCents))
  return (
    <div className="space-y-2">
      <div
        className="flex h-48 items-end gap-0.5 border-b border-neutral-300 dark:border-neutral-600"
        aria-hidden
      >
        {months.map((m, i) => (
          <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end">
            {i === months.length - 1 && (
              <span className="text-xs text-neutral-600 dark:text-neutral-300">
                {formatCents(m.revenueCents)}
              </span>
            )}
            <div
              title={`${longMonth.format(monthDate(m.month))} : ${formatCents(m.revenueCents)}`}
              className="w-full max-w-10 rounded-t bg-blue-600 hover:bg-blue-800 dark:bg-blue-400 dark:hover:bg-blue-300"
              style={{ height: `${(Math.max(0, m.revenueCents) / max) * 100}%` }}
            />
          </div>
        ))}
      </div>
      <div className="flex gap-0.5 text-xs text-neutral-500" aria-hidden>
        {months.map((m) => (
          <span key={m.month} className="flex-1 text-center">
            {shortMonth.format(monthDate(m.month))}
          </span>
        ))}
      </div>
      <details>
        <summary className="cursor-pointer text-sm">{d.chartTable}</summary>
        <table aria-label={d.chart} className="mt-2 text-left">
          <thead>
            <tr>
              <th className="pr-8">{d.month}</th>
              <th className="text-right">{d.amount}</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <td className="pr-8">{longMonth.format(monthDate(m.month))}</td>
                <td className="text-right">{formatCents(m.revenueCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}

function ThresholdPanel({ threshold }: { threshold: Threshold }) {
  const message =
    threshold.level === 'exceeded'
      ? d.thresholdExceeded
      : threshold.level === 'warning'
        ? d.thresholdWarning
        : null
  const percent = Math.min(100, (threshold.windowCents / Math.max(1, threshold.thresholdCents)) * 100)
  return (
    <Section title={d.threshold}>
      <p>{d.thresholdSales(formatCents(threshold.windowCents), formatCents(threshold.thresholdCents))}</p>
      <meter
        className="w-full max-w-xl"
        min={0}
        max={threshold.thresholdCents}
        low={threshold.thresholdCents * 0.8}
        high={threshold.thresholdCents}
        optimum={0}
        value={threshold.windowCents}
        aria-label={`${d.threshold} : ${Math.round(percent)} %`}
      />
      {message && (
        <p
          role="alert"
          className={
            threshold.level === 'exceeded' ? 'font-semibold text-red-700 dark:text-red-400' : 'text-amber-700'
          }
        >
          {threshold.level === 'exceeded' ? '⛔ ' : '⚠️ '}
          {message}
        </p>
      )}
      <table className="text-left">
        <tbody>
          {threshold.quarters.map((q) => (
            <tr key={q.from}>
              <td className="pr-8">{q.label}</td>
              <td className="text-right">{formatCents(q.salesCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-sm text-neutral-500">{d.thresholdNote}</p>
    </Section>
  )
}

function Export() {
  const today = todayInMontreal()
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`)
  const [to, setTo] = useState(today)
  const { busy, message, run } = useAction()
  return (
    <Section title={d.export}>
      <p className="text-sm text-neutral-500">{d.exportHint}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          {d.from}
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          {d.to}
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button
          className={button}
          disabled={busy}
          onClick={() =>
            run(async () => {
              const dir = await invoke('dashboard.export', { from, to })
              return dir ? d.exported(dir) : null
            })
          }
        >
          {d.exportButton}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </Section>
  )
}
