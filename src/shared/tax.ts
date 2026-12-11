/**
 * Rates and percentages are integers in thousandths of a percent: 5 % = 5000, 9,975 % = 9975, 10 % = 10000.
 * No floats: every amount is integer cents.
 */
const PERCENT_SCALE = 100_000

/** cents × rate, rounded half up to the cent. */
export const percentOf = (cents: number, rate: number): number =>
  Math.floor((cents * rate + PERCENT_SCALE / 2) / PERCENT_SCALE)

/** "9,975" or "9.975 %" → 9975. At most 3 decimals and 100 %. Null if invalid. */
export function parsePercent(input: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,3}))?$/.exec(input.replace(/[\s\u00a0\u202f%]/g, ''))
  if (!m) return null
  const value = Number(m[1]) * 1000 + Number((m[2] ?? '0').padEnd(3, '0'))
  return value <= PERCENT_SCALE ? value : null
}

/** 9975 → "9,975" ; 10000 → "10". For an editable field. */
export const percentToInput = (rate: number): string =>
  `${Math.floor(rate / 1000)}${
    rate % 1000
      ? ',' +
        String(rate % 1000)
          .padStart(3, '0')
          .replace(/0+$/, '')
      : ''
  }`

export type LineAmounts = {
  quantity: number
  unitPriceCents: number
  discountType: 'amount' | 'percent' | null
  /** Cents for 'amount', thousandths of a percent for 'percent'. */
  discountValue: number
  taxable: boolean
}
/** Rates that apply to a document, or null when no tax applies (not registered, or before the effective date). */
export type TaxRates = { tps: number; tvq: number } | null

export function lineTotals(l: LineAmounts) {
  const grossCents = l.quantity * l.unitPriceCents
  const discountCents =
    l.discountType === 'amount'
      ? l.discountValue
      : l.discountType === 'percent'
        ? percentOf(grossCents, l.discountValue)
        : 0
  return { grossCents, discountCents, totalCents: grossCents - discountCents }
}

/**
 * Document totals. Rounding rule (DECISIONS 4): each tax is computed once, on the document's taxable total,
 * rounded half up. TVQ is not compounded: same base as TPS.
 */
export function documentTotals(lines: LineAmounts[], rates: TaxRates) {
  let subtotalCents = 0
  let discountCents = 0
  let taxableBaseCents = 0
  for (const l of lines) {
    const t = lineTotals(l)
    subtotalCents += t.grossCents
    discountCents += t.discountCents
    if (l.taxable) taxableBaseCents += t.totalCents
  }
  const tpsCents = rates ? percentOf(taxableBaseCents, rates.tps) : 0
  const tvqCents = rates ? percentOf(taxableBaseCents, rates.tvq) : 0
  return {
    subtotalCents,
    discountCents,
    taxableBaseCents,
    tpsCents,
    tvqCents,
    totalCents: subtotalCents - discountCents + tpsCents + tvqCents,
  }
}

export type TaxSettings = {
  registered: boolean
  effectiveFrom: string
  rates: { code: 'TPS' | 'TVQ'; rate: number; effectiveFrom: string }[]
}

/**
 * Rates for a document issued on `issuedOn` (YYYY-MM-DD): none unless registered and on/after the effective date;
 * then the latest rate of each tax in force that day. 'missing' if a rate is not entered.
 */
export function ratesOn(tax: TaxSettings, issuedOn: string): TaxRates | 'missing' {
  if (!tax.registered || !tax.effectiveFrom || issuedOn < tax.effectiveFrom) return null
  const latest = (code: 'TPS' | 'TVQ') =>
    tax.rates
      .filter((r) => r.code === code && r.effectiveFrom <= issuedOn)
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0]?.rate
  const tps = latest('TPS')
  const tvq = latest('TVQ')
  return tps === undefined || tvq === undefined ? 'missing' : { tps, tvq }
}
