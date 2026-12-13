import type { Bus } from '../../core/bus'
import type { Db } from '../../main/db/client'
import { registerIpc } from '../../main/ipc'
import type { AppointmentsService } from '../appointments/service'
import type { InvoicingService } from '../invoicing/service'
import { paymentsInputs } from './contract'
import { createPaymentsService } from './service'

export function setupPayments(
  db: Db,
  bus: Bus,
  invoicing: InvoicingService,
  appointments: AppointmentsService,
) {
  const svc = createPaymentsService(db, bus, invoicing, appointments)
  registerIpc(paymentsInputs, {
    'payments.list': ({ documentId }) => svc.list(documentId),
    'payments.record': (input) => svc.record(input),
    'payments.cancel': ({ id }) => (svc.cancel(id), null),
  })
  return svc
}
