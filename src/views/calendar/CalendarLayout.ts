import type { Task } from '../../types'
import { Temporal, parsePlainDate } from '../../dates'

/* ── Types ─────────────────────────────────────────────────────── */

export interface DateRange {
  start: Temporal.PlainDate
  end: Temporal.PlainDate
}

export interface MonthGrid {
  weeks: Temporal.PlainDate[][]
  monthLabel: string
  inMonth: (d: Temporal.PlainDate) => boolean
}

export interface WeekClamp {
  startCol: number // 0–6 (Mon=0 … Sun=6)
  endCol: number // 0–6, inclusive
  continuesLeft: boolean // range starts before this week (bar bleeds off the left)
  continuesRight: boolean // range ends after this week (bar bleeds off the right)
}

export type SegmentKind = 'bar' | 'milestone'

export interface EventSegment {
  task: Task
  kind: SegmentKind
  startCol: number
  endCol: number
  continuesLeft: boolean
  continuesRight: boolean
  lane: number
}

/** A task paired with its resolved date range, ready for week layout. */
export interface LayoutItem {
  task: Task
  range: DateRange
}

export interface WeekLayout {
  segments: EventSegment[]
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

/* ── Date range mapping ────────────────────────────────────────── */

/**
 * Resolve the calendar date range a task occupies.
 * - milestone → its due date only (null when it has no due date)
 * - task with start & due → [start, due]
 * - task with only due → that single day
 * - task with only start → that single day
 * - task with neither → null
 */
export function taskDateRange(task: Task): DateRange | null {
  const due = parsePlainDate(task.due)
  if (task.type === 'milestone') {
    return due ? { start: due, end: due } : null
  }
  const start = parsePlainDate(task.start)
  if (start && due) return { start, end: due }
  if (due) return { start: due, end: due }
  if (start) return { start, end: start }
  return null
}

/* ── Grid construction ─────────────────────────────────────────── */

/**
 * Build a month grid aligned to whole weeks (Mon→Sun rows), spanning from the
 * Monday of the anchored month's first week to the Sunday of its last week.
 */
export function buildMonthGrid(anchor: Temporal.PlainDate): MonthGrid {
  const firstOfMonth = anchor.with({ day: 1 })
  const lastOfMonth = anchor.with({ day: anchor.daysInMonth })
  // Temporal dayOfWeek: Mon=1 … Sun=7
  const gridStart = firstOfMonth.subtract({ days: firstOfMonth.dayOfWeek - 1 })
  const gridEnd = lastOfMonth.add({ days: 7 - lastOfMonth.dayOfWeek })

  const weeks: Temporal.PlainDate[][] = []
  let cursor = gridStart
  while (Temporal.PlainDate.compare(cursor, gridEnd) <= 0) {
    const week: Temporal.PlainDate[] = []
    for (let i = 0; i < 7; i++) {
      week.push(cursor)
      cursor = cursor.add({ days: 1 })
    }
    weeks.push(week)
  }

  const monthLabel = `${MONTH_NAMES[anchor.month - 1]} ${anchor.year}`
  const inMonth = (d: Temporal.PlainDate): boolean => d.year === anchor.year && d.month === anchor.month
  return { weeks, monthLabel, inMonth }
}

/** The 7 days (Mon→Sun) of the week containing the anchor date. */
export function buildWeekDays(anchor: Temporal.PlainDate): Temporal.PlainDate[] {
  const weekStart = anchor.subtract({ days: anchor.dayOfWeek - 1 })
  const days: Temporal.PlainDate[] = []
  let cursor = weekStart
  for (let i = 0; i < 7; i++) {
    days.push(cursor)
    cursor = cursor.add({ days: 1 })
  }
  return days
}

/* ── Week clamping + lane packing ──────────────────────────────── */

/**
 * Clip a date range to a single week, returning the column span within that
 * week plus flags indicating whether the range bleeds past either edge.
 * Returns null when the range does not intersect the week at all.
 */
export function clampRangeToWeek(
  range: DateRange,
  weekStart: Temporal.PlainDate,
  weekEnd: Temporal.PlainDate
): WeekClamp | null {
  if (Temporal.PlainDate.compare(range.end, weekStart) < 0) return null
  if (Temporal.PlainDate.compare(range.start, weekEnd) > 0) return null

  const continuesLeft = Temporal.PlainDate.compare(range.start, weekStart) < 0
  const continuesRight = Temporal.PlainDate.compare(range.end, weekEnd) > 0
  const clampedStart = continuesLeft ? weekStart : range.start
  const clampedEnd = continuesRight ? weekEnd : range.end

  const startCol = clampedStart.since(weekStart, { largestUnit: 'days' }).days
  const endCol = clampedEnd.since(weekStart, { largestUnit: 'days' }).days
  return { startCol, endCol, continuesLeft, continuesRight }
}

/**
 * Lay out a week's worth of items: clip each to the week, then assign overlapping
 * segments to distinct lanes (rows) via greedy first-fit packing. Milestones
 * collapse to a single column; tasks span their clamped column range.
 */
export function layoutWeek(weekDays: Temporal.PlainDate[], items: LayoutItem[]): WeekLayout {
  const weekStart = weekDays[0]
  const weekEnd = weekDays[weekDays.length - 1]

  const segments: EventSegment[] = []
  for (const { task, range } of items) {
    const clamp = clampRangeToWeek(range, weekStart, weekEnd)
    if (!clamp) continue
    segments.push({
      task,
      kind: task.type === 'milestone' ? 'milestone' : 'bar',
      startCol: clamp.startCol,
      endCol: clamp.endCol,
      continuesLeft: clamp.continuesLeft,
      continuesRight: clamp.continuesRight,
      lane: 0
    })
  }

  // Greedy lane packing. Sort by start column (stable, so equal starts keep
  // input order) and place each segment in the first lane whose last occupied
  // column ends before this segment begins.
  segments.sort((a, b) => a.startCol - b.startCol)
  const laneEnds: number[] = []
  for (const seg of segments) {
    let lane = laneEnds.findIndex((end) => end < seg.startCol)
    if (lane === -1) {
      lane = laneEnds.length
      laneEnds.push(seg.endCol)
    } else {
      laneEnds[lane] = seg.endCol
    }
    seg.lane = lane
  }

  return { segments }
}
