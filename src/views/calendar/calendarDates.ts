import type { CalendarViewMode, Task } from '../../types'
import { Temporal, parsePlainDate } from '../../dates'

/* ── Types ───────────────────────────────────────────────────────── */

export interface CalendarDay {
  date: Temporal.PlainDate
  isCurrentMonth: boolean
  isToday: boolean
}

export interface TaskPlacement {
  task: Task
  startCol: number // 0–6 (Mon–Sun)
  span: number // days occupied
  row: number // row index for stacking
}

export interface WeekDayColumn {
  date: Temporal.PlainDate
  isToday: boolean
  tasks: Task[]
}

/* ── Weekday labels ──────────────────────────────────────────────── */

const NARROW_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Returns 7 Monday-start narrow weekday labels. */
export function getWeekdayLabels(): string[] {
  return NARROW_LABELS.slice()
}

/* ── Month grid ──────────────────────────────────────────────────── */

/**
 * Build a 6-row × 7-column month grid.
 * Each row starts on Monday (dayOfWeek 1).
 * Days outside the target month have `isCurrentMonth = false`.
 */
export function getMonthGrid(year: number, month: number): CalendarDay[][] {
  const firstOfMonth = Temporal.PlainDate.from({ year, month, day: 1 })
  const mondayOffset = firstOfMonth.dayOfWeek - 1
  const gridStart = firstOfMonth.subtract({ days: mondayOffset })
  const now = Temporal.Now.plainDateISO()

  const rows: CalendarDay[][] = []
  let cursor = gridStart

  for (let r = 0; r < 6; r++) {
    const row: CalendarDay[] = []
    for (let c = 0; c < 7; c++) {
      row.push({
        date: cursor,
        isCurrentMonth: cursor.month === month,
        isToday: Temporal.PlainDate.compare(cursor, now) === 0,
      })
      cursor = cursor.add({ days: 1 })
    }
    rows.push(row)
  }
  return rows
}

/* ── Week dates ──────────────────────────────────────────────────── */

/**
 * Returns 7 CalendarDay objects for the ISO week containing `date`.
 * Index 0 = Monday, index 6 = Sunday.
 */
export function getWeekDates(date: Temporal.PlainDate): CalendarDay[] {
  const monday = date.subtract({ days: date.dayOfWeek - 1 })
  const now = Temporal.Now.plainDateISO()
  const result: CalendarDay[] = []
  for (let i = 0; i < 7; i++) {
    const d = monday.add({ days: i })
    result.push({
      date: d,
      isCurrentMonth: true,
      isToday: Temporal.PlainDate.compare(d, now) === 0,
    })
  }
  return result
}

/* ── Task placement in a week ────────────────────────────────────── */

/**
 * For a task with start/due dates, returns the column offset and span
 * within a given week (Mon=0 through Sun=6).
 *
 * Returns null if the task doesn't overlap the week.
 * - Milestones always render as span=1 on their due date.
 * - Tasks with only a due date render as single-day markers.
 * - Tasks with no dates at all are excluded.
 */
export function getTaskSpanInWeek(
  task: Task,
  weekStart: Temporal.PlainDate,
): { startCol: number; span: number } | null {
  const weekEnd = weekStart.add({ days: 6 })

  // Milestones: single-day marker on due date
  if (task.type === 'milestone') {
    const due = parsePlainDate(task.due)
    if (!due) return null
    if (Temporal.PlainDate.compare(due, weekStart) < 0 || Temporal.PlainDate.compare(due, weekEnd) > 0) return null
    const col = due.since(weekStart, { largestUnit: 'days' }).days
    return { startCol: col, span: 1 }
  }

  const taskStart = parsePlainDate(task.start)
  const taskDue = parsePlainDate(task.due)

  // No dates at all → skip
  if (!taskStart && !taskDue) return null

  // Only due date → single-day marker
  if (!taskStart && taskDue) {
    if (Temporal.PlainDate.compare(taskDue, weekStart) < 0 || Temporal.PlainDate.compare(taskDue, weekEnd) > 0)
      return null
    const col = taskDue.since(weekStart, { largestUnit: 'days' }).days
    return { startCol: col, span: 1 }
  }

  // Has start date (taskStart is non-null here, proven by the two guards above)
  if (!taskStart) return null

  const effectiveStart = Temporal.PlainDate.compare(taskStart, weekStart) < 0 ? weekStart : taskStart
  const effectiveEnd = taskDue
    ? Temporal.PlainDate.compare(taskDue, weekEnd) > 0
      ? weekEnd
      : taskDue
    : effectiveStart

  // Entirely outside the week
  if (Temporal.PlainDate.compare(effectiveStart, weekEnd) > 0) return null
  if (Temporal.PlainDate.compare(effectiveEnd, weekStart) < 0) return null

  const startCol = effectiveStart.since(weekStart, { largestUnit: 'days' }).days
  const span = effectiveEnd.since(effectiveStart, { largestUnit: 'days' }).days + 1

  const clampedCol = Math.max(0, startCol)
  const clampedSpan = Math.min(span, 7 - clampedCol)

  return { startCol: clampedCol, span: clampedSpan }
}

/* ── Row assignment (greedy first-fit) ───────────────────────────── */

/**
 * Assigns row indices to tasks within a week to prevent visual overlap.
 * Tasks are sorted by start date; each is placed on the first row where
 * its columns don't collide with already-placed tasks.
 */
export function assignTaskRows(tasks: Task[], weekStart: Temporal.PlainDate): TaskPlacement[] {
  const placed: TaskPlacement[] = []
  const rowOccupied: boolean[][] = []

  const sorted = [...tasks].sort((a, b) => {
    const aDate = a.start || a.due
    const bDate = b.start || b.due
    return aDate.localeCompare(bDate)
  })

  for (const task of sorted) {
    const spanInfo = getTaskSpanInWeek(task, weekStart)
    if (!spanInfo) continue

    let row = 0
    while (true) {
      if (!rowOccupied[row]) rowOccupied[row] = []
      const occupied = rowOccupied[row]
      let fits = true
      for (let c = spanInfo.startCol; c < spanInfo.startCol + spanInfo.span; c++) {
        if (occupied[c]) {
          fits = false
          break
        }
      }
      if (fits) break
      row++
    }

    if (!rowOccupied[row]) rowOccupied[row] = []
    for (let c = spanInfo.startCol; c < spanInfo.startCol + spanInfo.span; c++) {
      rowOccupied[row][c] = true
    }

    placed.push({ task, startCol: spanInfo.startCol, span: spanInfo.span, row })
  }

  return placed
}

/* ── Week column mapping ─────────────────────────────────────────── */

/**
 * Maps a flat task list to week columns for the week view.
 * A task appears in every day column it spans.
 * Tasks with no dates are excluded.
 */
export function mapTasksToWeekColumns(tasks: Task[], weekDates: CalendarDay[]): WeekDayColumn[] {
  const now = Temporal.Now.plainDateISO()
  const columns: WeekDayColumn[] = weekDates.map((wd) => ({
    date: wd.date,
    isToday: Temporal.PlainDate.compare(wd.date, now) === 0,
    tasks: [],
  }))

  for (const task of tasks) {
    const taskStart = parsePlainDate(task.start)
    const taskDue = parsePlainDate(task.due)

    if (!taskStart && !taskDue) continue

    for (let i = 0; i < columns.length; i++) {
      const colDate = columns[i].date

      if (task.type === 'milestone') {
        // Milestones only appear on their due date
        if (taskDue && Temporal.PlainDate.compare(colDate, taskDue) === 0) {
          columns[i].tasks.push(task)
        }
        continue
      }

      // Determine effective range
      const effStart = taskStart ?? taskDue!
      const effEnd = taskDue ?? taskStart!

      if (
        Temporal.PlainDate.compare(colDate, effStart) >= 0 &&
        Temporal.PlainDate.compare(colDate, effEnd) <= 0
      ) {
        columns[i].tasks.push(task)
      }
    }
  }

  return columns
}

/* ── Navigation ──────────────────────────────────────────────────── */

/** Navigate month forward/backward. Returns `{year, month}`. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  let m = month + delta
  let y = year
  while (m > 12) {
    m -= 12
    y++
  }
  while (m < 1) {
    m += 12
    y--
  }
  return { year: y, month: m }
}

/** Navigate week forward/backward. Returns the Monday of the target week. */
export function shiftWeek(date: Temporal.PlainDate, delta: number): Temporal.PlainDate {
  return date.add({ days: delta * 7 })
}

/* ── Label formatting ────────────────────────────────────────────── */

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const MONTH_SHORT = [
  '', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

/**
 * Format the calendar header label.
 * - Month mode: "June 2026"
 * - Week mode: "Jun 8 – 14, 2026"
 */
export function formatCalendarLabel(
  mode: CalendarViewMode,
  year: number,
  month: number,
  weekStart?: Temporal.PlainDate,
): string {
  if (mode === 'month') {
    return `${MONTH_NAMES[month]} ${year}`
  }
  if (!weekStart) return `${MONTH_SHORT[month]} ${year}`
  const weekEnd = weekStart.add({ days: 6 })
  const startLabel = `${MONTH_SHORT[weekStart.month]} ${weekStart.day}`
  const endLabel =
    weekEnd.month === weekStart.month
      ? `${weekEnd.day}`
      : `${MONTH_SHORT[weekEnd.month]} ${weekEnd.day}`
  return `${startLabel} – ${endLabel}, ${weekStart.year}`
}
