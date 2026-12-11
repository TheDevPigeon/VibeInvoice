import type { Bus } from '../../core/bus'
import { UserError } from '../../core/errors'
import type { Settings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import * as repo from '../../main/db/appointments/repo'
import { tx, type Db } from '../../main/db/client'
import { eventsOfType } from '../../main/db/core/repo'
import { addDays, formatDayTime, todayInMontreal } from '../../shared/dates'
import { customerLabel, vehicleLabel } from '../customers/contract'
import type { CustomersService } from '../customers/service'
import type { InvoicingService } from '../invoicing/service'
import type {
  Appointment,
  AppointmentInput,
  AppointmentLine,
  AppointmentStatus,
  AppointmentSummary,
  SaveResult,
} from './contract'
import { icsEvent } from './ics'

const a = t.appointments
const MINUTE = 60_000
const DAY = 86_400_000
/** Statuses that do not hold the time slot. */
const FREE: AppointmentStatus[] = ['cancelled', 'no_show']

export type AppointmentsDeps = {
  customers: CustomersService
  invoicing: InvoicingService
  settings: () => Settings
  /** Injected so tests can move the clock. */
  now?: () => Date
}

/** Public API of the Rendez-vous module. */
export function createAppointmentsService(db: Db, bus: Bus, deps: AppointmentsDeps) {
  const now = deps.now ?? (() => new Date())
  bus.on('CustomerAnonymized', ({ id }) => repo.clearNotesOf(db, id))
  const row = (id: string) => {
    const r = repo.getAppointment(db, id)
    if (!r) throw new UserError(a.notFound)
    return r
  }
  const endOf = (r: { startsAt: string; durationMin: number }) =>
    new Date(Date.parse(r.startsAt) + r.durationMin * MINUTE).toISOString()

  const toSummary = (r: repo.AppointmentRow): AppointmentSummary => {
    const { customer, vehicles } = deps.customers.get(r.customerId)
    const v = vehicles.find((x) => x.id === r.vehicleId)
    return {
      id: r.id,
      customerId: r.customerId,
      customerName: customerLabel(customer),
      vehicleId: r.vehicleId,
      vehicleLabel: v ? `${vehicleLabel(v)}${v.plate ? ` — ${v.plate}` : ''}` : '',
      startsAt: r.startsAt,
      durationMin: r.durationMin,
      status: r.status,
      services: repo
        .servicesOf(db, r.id)
        .map((l) => (l.quantity > 1 ? `${l.description} ×${l.quantity}` : l.description))
        .join(', '),
      invoiceId: r.invoiceId,
    }
  }
  const get = (id: string): Appointment => {
    const r = row(id)
    return {
      ...toSummary(r),
      notes: r.notes,
      lines: repo.servicesOf(db, id).map((l) => ({
        serviceId: l.serviceId,
        description: l.description,
        quantity: l.quantity,
        unitPriceCents: l.unitPriceCents,
        durationMin: l.durationMin,
        taxable: l.taxable,
      })),
    }
  }

  /** In the past, or overlapping another appointment that holds its slot. */
  const warningsFor = (id: string, startsAt: string, durationMin: number): string[] => {
    const end = endOf({ startsAt, durationMin })
    const overlaps = repo
      .listAppointments(db, { from: new Date(Date.parse(startsAt) - DAY).toISOString(), to: end })
      .filter((o) => o.id !== id && !FREE.includes(o.status) && endOf(o) > startsAt)
      .map((o) => a.overlap(toSummary(o).customerName, formatDayTime(o.startsAt)))
    return [...(Date.parse(startsAt) < now().getTime() ? [a.past] : []), ...overlaps]
  }

  /** Writes unless the time changed and has warnings the person has not confirmed. */
  const write = (input: Omit<AppointmentInput, 'lines'> & { lines: AppointmentLine[] | null }): SaveResult =>
    tx(db, () => {
      const existing = repo.getAppointment(db, input.id)
      const startsAt = new Date(input.startsAt).toISOString()
      const timeChanged =
        !existing || existing.startsAt !== startsAt || existing.durationMin !== input.durationMin
      if (timeChanged && !input.confirmed) {
        const warnings = warningsFor(input.id, startsAt, input.durationMin)
        if (warnings.length) return { appointment: null, warnings }
      }
      deps.customers.get(input.customerId)
      if (
        input.vehicleId &&
        deps.customers.getVehicle(input.vehicleId).vehicle.customerId !== input.customerId
      )
        throw new UserError(t.documents.vehicleMismatch)
      repo.upsertAppointment(db, {
        id: input.id,
        customerId: input.customerId,
        vehicleId: input.vehicleId,
        startsAt,
        durationMin: input.durationMin,
        status: input.status,
        notes: input.notes,
      })
      if (input.lines)
        repo.replaceServices(
          db,
          input.id,
          input.lines.map((l) => ({ ...l })),
        )
      if (!existing) bus.emit('appointments', 'AppointmentScheduled', { id: input.id, startsAt })
      else if (timeChanged) bus.emit('appointments', 'AppointmentRescheduled', { id: input.id, startsAt })
      if (existing && existing.status !== input.status) statusChanged(input.id, input.status)
      return { appointment: get(input.id), warnings: [] }
    })

  const statusChanged = (id: string, status: AppointmentStatus) => {
    bus.emit('appointments', 'AppointmentStatusChanged', { id, status })
    if (status === 'done') bus.emit('appointments', 'AppointmentCompleted', { id })
  }

  return {
    get,
    /** The appointment, or null if the id is not one (used by payments to tell deposits apart). */
    find: (id: string): Appointment | null => (repo.getAppointment(db, id) ? get(id) : null),

    /** Appointments overlapping [from, to), or all of a vehicle (its service history) or of a customer. */
    list(
      f: { from: string; to: string } | { vehicleId: string } | { customerId: string },
    ): AppointmentSummary[] {
      if ('vehicleId' in f) return repo.listAppointments(db, { vehicleId: f.vehicleId }).map(toSummary)
      if ('customerId' in f) return repo.listAppointments(db, { customerId: f.customerId }).map(toSummary)
      const from = new Date(Date.parse(f.from) - DAY).toISOString()
      return repo
        .listAppointments(db, { from, to: f.to })
        .filter((r) => endOf(r) > new Date(f.from).toISOString())
        .map(toSummary)
    },

    /** Done appointments still waiting for their invoice, filtered in SQL: the history only grows. */
    toInvoice: (): AppointmentSummary[] => repo.listAppointments(db, { uninvoiced: true }).map(toSummary),

    /** Creates or updates. Same id twice (double click) = one appointment. */
    save: (input: AppointmentInput): SaveResult => write(input),

    move(id: string, startsAt: string, confirmed: boolean): SaveResult {
      const r = row(id)
      return write({ ...r, startsAt, confirmed, lines: null })
    },

    setStatus(id: string, status: AppointmentStatus): Appointment {
      return tx(db, () => {
        const r = row(id)
        if (r.status !== status) {
          repo.setAppointment(db, id, { status })
          statusChanged(id, status)
        }
        return get(id)
      })
    },

    /** Draft invoice prefilled with the services. Twice (double click) = the same invoice. */
    createInvoice(id: string): string {
      return tx(db, () => {
        const r = row(id)
        if (r.invoiceId) return r.invoiceId
        if (r.status !== 'done') throw new UserError(a.invoiceNotDone)
        const invoiceId = crypto.randomUUID()
        deps.invoicing.save(
          {
            id: invoiceId,
            kind: 'invoice',
            customerId: r.customerId,
            vehicleId: r.vehicleId,
            notes: '',
            lines: get(id).lines.map((l) => ({
              serviceId: l.serviceId,
              description: l.description,
              quantity: l.quantity,
              unitPriceCents: l.unitPriceCents,
              discountType: null,
              discountValue: 0,
              taxable: l.taxable,
            })),
          },
          id,
        )
        repo.setAppointment(db, id, { invoiceId })
        return invoiceId
      })
    },

    ics(id: string): string {
      const ap = get(id)
      const company = deps.settings().company
      return icsEvent({
        uid: `${ap.id}@cantin-esthetique-auto`,
        start: ap.startsAt,
        end: endOf(ap),
        summary: a.icsSummary(ap.services, company.name),
        description: [ap.customerName, ap.vehicleLabel, ap.notes].filter(Boolean).join('\n'),
        location: company.address,
        stamp: now().toISOString(),
      })
    },

    /** Planned appointments of tomorrow (Montréal) not yet notified; each notified once. */
    newReminders(): AppointmentSummary[] {
      const tomorrow = addDays(todayInMontreal(now()), 1)
      const done = new Set(
        eventsOfType(db, 'AppointmentReminderNotified').map((e) => (e.payload as { id: string }).id),
      )
      const due = repo
        .listAppointments(db, {
          from: new Date(now().getTime() - DAY).toISOString(),
          to: new Date(now().getTime() + 3 * DAY).toISOString(),
        })
        .filter(
          (r) =>
            r.status === 'planned' && todayInMontreal(new Date(r.startsAt)) === tomorrow && !done.has(r.id),
        )
      // Write only when there is something to record: a write counts as a local change for sync.
      if (due.length)
        tx(db, () => due.forEach(({ id }) => bus.emit('appointments', 'AppointmentReminderNotified', { id })))
      return due.map(toSummary)
    },
  }
}
export type AppointmentsService = ReturnType<typeof createAppointmentsService>
