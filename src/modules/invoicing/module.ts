import type { ModuleDecl } from '../../core/registry'
import { t } from '../../core/texts/fr'

declare module '../../core/bus' {
  interface DomainEvents {
    InvoiceCreated: { id: string; quoteId: string | null; appointmentId: string | null }
    InvoiceSent: { id: string; number: string }
    QuoteSent: { id: string; number: string }
    QuoteAccepted: { id: string }
    CreditNoteIssued: { id: string; invoiceId: string; amountCents: number }
    InvoicePaid: { id: string }
    InvoiceReminderNotified: { id: string; stage: 'before' | 'due' | 'late' }
  }
}

export const invoicingModule: ModuleDecl = {
  id: 'invoicing',
  menu: { label: t.nav.documents, path: 'documents', order: 40 },
  emits: [
    'InvoiceCreated',
    'InvoiceSent',
    'QuoteSent',
    'QuoteAccepted',
    'CreditNoteIssued',
    'InvoicePaid',
    'InvoiceReminderNotified',
  ],
  listens: ['CustomerAnonymized'],
  jobs: ['invoicing.reminders'],
}
