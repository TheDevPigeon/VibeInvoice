import { z } from 'zod'
import type { Inputs } from '../../core/contract'

const id = z.uuid()
const text = (max: number) => z.string().trim().max(max)

export const APPOINTMENT_STATUSES = ['planned', 'in_progress', 'done', 'cancelled', 'no_show'] as const
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

export const AppointmentLine = z.object({
  serviceId: id.nullable(),
  description: text(1000).min(1),
  quantity: z.number().int().min(1).max(999),
  unitPriceCents: z.number().int().min(0).max(100_000_000),
  durationMin: z.number().int().min(0).max(1440),
  taxable: z.boolean(),
})
export type AppointmentLine = z.input<typeof AppointmentLine>

const startsAt = z.iso.datetime()
const confirmed = z.boolean()

export const AppointmentInput = z.object({
  id,
  customerId: id,
  vehicleId: id.nullable(),
  startsAt,
  durationMin: z.number().int().min(5, 'La durée doit être d’au moins 5 minutes.').max(1440),
  status: z.enum(APPOINTMENT_STATUSES),
  notes: text(5000),
  lines: z.array(AppointmentLine).max(50),
  /** The person saw the warnings (overlap, in the past) and saves anyway. */
  confirmed,
})
export type AppointmentInput = z.input<typeof AppointmentInput>

export type AppointmentSummary = {
  id: string
  customerId: string
  customerName: string
  vehicleId: string | null
  vehicleLabel: string
  startsAt: string
  durationMin: number
  status: AppointmentStatus
  /** Services, comma-separated. */
  services: string
  invoiceId: string | null
}
export type Appointment = AppointmentSummary & {
  notes: string
  lines: AppointmentLine[]
}
/** Saved, or not saved because of warnings to confirm. */
export type SaveResult =
  { appointment: Appointment; warnings: [] } | { appointment: null; warnings: string[] }

declare module '../../core/contract' {
  interface Channels {
    'appointments.list': {
      input: { from: string; to: string } | { vehicleId: string }
      output: AppointmentSummary[]
    }
    'appointments.get': { input: { id: string }; output: Appointment }
    'appointments.save': { input: AppointmentInput; output: SaveResult }
    'appointments.move': { input: { id: string; startsAt: string; confirmed: boolean }; output: SaveResult }
    'appointments.status': { input: { id: string; status: AppointmentStatus }; output: Appointment }
    'appointments.invoice': { input: { id: string }; output: string }
    'appointments.ics': { input: { id: string }; output: string }
  }
}

const idOnly = z.object({ id })
export const appointmentsInputs: Inputs<
  | 'appointments.list'
  | 'appointments.get'
  | 'appointments.save'
  | 'appointments.move'
  | 'appointments.status'
  | 'appointments.invoice'
  | 'appointments.ics'
> = {
  'appointments.list': z.union([z.object({ from: startsAt, to: startsAt }), z.object({ vehicleId: id })]),
  'appointments.get': idOnly,
  'appointments.save': AppointmentInput,
  'appointments.move': z.object({ id, startsAt, confirmed }),
  'appointments.status': z.object({ id, status: z.enum(APPOINTMENT_STATUSES) }),
  'appointments.invoice': idOnly,
  'appointments.ics': idOnly,
}
