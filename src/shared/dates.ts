const dateTime = new Intl.DateTimeFormat('fr-CA', {
  timeZone: 'America/Toronto',
  dateStyle: 'medium',
  timeStyle: 'short',
})

/** ISO UTC timestamp → date and time in Montréal. */
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso))

const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' })
/** Today's date in Montréal, as YYYY-MM-DD. */
export const todayInMontreal = (now = new Date()): string => isoDay.format(now)

/** YYYY-MM-DD + n days (calendar arithmetic, no time zone involved). */
export const addDays = (day: string, n: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

const longDay = new Intl.DateTimeFormat('fr-CA', { timeZone: 'UTC', dateStyle: 'long' })
/** YYYY-MM-DD → « 11 décembre 2026 ». */
export const formatDay = (day: string): string => longDay.format(new Date(`${day}T00:00:00Z`))
