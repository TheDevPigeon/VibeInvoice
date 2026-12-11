import { expect, test } from 'vitest'
import { documentTotals, type LineAmounts, parsePercent, percentToInput, ratesOn } from './tax'

// Hand-calculated cases. They are listed in the step f report for validation.
const line = (l: Partial<LineAmounts>): LineAmounts => ({
  quantity: 1,
  unitPriceCents: 0,
  discountType: null,
  discountValue: 0,
  taxable: true,
  ...l,
})
const lines = [
  line({ unitPriceCents: 14999 }), // Lavage complet VUS : 1 × 149,99 = 149,99
  line({ quantity: 2, unitPriceCents: 4500, discountType: 'percent', discountValue: 10000 }), // Cire : 2 × 45,00 = 90,00 ; rabais 10 % = 9,00
  line({ unitPriceCents: 1250, discountType: 'amount', discountValue: 250, taxable: false }), // Désodorisant : 12,50 ; rabais 2,50 ; non imposable
]
const QC = { tps: 5000, tvq: 9975 } // 5 % and 9,975 %, entered as test values only

test('case A — not registered: subtotal, discount, total, no tax', () => {
  // 149,99 + 90,00 + 12,50 = 252,49 ; rabais 9,00 + 2,50 = 11,50 ; total 240,99
  expect(documentTotals(lines, null)).toEqual({
    subtotalCents: 25249,
    discountCents: 1150,
    taxableBaseCents: 23099,
    tpsCents: 0,
    tvqCents: 0,
    totalCents: 24099,
  })
})

test('case B — registered: TPS and TVQ on the taxable total, rounded half up', () => {
  // base imposable 149,99 + 81,00 = 230,99 (le désodorisant n'est pas imposable)
  // TPS 230,99 × 5 % = 11,5495 → 11,55 ; TVQ 230,99 × 9,975 % = 23,0412525 → 23,04
  // total 240,99 + 11,55 + 23,04 = 275,58
  expect(documentTotals(lines, QC)).toMatchObject({ tpsCents: 1155, tvqCents: 2304, totalCents: 27558 })
})

test('case C — exact half cent rounds up; percent discount rounds half up', () => {
  // 10,10 × 5 % = 0,505 → 0,51 ; 10,10 × 9,975 % = 1,007475 → 1,01 ; total 11,62
  expect(documentTotals([line({ unitPriceCents: 1010 })], QC)).toMatchObject({
    tpsCents: 51,
    tvqCents: 101,
    totalCents: 1162,
  })
  // 3 × 33,33 = 99,99 ; rabais 15 % = 14,9985 → 15,00 ; total 84,99
  expect(
    documentTotals(
      [line({ quantity: 3, unitPriceCents: 3333, discountType: 'percent', discountValue: 15000 })],
      null,
    ),
  ).toMatchObject({ subtotalCents: 9999, discountCents: 1500, totalCents: 8499 })
})

test('parsePercent and percentToInput', () => {
  expect(parsePercent('9,975')).toBe(9975)
  expect(parsePercent('5')).toBe(5000)
  expect(parsePercent('12.5 %')).toBe(12500)
  expect(parsePercent('100')).toBe(100000)
  for (const bad of ['', '-5', '101', '1,2345', 'abc']) expect(parsePercent(bad)).toBeNull()
  expect(percentToInput(9975)).toBe('9,975')
  expect(percentToInput(5000)).toBe('5')
  expect(percentToInput(12500)).toBe('12,5')
})

test('ratesOn: none before registration or its effective date; latest rate in force after', () => {
  const tax = {
    registered: true,
    effectiveFrom: '2027-01-01',
    rates: [
      { code: 'TPS' as const, rate: 5000, effectiveFrom: '2027-01-01' },
      { code: 'TVQ' as const, rate: 9975, effectiveFrom: '2027-01-01' },
      { code: 'TPS' as const, rate: 6000, effectiveFrom: '2028-01-01' },
    ],
  }
  expect(ratesOn({ ...tax, registered: false }, '2027-06-01')).toBeNull()
  expect(ratesOn(tax, '2026-12-31')).toBeNull()
  expect(ratesOn(tax, '2027-01-01')).toEqual({ tps: 5000, tvq: 9975 })
  expect(ratesOn(tax, '2028-03-01')).toEqual({ tps: 6000, tvq: 9975 })
  expect(ratesOn({ ...tax, rates: tax.rates.slice(0, 1) }, '2027-06-01')).toBe('missing')
})
