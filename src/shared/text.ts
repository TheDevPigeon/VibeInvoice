/** "Éric Côté" → "eric cote": search ignores case and accents. */
export const normalize = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

/** Search text for a set of fields; plates and phone numbers are also indexed without spaces or dashes. */
export const searchText = (...fields: string[]): string => {
  const words = fields.map(normalize).filter(Boolean)
  return [...words, ...words.map((w) => w.replace(/[\s-]/g, ''))].join(' ')
}
