import { expect, test } from 'vitest'
import { addDays, formatDay, todayInMontreal } from './dates'

test('today in Montréal, not UTC', () => {
  // 2026-12-11 03:00 UTC is still 2026-12-10 at 22:00 in Montréal.
  expect(todayInMontreal(new Date('2026-12-11T03:00:00Z'))).toBe('2026-12-10')
  expect(todayInMontreal(new Date('2026-07-01T04:30:00Z'))).toBe('2026-07-01')
})

test('addDays crosses months, years and DST changes', () => {
  expect(addDays('2026-12-29', 3)).toBe('2027-01-01')
  expect(addDays('2026-03-07', 2)).toBe('2026-03-09')
  expect(addDays('2026-03-03', -3)).toBe('2026-02-28')
})

test('formatDay in French', () => {
  expect(formatDay('2026-12-11')).toBe('11 décembre 2026')
})
