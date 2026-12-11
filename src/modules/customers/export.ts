import type { AppointmentsService } from '../appointments/service'
import type { InvoicingService } from '../invoicing/service'
import type { Payment } from '../payments/contract'
import type { PaymentsService } from '../payments/service'
import type { CustomersService } from './service'

export type CustomerExportDeps = {
  customers: CustomersService
  invoicing: InvoicingService
  appointments: AppointmentsService
  payments: PaymentsService
}

const fileOf = (url: string) => url.split('/').pop() ?? ''

/** Loi 25, on request: everything the app holds about one customer, plus the photo files to copy with it. */
export function customerExport(deps: CustomerExportDeps, id: string, now = new Date()) {
  const { customer, vehicles } = deps.customers.get(id)
  const photos: string[] = []
  const vehicules = vehicles.map((v) => {
    const { treatments, photos: list } = deps.customers.getVehicle(v.id)
    photos.push(...list.map((p) => fileOf(p.url)))
    return {
      ...v,
      traitements: treatments,
      photos: list.map((p) => ({
        fichier: `photos/${fileOf(p.url)}`,
        nomOriginal: p.originalName,
        etiquette: p.label,
        ajouteeLe: p.createdAt,
      })),
    }
  })
  const rendezVous = deps.appointments.list({ customerId: id }).map((a) => deps.appointments.get(a.id))
  const documents = [false, true]
    .flatMap((archived) => deps.invoicing.list({ kind: null, status: null, customerId: id, archived }))
    .map((d) => deps.invoicing.get(d.id))
  const paiements = new Map<string, Payment>()
  for (const docId of [...documents, ...rendezVous].map((x) => x.id))
    for (const p of deps.payments.list(docId)) paiements.set(p.id, p)
  return {
    data: {
      exporteLe: now.toISOString(),
      client: customer,
      vehicules,
      rendezVous,
      documents,
      paiements: [...paiements.values()],
    },
    photos,
  }
}
