import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { formatDayTime } from '../../../shared/dates'
import { button } from '../../invoicing/ui/labels'
import type { AppointmentSummary } from '../contract'

const a = t.appointments

/** On the vehicle page: its appointments (service history), newest first, and « Nouveau rendez-vous ». */
export function VehicleAppointments({ vehicleId, customerId }: { vehicleId: string; customerId: string }) {
  const [rows, setRows] = useState<AppointmentSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    invoke('appointments.list', { vehicleId }).then(
      (r) => setRows(r.reverse()),
      (e: Error) => setError(e.message),
    )
  }, [vehicleId])
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{a.history}</h2>
        <a className={button} href={`#/appointments/new?customer=${customerId}&vehicle=${vehicleId}`}>
          {a.new}
        </a>
      </div>
      {error && <p role="alert">{error}</p>}
      {rows?.length === 0 && <p className="text-neutral-500">{a.noHistory}</p>}
      {rows && rows.length > 0 && (
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-neutral-200 dark:border-neutral-700">
              <th className="py-1">{a.date}</th>
              <th>{a.services}</th>
              <th>{a.status}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-neutral-100 dark:border-neutral-800">
                <td className="py-1">
                  <a className="underline" href={`#/appointments/${r.id}`}>
                    {formatDayTime(r.startsAt)}
                  </a>
                </td>
                <td>{r.services}</td>
                <td>{a.statuses[r.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
