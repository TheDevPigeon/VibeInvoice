import { expect, test } from 'vitest'
import { toCsv } from './csv'

test('toCsv escapes separators, quotes, newlines and keeps accents', () => {
  const csv = toCsv([{ nom: 'Équipe; "Pro"', note: 'ligne1\nligne2', n: 3, vide: null }])
  expect(csv).toBe('\uFEFFnom;note;n;vide\r\n"Équipe; ""Pro""";"ligne1\nligne2";3;\r\n')
})
