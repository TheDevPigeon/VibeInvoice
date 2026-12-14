/** One event as an RFC 5545 .ics file (UTC times: right in any agenda, whatever the time zone or DST). */
export function icsEvent(e: {
  uid: string
  start: string
  end: string
  summary: string
  description: string
  location: string
  stamp: string
}): string {
  const time = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d+/, '')
  const escape = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n')
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Cantin Esthetique Auto//FR',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    `DTSTAMP:${time(e.stamp)}`,
    `DTSTART:${time(e.start)}`,
    `DTEND:${time(e.end)}`,
    `SUMMARY:${escape(e.summary)}`,
    ...(e.description ? [`DESCRIPTION:${escape(e.description)}`] : []),
    ...(e.location ? [`LOCATION:${escape(e.location)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}

/** Lines longer than 75 octets continue on the next line after a space, never inside a UTF-8 character. */
function fold(line: string): string {
  const out: string[] = []
  let current = ''
  for (const char of line) {
    if (new TextEncoder().encode(current + char).length > (out.length ? 74 : 75)) {
      out.push(current)
      current = ''
    }
    current += char
  }
  out.push(current)
  return out.join('\r\n ')
}
