import { z } from 'zod'
import type { Inputs } from '../../core/contract'
import type { AppointmentSummary } from '../appointments/contract'
import type { DocumentSummary } from '../invoicing/contract'

export type Amount = { count: number; cents: number }
export type Quarter = { label: string; from: string; salesCents: number }
export type Threshold = {
  quarters: Quarter[]
  /** Highest total of 4 consecutive quarters among those shown. */
  windowCents: number
  thresholdCents: number
  level: 'ok' | 'warning' | 'exceeded'
}
export type Dashboard = {
  /** YYYY-MM, Montréal. */
  month: string
  /** Before taxes: invoices issued this month minus credit notes. */
  revenueCents: number
  /** Payments received this month (deposits included, refunds subtracted). */
  collectedCents: number
  /** Before taxes when the TPS/TVQ detail was entered. */
  expensesCents: number
  profitCents: number
  unpaid: Amount
  overdue: Amount
  today: AppointmentSummary[]
  week: AppointmentSummary[]
  todo: { reminders: DocumentSummary[]; drafts: DocumentSummary[]; appointments: AppointmentSummary[] }
  /** 12 months, oldest first, current month last. */
  months: { month: string; revenueCents: number }[]
  topServices: { serviceId: string; name: string; quantity: number; cents: number }[]
  /** Only while not registered for taxes. */
  threshold: Threshold | null
}

/** [from, to] inclusive, YYYY-MM-DD. */
export const Period = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine((p) => p.from <= p.to, { message: 'La date de fin doit suivre la date de début.' })

declare module '../../core/contract' {
  interface Channels {
    'dashboard.get': { input: undefined; output: Dashboard }
    /** Writes the CSV files in a folder the person chooses; returns it, or null if cancelled. */
    'dashboard.export': { input: { from: string; to: string }; output: string | null }
  }
}

export const dashboardInputs: Inputs<'dashboard.get' | 'dashboard.export'> = {
  'dashboard.get': z.undefined(),
  'dashboard.export': Period,
}
