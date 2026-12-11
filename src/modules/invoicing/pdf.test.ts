import { expect, test } from 'vitest'
import type { Document } from './contract'
import { documentHtml } from './pdf'

const doc: Document = {
  id: crypto.randomUUID(),
  kind: 'invoice',
  status: 'sent',
  number: '2027-0001',
  customerId: crypto.randomUUID(),
  customerName: '',
  issuedOn: '2027-01-05',
  dueOn: '2027-01-15',
  totalCents: 11498,
  balanceCents: 11498,
  creditedCents: 0,
  overdue: false,
  createdAt: '2027-01-05T15:00:00.000Z',
  archivedAt: null,
  vehicleId: crypto.randomUUID(),
  quoteId: null,
  creditedInvoiceId: null,
  subtotalCents: 10000,
  discountCents: 0,
  taxableBaseCents: 10000,
  tpsCents: 500,
  tvqCents: 998,
  paidCents: 0,
  notes: 'Merci ! 🚗',
  lines: [
    {
      serviceId: null,
      description: 'Lavage <complet> & cire « premium »',
      quantity: 1,
      unitPriceCents: 10000,
      discountType: null,
      discountValue: 0,
      taxable: true,
      lineTotalCents: 10000,
    },
  ],
  taxSnapshot: {
    tps: { rate: 5000, number: '123456789 RT0001' },
    tvq: { rate: 9975, number: '1234567890 TQ0001' },
  },
  billingSnapshot: {
    company: { name: 'Entreprise fictive', address: '1 rue Test', phone: '', email: '', logo: '' },
    customer: { name: 'Zoé D’Amours', companyName: '', address: '', email: '', phone: '' },
    vehicle: { label: '2020 Honda Civic', plate: 'FIC 123', vin: '' },
  },
  draftRates: null,
  reminder: null,
  related: [],
}

test('PDF HTML is French, escapes text, shows vehicle, tax numbers and total', () => {
  const html = documentHtml(doc, null)
  expect(html).toContain('lang="fr"')
  expect(html).toContain('Facture 2027-0001')
  expect(html).toContain('Lavage &lt;complet&gt; &amp; cire « premium »')
  expect(html).not.toContain('<complet>')
  expect(html).toContain('Zoé D’Amours')
  expect(html).toContain('2020 Honda Civic')
  expect(html).toContain('Plaque : FIC 123')
  expect(html).toContain('No TPS : 123456789 RT0001 · No TVQ : 1234567890 TQ0001')
  expect(html).toContain('TVQ (9,975 %)')
  expect(html).toMatch(/Total<\/td><td class="n">114,98\s\$/)
  expect(html).toContain('payable au plus tard le 15 janvier 2027')
  expect(html).toContain('Merci ! 🚗')
})

test('not registered: no tax line and no tax number on the document', () => {
  const html = documentHtml({ ...doc, taxSnapshot: null, tpsCents: 0, tvqCents: 0, totalCents: 10000 }, null)
  expect(html).not.toMatch(/TPS|TVQ/)
})

test('a draft cannot be printed', () => {
  expect(() => documentHtml({ ...doc, number: null, billingSnapshot: null }, null)).toThrow()
})
