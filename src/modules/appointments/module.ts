import type { ModuleDecl } from '../../core/registry'
import { t } from '../../core/texts/fr'
import type { AppointmentStatus } from './contract'

declare module '../../core/bus' {
  interface DomainEvents {
    AppointmentScheduled: { id: string; startsAt: string }
    AppointmentRescheduled: { id: string; startsAt: string }
    AppointmentStatusChanged: { id: string; status: AppointmentStatus }
    AppointmentCompleted: { id: string }
    AppointmentReminderNotified: { id: string }
  }
}

export const appointmentsModule: ModuleDecl = {
  id: 'appointments',
  menu: { label: t.nav.appointments, path: 'appointments', order: 20 },
  emits: [
    'AppointmentScheduled',
    'AppointmentRescheduled',
    'AppointmentStatusChanged',
    'AppointmentCompleted',
    'AppointmentReminderNotified',
  ],
  listens: ['CustomerAnonymized'],
  jobs: ['appointments.reminders'],
}
