import { Temporal } from 'temporal-polyfill'

export { Temporal }

/** Today as a PlainDate in the user's local timezone. */
export function today(): Temporal.PlainDate {
  return Temporal.Now.plainDateISO()
}

/** Parse a YYYY-MM-DD field; returns null for empty/invalid strings. */
export function parsePlainDate(s: string): Temporal.PlainDate | null {
  if (!s) return null
  try {
    return Temporal.PlainDate.from(s)
  } catch {
    return null
  }
}

/* ── Workday helpers ─────────────────────────────────────────────── */

/** Convert Temporal dayOfWeek (Mon=1..Sun=7) to JS day (Sun=0..Sat=6). */
function toJsDay(dayOfWeek: number): number {
  return dayOfWeek % 7 // 7 (Sun) → 0, 1 (Mon) → 1, ..., 6 (Sat) → 6
}

export interface WorkdayConfig {
  workweekDays: number[] // 0=Sun, 1=Mon, ..., 6=Sat
  exceptionHolidays: string[] // YYYY-MM-DD
}

const DEFAULT_WORKDAY_CONFIG: WorkdayConfig = {
  workweekDays: [1, 2, 3, 4, 5],
  exceptionHolidays: []
}

/** Returns true if the given date is a working day. */
export function isWorkday(date: Temporal.PlainDate, config: WorkdayConfig = DEFAULT_WORKDAY_CONFIG): boolean {
  const jsDay = toJsDay(date.dayOfWeek)
  if (!config.workweekDays.includes(jsDay)) return false
  if (config.exceptionHolidays.includes(date.toString())) return false
  return true
}

/** Returns the given date if it's a workday, otherwise the next workday on or after it. */
export function nextWorkday(date: Temporal.PlainDate, config: WorkdayConfig = DEFAULT_WORKDAY_CONFIG): Temporal.PlainDate {
  let d = date
  let guard = 0
  while (!isWorkday(d, config) && guard < 366) {
    d = d.add({ days: 1 })
    guard++
  }
  return d
}

/** Returns the given date if it's a workday, otherwise the previous workday on or before it. */
export function prevWorkday(date: Temporal.PlainDate, config: WorkdayConfig = DEFAULT_WORKDAY_CONFIG): Temporal.PlainDate {
  let d = date
  let guard = 0
  while (!isWorkday(d, config) && guard < 366) {
    d = d.subtract({ days: 1 })
    guard++
  }
  return d
}

/**
 * Add `n` workdays to a date, skipping non-workdays.
 * Positive n moves forward, negative n moves backward.
 */
export function addWorkdays(date: Temporal.PlainDate, n: number, config: WorkdayConfig = DEFAULT_WORKDAY_CONFIG): Temporal.PlainDate {
  if (n === 0) return date
  const step = n > 0 ? 1 : -1
  let remaining = Math.abs(n)
  let d = date
  let guard = 0
  while (remaining > 0 && guard < 366 * 10) {
    d = d.add({ days: step })
    if (isWorkday(d, config)) remaining--
    guard++
  }
  return d
}

/** Count workdays from `from` to `to` inclusive. Returns 0 if from > to. */
export function countWorkdays(from: Temporal.PlainDate, to: Temporal.PlainDate, config: WorkdayConfig = DEFAULT_WORKDAY_CONFIG): number {
  if (Temporal.PlainDate.compare(from, to) > 0) return 0
  let count = 0
  let d = from
  let guard = 0
  while (Temporal.PlainDate.compare(d, to) <= 0 && guard < 366 * 10) {
    if (isWorkday(d, config)) count++
    d = d.add({ days: 1 })
    guard++
  }
  return count
}
