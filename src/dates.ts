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

/* ── Working-day rules ─────────────────────────────────────────────── */

/** Working-day scheduling config. Weekdays use ISO numbering: 1=Mon..7=Sun. */
export interface WorkdayConfig {
  workingWeekdays: number[]
  restDays: string[] // YYYY-MM-DD
}

const ALL_WEEKDAYS = [1, 2, 3, 4, 5, 6, 7]

/** Guard against infinite loops when no working day is reachable (~11 years). */
const MAX_WORKDAY_STEPS = 4000

/**
 * Effective working weekdays. When none are configured we treat every day as a
 * working day, so the rules degrade gracefully to plain calendar arithmetic.
 */
function effectiveWeekdays(cfg: WorkdayConfig): number[] {
  return cfg.workingWeekdays.length > 0 ? cfg.workingWeekdays : ALL_WEEKDAYS
}

/** True if `date` is a working day: its weekday is enabled and it is not a rest day. */
export function isWorkingDay(date: Temporal.PlainDate, cfg: WorkdayConfig): boolean {
  if (!effectiveWeekdays(cfg).includes(date.dayOfWeek)) return false
  if (cfg.restDays.includes(date.toString())) return false
  return true
}

/**
 * Add `n` working days to `date` (n may be negative). Counting starts from the
 * day strictly after/before `date`, so `addWorkingDays(d, 1)` is the first
 * working day after d. `n === 0` returns `date` unchanged. Falls back to plain
 * calendar arithmetic if no working day is reachable.
 */
export function addWorkingDays(date: Temporal.PlainDate, n: number, cfg: WorkdayConfig): Temporal.PlainDate {
  if (n === 0) return date
  const step = n > 0 ? 1 : -1
  let remaining = Math.abs(n)
  let current = date
  let guard = 0
  while (remaining > 0 && guard < MAX_WORKDAY_STEPS) {
    current = current.add({ days: step })
    guard++
    if (isWorkingDay(current, cfg)) remaining--
  }
  if (remaining > 0) return date.add({ days: n })
  return current
}

/**
 * Snap `date` to a working day. Returns `date` if it already is one, otherwise
 * the nearest working day in `direction` (+1 forward, -1 backward).
 */
export function snapToWorkingDay(
  date: Temporal.PlainDate,
  cfg: WorkdayConfig,
  direction: 1 | -1 = 1
): Temporal.PlainDate {
  if (isWorkingDay(date, cfg)) return date
  let current = date
  let guard = 0
  while (guard < MAX_WORKDAY_STEPS) {
    current = current.add({ days: direction })
    guard++
    if (isWorkingDay(current, cfg)) return current
  }
  return date
}

/**
 * Count working days in the inclusive span [start, end]. Returns 0 when
 * `end` is before `start`. Used to preserve a task's working-day duration.
 */
export function workingDaysInSpan(start: Temporal.PlainDate, end: Temporal.PlainDate, cfg: WorkdayConfig): number {
  if (Temporal.PlainDate.compare(end, start) < 0) return 0
  let count = 0
  let current = start
  let guard = 0
  while (Temporal.PlainDate.compare(current, end) <= 0 && guard < MAX_WORKDAY_STEPS) {
    if (isWorkingDay(current, cfg)) count++
    current = current.add({ days: 1 })
    guard++
  }
  return count
}
