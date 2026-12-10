import type { CustomersService } from '../modules/customers/service'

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

/** Fictive demo data (npm run seed). Only in development, and only into an empty database. */
export function seed(customers: CustomersService) {
  if (customers.search({ q: '', archived: false, page: 0 }).total > 0) return
  const sizes = customers.sizes()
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
