import { expect, test } from 'vitest'
import { normalize, searchText } from './text'

test('normalize removes accents and case', () => {
  expect(normalize('  Éric CÔTÉ ')).toBe('eric cote')
})

test('searchText also indexes plates without spaces', () => {
  const s = searchText('ABC 123', 'Œuvre')
  expect(s).toContain('abc 123')
  expect(s).toContain('abc123')
})
