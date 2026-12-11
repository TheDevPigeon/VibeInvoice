import { expect, test } from 'vitest'
import { addDays, formatDay, montrealToUtc, todayInMontreal, utcToMontreal } from './dates'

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

test('Montréal wall time ↔ UTC across DST changes', () => {
  expect(montrealToUtc('2027-03-13T10:00')).toBe('2027-03-13T15:00:00.000Z') // EST, day before spring forward
  expect(montrealToUtc('2027-03-14T10:00')).toBe('2027-03-14T14:00:00.000Z') // EDT, day of
  expect(montrealToUtc('2027-03-14T02:30')).toBe('2027-03-14T07:30:00.000Z') // skipped hour → 03:30 EDT
  expect(montrealToUtc('2026-11-01T10:00')).toBe('2026-11-01T15:00:00.000Z') // EST after fall back
  for (const local of ['2027-03-14T10:00', '2026-11-01T10:00', '2026-07-01T23:45'])
    expect(utcToMontreal(montrealToUtc(local))).toBe(local)
})
