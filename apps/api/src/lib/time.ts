export function dayKey(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

function wallClockAsUtc(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date)
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  let hour = pick('hour')
  if (hour === 24) hour = 0
  return Date.UTC(pick('year'), pick('month') - 1, pick('day'), hour, pick('minute'), pick('second'))
}

export function zonedTimeToUtc(localIso: string, timeZone: string) {
  const guess = new Date(`${localIso}Z`)
  const corrected = new Date(guess.getTime() - (wallClockAsUtc(guess, timeZone) - guess.getTime()))
  const offset = wallClockAsUtc(corrected, timeZone) - corrected.getTime()
  return new Date(guess.getTime() - offset)
}

export function zonedDayRange(day: string, timeZone: string) {
  const start = zonedTimeToUtc(`${day}T00:00:00`, timeZone)
  const [year, month, date] = day.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10)
  const end = new Date(zonedTimeToUtc(`${next}T00:00:00`, timeZone).getTime() - 1)
  return { start, end }
}

export function previousDay(day: string) {
  const [year, month, date] = day.split('-').map(Number)
  const cursor = new Date(Date.UTC(year, month - 1, date))
  cursor.setUTCDate(cursor.getUTCDate() - 1)
  return cursor.toISOString().slice(0, 10)
}

export function shiftDay(day: string, amount: number) {
  const [year, month, date] = day.split('-').map(Number)
  const cursor = new Date(Date.UTC(year, month - 1, date))
  cursor.setUTCDate(cursor.getUTCDate() + amount)
  return cursor.toISOString().slice(0, 10)
}

export function isValidTimeZone(timeZone: string) {
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone })
    return true
  } catch {
    return false
  }
}
