import type { AppointmentsService } from '../modules/appointments/service'
import type { CustomersService } from '../modules/customers/service'
import type { ExpensesService } from '../modules/expenses/service'
import type { InvoicingService } from '../modules/invoicing/service'
import type { PaymentsService } from '../modules/payments/service'
import type { ServicesService } from '../modules/services/service'
import { addDays, montrealToUtc, todayInMontreal } from '../shared/dates'

const first = [
  'Éric',
  'Marie',
  'Jean-François',
  'Émilie',
  'Luc',
  'Sophie',
  'Mathieu',
  'Chloé',
  'Olivier',
  'Léa',
]
const last = [
  'Tremblay',
  'Gagnon',
  'Roy',
  'Côté',
  'Bouchard',
  'Gauthier',
  'Morin',
  'Lavoie',
  'Fortin',
  'Gagné',
]
const cars = [
  ['Toyota', 'RAV4'],
  ['Honda', 'Civic'],
  ['Ford', 'F-150'],
  ['Tesla', 'Model 3'],
  ['Mazda', 'CX-5'],
  ['BMW', 'X5'],
  ['Porsche', '911'],
  ['Hyundai', 'Kona'],
] as const

/** Fictive demo data (npm run seed). Only in development; each part only if its tables are empty. */
export function seed(
  customers: CustomersService,
  services: ServicesService,
  invoicing: InvoicingService,
  payments: PaymentsService,
  appointments: AppointmentsService,
  expenses: ExpensesService,
) {
  const sizes = customers.sizes()
  if (services.list(false).length === 0)
    seedServices(
      services,
      sizes.map((s) => s.id),
    )
  if (customers.search({ q: '', archived: false, page: 0 }).total === 0) seedCustomers(customers, sizes)
  if (invoicing.list({ kind: null, status: null, customerId: null, archived: false }).length === 0)
    seedDocuments(customers, services, invoicing, payments)
  if (appointments.list({ from: '2000-01-01T00:00:00Z', to: '2100-01-01T00:00:00Z' }).length === 0)
    seedAppointments(customers, services, appointments)
  const year = Number(todayInMontreal().slice(0, 4))
  if (expenses.year(year).rows.length === 0) seedExpenses(expenses, year)
}

/** 20 fictive expenses spread over the year, without receipts. */
function seedExpenses(expenses: ExpensesService, year: number) {
  const categories = expenses.categories()
  const vendors = ['Fournitures Auto Pro', 'Esso', 'Desjardins Assurances', 'Meta', 'Bureau en Gros']
  for (let i = 0; i < 20; i++)
    expenses.record(
      {
        id: crypto.randomUUID(),
        spentOn: `${year}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`,
        vendor: vendors[i % vendors.length] ?? '',
        categoryId: categories[i % categories.length]?.id ?? '',
        totalCents: 2500 + i * 1375,
        tpsCents: null,
        tvqCents: null,
        method: i % 3 ? 'card' : 'interac',
        receipt: null,
        note: '',
      },
      null,
    )
}

/** 10 appointments from 2 days ago to next week: past ones done, one cancelled. */
function seedAppointments(
  customers: CustomersService,
  services: ServicesService,
  appointments: AppointmentsService,
) {
  const packages = services.listPackages(false)
  const people = customers.search({ q: '', archived: false, page: 0 }).rows.slice(0, 10)
  const today = todayInMontreal()
  people.forEach((c, i) => {
    const vehicle = customers.get(c.id).vehicles[0]
    const pkg = packages[i % packages.length]
    if (!pkg) return
    const lines = services.packageLines(pkg.id, vehicle?.sizeId ?? null)
    const offset = (i % 10) - 2
    appointments.save({
      id: crypto.randomUUID(),
      customerId: c.id,
      vehicleId: vehicle?.id ?? null,
      startsAt: montrealToUtc(`${addDays(today, offset)}T${['08:00', '13:00'][i % 2] ?? '08:00'}`),
      durationMin: Math.max(
        30,
        lines.reduce((sum, l) => sum + l.durationMin * l.quantity, 0),
      ),
      status: offset < 0 ? 'done' : i === 5 ? 'cancelled' : 'planned',
      notes: '',
      lines,
      confirmed: true,
    })
  })
}

/** 12 documents (quotes, drafts, invoices, one with a 10 % discount) dated today; some paid in full or in part. */
function seedDocuments(
  customers: CustomersService,
  services: ServicesService,
  invoicing: InvoicingService,
  payments: PaymentsService,
) {
  const packages = services.listPackages(false)
  const people = customers.search({ q: '', archived: false, page: 0 }).rows.slice(0, 12)
  people.forEach((c, i) => {
    const vehicle = customers.get(c.id).vehicles[0]
    const pkg = packages[i % packages.length]
    if (!pkg) return
    const lines = services.packageLines(pkg.id, vehicle?.sizeId ?? null).map((l) => ({
      serviceId: l.serviceId,
      description: l.description,
      quantity: l.quantity,
      unitPriceCents: l.unitPriceCents,
      discountType: i === 2 ? ('percent' as const) : null,
      discountValue: i === 2 ? 10000 : 0,
      taxable: l.taxable,
    }))
    const doc = invoicing.save({
      id: crypto.randomUUID(),
      kind: i % 4 === 0 ? 'quote' : 'invoice',
      customerId: c.id,
      vehicleId: vehicle?.id ?? null,
      notes: '',
      lines,
    })
    if (i % 4 === 1) return
    const final = invoicing.finalize(doc.id)
    const paid = i % 8 === 2 ? final.totalCents : i % 8 === 3 ? Math.round(final.totalCents / 2) : 0
    if (paid > 0 && final.kind === 'invoice')
      payments.record({
        id: crypto.randomUUID(),
        documentId: final.id,
        receivedOn: final.issuedOn ?? '',
        amountCents: paid,
        method: i % 2 ? 'cash' : 'interac',
        reference: '',
        note: '',
      })
  })
}

function seedCustomers(customers: CustomersService, sizes: { id: string }[]) {
  for (let i = 0; i < 30; i++) {
    const name = `${first[i % first.length]} ${last[(i * 3) % last.length]}`
    const c = customers.save({
      id: crypto.randomUUID(),
      name,
      companyName: i % 7 === 0 ? `Entreprise ${last[i % last.length]} inc.` : '',
      email: `client${i}@exemple.com`,
      phone: `514-555-${String(1000 + i).slice(-4)}`,
      address: `${100 + i} rue Fictive, Montréal (Québec)`,
      notes: i % 5 === 0 ? 'Client fidèle, préfère les rendez-vous le matin ☀️' : '',
    })
    for (let k = 0; k <= i % 2; k++) {
      const [make, model] = cars[(i + k) % cars.length] ?? cars[0]
      const v = customers.saveVehicle({
        id: crypto.randomUUID(),
        customerId: c.id,
        make,
        model,
        year: 2015 + ((i + k) % 11),
        color: ['Noir', 'Blanc', 'Gris', 'Bleu'][i % 4] ?? '',
        plate: i % 9 === 0 ? '' : `F${String(10 + i)}${'ABCDEFGH'[k]} ${100 + i}`,
        vin: '',
        sizeId: sizes[(i + k) % sizes.length]?.id ?? '',
        conditionNotes: '',
      })
      if (i % 4 === 0)
        customers.saveTreatment({
          id: crypto.randomUUID(),
          vehicleId: v.id,
          product: 'Protection céramique',
          appliedOn: '2026-05-15',
          warrantyMonths: 36,
          nextMaintenanceOn: '2027-05-15',
          notes: '',
        })
    }
  }
}

// [name, category, minutes, base price, price per size (compacte, berline, VUS, camion) or null, addon]
const catalogue = [
  ['Lavage extérieur complet', 'Extérieur', 60, 6000, [5000, 6000, 7500, 9000], false],
  ['Nettoyage intérieur en profondeur', 'Intérieur', 120, 15000, [12500, 15000, 18000, 20000], false],
  ['Polissage une étape', 'Correction', 240, 35000, [30000, 35000, 42500, 50000], false],
  ['Protection céramique 3 ans', 'Protection', 480, 90000, [80000, 90000, 110000, 125000], false],
  ['Shampoing des sièges', 'Intérieur', 60, 8000, null, true],
  ['Traitement anti-odeurs', 'Intérieur', 30, 4500, null, true],
] as const

function seedServices(services: ServicesService, sizeIds: string[]) {
  const ids = catalogue.map(([name, category, durationMin, basePriceCents, perSize, isAddon]) => {
    const prices = perSize
      ? Object.fromEntries(sizeIds.map((id, i) => [id, perSize[i] ?? basePriceCents]))
      : {}
    return services.save({
      id: crypto.randomUUID(),
      name,
      description: '',
      category,
      durationMin,
      basePriceCents,
      taxable: true,
      isAddon,
      prices,
    }).id
  })
  const [wash, interior, polish, ceramic, seats] = ids as [string, string, string, string, string]
  services.savePackage({
    id: crypto.randomUUID(),
    name: 'Forfait Printemps',
    description: 'Lavage complet, intérieur en profondeur et shampoing des sièges.',
    items: [
      { serviceId: wash, quantity: 1 },
      { serviceId: interior, quantity: 1 },
      { serviceId: seats, quantity: 1 },
    ],
  })
  services.savePackage({
    id: crypto.randomUUID(),
    name: 'Forfait Showroom',
    description: 'Polissage puis protection céramique.',
    items: [
      { serviceId: polish, quantity: 1 },
      { serviceId: ceramic, quantity: 1 },
    ],
  })
}
