import { expect, test } from 'vitest'
import { centsToInput, parseDollars } from './money'

test('parseDollars accepts French and English formats', () => {
  expect(parseDollars('30 000,50')).toBe(3000050)
  expect(parseDollars('30000.5')).toBe(3000050)
  expect(parseDollars('0,07')).toBe(7)
  expect(parseDollars('12 $')).toBe(1200)
})

test('parseDollars rejects invalid amounts', () => {
  for (const bad of ['', 'abc', '-5', '1,234', '1.2.3']) expect(parseDollars(bad)).toBeNull()
})

test('centsToInput round-trips', () => {
  expect(centsToInput(3000050)).toBe('30000,50')
  expect(parseDollars(centsToInput(7))).toBe(7)
})
