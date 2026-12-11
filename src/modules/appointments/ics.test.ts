import { expect, test } from 'vitest'
import { icsEvent } from './ics'

test('ics: UTC times, escaped text, lines folded at 75 octets without splitting accents', () => {
  const ics = icsEvent({
    uid: 'abc@cea',
    start: '2027-03-14T14:00:00.000Z',
    end: '2027-03-14T16:30:00.000Z',
    summary: 'Céramique, polissage; « premium » '.repeat(4),
    description: 'Ligne 1\nLigne 2 C:\\dossier',
    location: '',
    stamp: '2026-12-11T10:00:00.000Z',
  })
  expect(ics).toContain('DTSTART:20270314T140000Z\r\nDTEND:20270314T163000Z\r\n')
  expect(ics).toContain(String.raw`DESCRIPTION:Ligne 1\nLigne 2 C:\\dossier` + '\r\n')
  const escaped = String.raw`Céramique\, polissage\; « premium » `
  expect(ics).toContain(`SUMMARY:${escaped.trim()}`)
  expect(ics).not.toContain('LOCATION')
  for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
  // Unfolding gives back the original line.
  expect(ics.replace(/\r\n /g, '')).toContain(`SUMMARY:${escaped.repeat(4)}`)
  expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
})
