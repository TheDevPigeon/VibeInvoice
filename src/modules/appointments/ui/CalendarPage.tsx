import FullCalendar, { type EventSourceFuncInfo } from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import interactionPlugin from '@fullcalendar/react/interaction'
import frCa from '@fullcalendar/react/locales/fr-ca'
import '@fullcalendar/react/skeleton.css'
import classicTheme from '@fullcalendar/react/themes/classic'
import '@fullcalendar/react/themes/classic/palette.css'
import '@fullcalendar/react/themes/classic/theme.css'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import { useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { montrealToUtc } from '../../../shared/dates'
import { button } from '../../invoicing/ui/labels'
import type { AppointmentStatus } from '../contract'

const a = t.appointments
const colors: Record<AppointmentStatus, string> = {
  planned: '#2563eb',
  in_progress: '#d97706',
  done: '#16a34a',
  cancelled: '#9ca3af',
  no_show: '#dc2626',
}

/** Day, week and month calendar (FullCalendar), always in Montréal time. */
export function CalendarPage() {
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1>{a.title}</h1>
        <a className={button} href="#/appointments/new">
          {a.new}
        </a>
      </div>
      <p className="text-sm muted">{a.hint}</p>
      {error && <p role="alert">{error}</p>}
      <div className="calendar card p-3">
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin, classicTheme]}
          locale={frCa}
          timeZone="America/Toronto"
          initialView="timeGridWeek"
          headerToolbar={{
            start: 'prev,next today',
            center: 'title',
            end: 'dayGridMonth,timeGridWeek,timeGridDay',
          }}
          slotMinTime="06:00:00"
          slotMaxTime="22:00:00"
          allDaySlot={false}
          nowIndicator
          height="auto"
          selectable
          editable
          eventDurationEditable={false}
          events={(range: EventSourceFuncInfo) =>
            invoke('appointments.list', {
              from: new Date(range.startStr).toISOString(),
              to: new Date(range.endStr).toISOString(),
            }).then((rows) =>
              rows.map((r) => ({
                id: r.id,
                title: [r.customerName, r.services].filter(Boolean).join(' — '),
                start: r.startsAt,
                end: new Date(Date.parse(r.startsAt) + r.durationMin * 60_000).toISOString(),
                color: colors[r.status],
              })),
            )
          }
          select={(s) => {
            // Month view gives a day: start at 9:00 that day.
            const start = s.allDay ? montrealToUtc(`${s.startStr}T09:00`) : new Date(s.startStr).toISOString()
            location.hash = `#/appointments/new?start=${encodeURIComponent(start)}`
          }}
          eventClick={(e) => {
            location.hash = `#/appointments/${e.event.id}`
          }}
          eventDrop={(e) => {
            const startsAt = new Date(e.event.startStr).toISOString()
            const move = (confirmed: boolean) =>
              invoke('appointments.move', { id: e.event.id, startsAt, confirmed })
            move(false)
              .then((r) => (r.appointment || !confirm(a.confirmWarnings(r.warnings)) ? r : move(true)))
              .then(
                (r) => r.appointment || e.revert(),
                (err: Error) => {
                  e.revert()
                  setError(err.message)
                },
              )
          }}
        />
      </div>
    </div>
  )
}
