const format = new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'CAD' })

export const formatCents = (cents: number): string => format.format(cents / 100)

/** "30 000,50" or "30000.5" → 3000050. Returns null if not a valid non-negative amount. No floats involved. */
export function parseDollars(input: string): number | null {
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(input.replace(/[\s\u00a0\u202f$]/g, ''))
  if (!m) return null
  return Number(m[1]) * 100 + Number((m[2] ?? '0').padEnd(2, '0'))
}

/** 3000050 → "30000,50", for an editable field. */
export const centsToInput = (cents: number): string =>
  `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, '0')}`
