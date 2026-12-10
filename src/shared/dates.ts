const dateTime = new Intl.DateTimeFormat('fr-CA', {
  timeZone: 'America/Toronto',
  dateStyle: 'medium',
  timeStyle: 'short',
})

/** ISO UTC timestamp → date and time in Montréal. */
export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso))
