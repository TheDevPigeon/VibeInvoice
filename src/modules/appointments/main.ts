import { Notification, shell } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Bus } from '../../core/bus'
import { UserError } from '../../core/errors'
import type { Job } from '../../core/scheduler'
import { t } from '../../core/texts/fr'
import type { Db } from '../../main/db/client'
import { registerIpc } from '../../main/ipc'
import { todayInMontreal } from '../../shared/dates'
import { appointmentsInputs } from './contract'
import { createAppointmentsService, type AppointmentsDeps } from './service'

export function setupAppointments(db: Db, bus: Bus, deps: AppointmentsDeps, tmpDir: string) {
  const svc = createAppointmentsService(db, bus, deps)
  registerIpc(appointmentsInputs, {
    'appointments.list': (f) => svc.list(f),
    'appointments.get': ({ id }) => svc.get(id),
    'appointments.save': (input) => svc.save(input),
    'appointments.move': ({ id, startsAt, confirmed }) => svc.move(id, startsAt, confirmed),
    'appointments.status': ({ id, status }) => svc.setStatus(id, status),
    'appointments.invoice': ({ id }) => svc.createInvoice(id),
    // Opens the .ics with the default agenda app, which offers to add it.
    'appointments.ics': async ({ id }) => {
      const file = join(
        tmpDir,
        `${t.appointments.title} ${todayInMontreal(new Date(svc.get(id).startsAt))}.ics`,
      )
      mkdirSync(tmpDir, { recursive: true })
      writeFileSync(file, svc.ics(id))
      const error = await shell.openPath(file)
      if (error) throw new UserError(error)
      return file
    },
  })
  const reminders: Job = {
    id: 'appointments.reminders',
    run: () => {
      const due = svc.newReminders()
      if (due.length)
        new Notification({ title: t.app.name, body: t.appointments.reminderNotification(due.length) }).show()
    },
  }
  return { svc, jobs: [reminders] }
}
