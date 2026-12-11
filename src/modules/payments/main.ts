import type { Bus } from '../../core/bus'
import type { Db } from '../../main/db/client'
import { registerIpc } from '../../main/ipc'
import type { InvoicingService } from '../invoicing/service'
import { paymentsInputs } from './contract'
import { createPaymentsService } from './service'

export function setupPayments(db: Db, bus: Bus, invoicing: InvoicingService) {
  const svc = createPaymentsService(db, bus, invoicing)
  registerIpc(paymentsInputs, {
    'payments.list': ({ documentId }) => svc.list(documentId),
    'payments.record': (input) => svc.record(input),
  })
  return svc
}
