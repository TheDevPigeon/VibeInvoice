import type { ModuleDecl } from '../../core/registry'
import { t } from '../../core/texts/fr'

declare module '../../core/bus' {
  interface DomainEvents {
    PaymentReceived: { id: string; documentId: string; amountCents: number }
    PaymentRefunded: { id: string; documentId: string; amountCents: number }
    PaymentCancelled: { id: string; amountCents: number }
  }
}

export const paymentsModule: ModuleDecl = {
  id: 'payments',
  menu: { label: t.nav.payments, path: 'payments', order: 50 },
  emits: ['PaymentReceived', 'PaymentRefunded', 'PaymentCancelled'],
  listens: ['InvoiceCreated', 'InvoiceSent'],
  jobs: [],
}
