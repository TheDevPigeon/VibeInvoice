import type { ReactNode } from 'react'
import { AppointmentPage, NewAppointmentPage } from './AppointmentPage'
import { CalendarPage } from './CalendarPage'

/** Pages of the Rendez-vous module: #/appointments, #/appointments/<id>, #/appointments/new?start=&customer=&vehicle=. */
export function appointmentsRoute(path: string): ReactNode | null {
  const [route = '', query] = path.split('?')
  const [section, id] = route.split('/')
  if (section !== 'appointments') return null
  if (!id) return <CalendarPage />
  if (id === 'new') return <NewAppointmentPage key={path} query={new URLSearchParams(query)} />
  return <AppointmentPage key={id} id={id} />
}
