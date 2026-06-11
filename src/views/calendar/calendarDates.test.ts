import { describe, expect, it } from 'vitest'
import { Temporal } from 'temporal-polyfill'
import {
  getWeekdayLabels,
  getMonthGrid,
  getWeekDates,
  getTaskSpanInWeek,
  assignTaskRows,
  mapTasksToWeekColumns,
  shiftMonth,
  shiftWeek,
  formatCalendarLabel,
} from './calendarDates'
import { makeTask, type Task } from '../../types'

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask({ start: '', due: '', ...overrides })
}

describe('getWeekdayLabels', () => {
  it('returns 7 labels starting with Monday', () => {
    const labels = getWeekdayLabels()
    expect(labels).toHaveLength(7)
    expect(labels[0]).toBe('Mon')
    expect(labels[6]).toBe('Sun')
  })
})

describe('getMonthGrid', () => {
  it('returns 6 rows of 7 days', () => {
    const grid = getMonthGrid(2026, 6)
    expect(grid).toHaveLength(6)
    for (const row of grid) expect(row).toHaveLength(7)
  })

  it('starts each row on Monday', () => {
    const grid = getMonthGrid(2026, 6)
    for (const row of grid) {
      expect(row[0].date.dayOfWeek).toBe(1)
    }
  })

  it('marks days outside the month as isCurrentMonth=false', () => {
    const grid = getMonthGrid(2026, 6)
    const outsideDays = grid.flat().filter((d) => !d.isCurrentMonth)
    for (const d of outsideDays) {
      expect(d.date.month).not.toBe(6)
    }
  })

  it('includes all days of the target month', () => {
    const grid = getMonthGrid(2026, 6)
    const juneDays = grid.flat().filter((d) => d.isCurrentMonth)
    expect(juneDays).toHaveLength(30)
  })

  it('includes all days for a 31-day month', () => {
    const grid = getMonthGrid(2026, 1)
    const janDays = grid.flat().filter((d) => d.isCurrentMonth)
    expect(janDays).toHaveLength(31)
  })

  it('marks today as isToday', () => {
    const now = Temporal.Now.plainDateISO()
    const grid = getMonthGrid(now.year, now.month)
    const todayCell = grid.flat().find((d) => d.isToday)
    expect(todayCell).toBeDefined()
    expect(todayCell!.date.toString()).toBe(now.toString())
  })
})

describe('getWeekDates', () => {
  it('returns 7 days starting on Monday', () => {
    const wed = Temporal.PlainDate.from('2026-06-10')
    const dates = getWeekDates(wed)
    expect(dates).toHaveLength(7)
    expect(dates[0].date.dayOfWeek).toBe(1)
    expect(dates[0].date.toString()).toBe('2026-06-08')
  })

  it('handles a date that is already Monday', () => {
    const mon = Temporal.PlainDate.from('2026-06-08')
    const dates = getWeekDates(mon)
    expect(dates[0].date.toString()).toBe('2026-06-08')
    expect(dates[6].date.toString()).toBe('2026-06-14')
  })

  it('handles a Sunday correctly', () => {
    const sun = Temporal.PlainDate.from('2026-06-14')
    const dates = getWeekDates(sun)
    expect(dates[0].date.toString()).toBe('2026-06-08')
    expect(dates[6].date.toString()).toBe('2026-06-14')
  })
})

describe('getTaskSpanInWeek', () => {
  const weekStart = Temporal.PlainDate.from('2026-06-08') // Monday

  it('returns null for tasks with no dates', () => {
    const t = task({ id: 'a', start: '', due: '' })
    expect(getTaskSpanInWeek(t, weekStart)).toBeNull()
  })

  it('places a single-day task on the correct column', () => {
    const t = task({ id: 'a', start: '2026-06-10', due: '2026-06-10' })
    const result = getTaskSpanInWeek(t, weekStart)
    expect(result).toEqual({ startCol: 2, span: 1 }) // Wednesday
  })

  it('places a multi-day task spanning the correct columns', () => {
    const t = task({ id: 'a', start: '2026-06-09', due: '2026-06-11' })
    const result = getTaskSpanInWeek(t, weekStart)
    expect(result).toEqual({ startCol: 1, span: 3 }) // Tue–Thu
  })

  it('clamps a task that starts before the week', () => {
    const t = task({ id: 'a', start: '2026-06-01', due: '2026-06-10' })
    const result = getTaskSpanInWeek(t, weekStart)
    expect(result).not.toBeNull()
    expect(result!.startCol).toBe(0) // clamped to Monday
    expect(result!.span).toBe(3) // Mon–Wed
  })

  it('clamps a task that ends after the week', () => {
    const t = task({ id: 'a', start: '2026-06-12', due: '2026-06-20' })
    const result = getTaskSpanInWeek(t, weekStart)
    expect(result).not.toBeNull()
    expect(result!.startCol).toBe(4) // Friday
    expect(result!.span).toBe(3) // Fri–Sun
  })

  it('returns null for a task entirely outside the week', () => {
    const t = task({ id: 'a', start: '2026-07-01', due: '2026-07-05' })
    expect(getTaskSpanInWeek(t, weekStart)).toBeNull()
  })

  it('renders a milestone as span=1 on its due date', () => {
    const t = task({ id: 'm', type: 'milestone', start: '', due: '2026-06-10' })
    const result = getTaskSpanInWeek(t, weekStart)
    expect(result).toEqual({ startCol: 2, span: 1 })
  })

  it('returns null for a milestone outside the week', () => {
    const t = task({ id: 'm', type: 'milestone', start: '', due: '2026-07-01' })
    expect(getTaskSpanInWeek(t, weekStart)).toBeNull()
  })

  it('returns null for a milestone with no due date', () => {
    const t = task({ id: 'm', type: 'milestone', start: '', due: '' })
    expect(getTaskSpanInWeek(t, weekStart)).toBeNull()
  })

  it('renders a task with only a due date as single-day', () => {
    const t = task({ id: 'a', start: '', due: '2026-06-11' })
    const result = getTaskSpanInWeek(t, weekStart)
    expect(result).toEqual({ startCol: 3, span: 1 }) // Thursday
  })

  it('renders a task with only a start date as single-day', () => {
    const t = task({ id: 'a', start: '2026-06-09', due: '' })
    const result = getTaskSpanInWeek(t, weekStart)
    expect(result).toEqual({ startCol: 1, span: 1 }) // Tuesday
  })

  it('handles a task spanning the entire week', () => {
    const t = task({ id: 'a', start: '2026-06-01', due: '2026-06-30' })
    const result = getTaskSpanInWeek(t, weekStart)
    expect(result).toEqual({ startCol: 0, span: 7 })
  })
})

describe('assignTaskRows', () => {
  const weekStart = Temporal.PlainDate.from('2026-06-08')

  it('places non-overlapping tasks on row 0', () => {
    const tasks = [
      task({ id: 'a', start: '2026-06-08', due: '2026-06-09' }),
      task({ id: 'b', start: '2026-06-11', due: '2026-06-12' }),
    ]
    const placements = assignTaskRows(tasks, weekStart)
    expect(placements).toHaveLength(2)
    expect(placements[0].row).toBe(0)
    expect(placements[1].row).toBe(0)
  })

  it('stacks overlapping tasks on different rows', () => {
    const tasks = [
      task({ id: 'a', start: '2026-06-08', due: '2026-06-10' }),
      task({ id: 'b', start: '2026-06-09', due: '2026-06-11' }),
    ]
    const placements = assignTaskRows(tasks, weekStart)
    expect(placements[0].row).toBe(0)
    expect(placements[1].row).toBe(1)
  })

  it('skips tasks with no dates', () => {
    const tasks = [task({ id: 'a', start: '', due: '' })]
    const placements = assignTaskRows(tasks, weekStart)
    expect(placements).toHaveLength(0)
  })

  it('places three overlapping tasks on three rows', () => {
    const tasks = [
      task({ id: 'a', start: '2026-06-08', due: '2026-06-12' }),
      task({ id: 'b', start: '2026-06-09', due: '2026-06-11' }),
      task({ id: 'c', start: '2026-06-10', due: '2026-06-10' }),
    ]
    const placements = assignTaskRows(tasks, weekStart)
    const rows = placements.map((p) => p.row)
    expect(new Set(rows)).toEqual(new Set([0, 1, 2]))
  })

  it('reuses a row when tasks are adjacent but non-overlapping', () => {
    const tasks = [
      task({ id: 'a', start: '2026-06-08', due: '2026-06-08' }),
      task({ id: 'b', start: '2026-06-09', due: '2026-06-09' }),
    ]
    const placements = assignTaskRows(tasks, weekStart)
    expect(placements[0].row).toBe(0)
    expect(placements[1].row).toBe(0)
  })
})

describe('mapTasksToWeekColumns', () => {
  it('places a task in every day column it spans', () => {
    const weekDates = getWeekDates(Temporal.PlainDate.from('2026-06-08'))
    const tasks = [task({ id: 'a', start: '2026-06-09', due: '2026-06-11' })]
    const columns = mapTasksToWeekColumns(tasks, weekDates)
    expect(columns[0].tasks).toHaveLength(0) // Mon
    expect(columns[1].tasks).toHaveLength(1) // Tue
    expect(columns[2].tasks).toHaveLength(1) // Wed
    expect(columns[3].tasks).toHaveLength(1) // Thu
    expect(columns[4].tasks).toHaveLength(0) // Fri
  })

  it('excludes tasks with no dates', () => {
    const weekDates = getWeekDates(Temporal.PlainDate.from('2026-06-08'))
    const tasks = [task({ id: 'a', start: '', due: '' })]
    const columns = mapTasksToWeekColumns(tasks, weekDates)
    const totalTasks = columns.reduce((sum, col) => sum + col.tasks.length, 0)
    expect(totalTasks).toBe(0)
  })

  it('places a milestone only on its due date column', () => {
    const weekDates = getWeekDates(Temporal.PlainDate.from('2026-06-08'))
    const tasks = [task({ id: 'm', type: 'milestone', start: '', due: '2026-06-10' })]
    const columns = mapTasksToWeekColumns(tasks, weekDates)
    expect(columns[2].tasks).toHaveLength(1) // Wed
    for (let i = 0; i < 7; i++) {
      if (i !== 2) expect(columns[i].tasks).toHaveLength(0)
    }
  })

  it('places a task with only start on a single day', () => {
    const weekDates = getWeekDates(Temporal.PlainDate.from('2026-06-08'))
    const tasks = [task({ id: 'a', start: '2026-06-09', due: '' })]
    const columns = mapTasksToWeekColumns(tasks, weekDates)
    expect(columns[1].tasks).toHaveLength(1) // Tue
    const totalTasks = columns.reduce((sum, col) => sum + col.tasks.length, 0)
    expect(totalTasks).toBe(1)
  })
})

describe('shiftMonth', () => {
  it('advances by one month', () => {
    expect(shiftMonth(2026, 6, 1)).toEqual({ year: 2026, month: 7 })
  })

  it('wraps from December to January', () => {
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 })
  })

  it('goes backward from January to December', () => {
    expect(shiftMonth(2027, 1, -1)).toEqual({ year: 2026, month: 12 })
  })

  it('advances by multiple months', () => {
    expect(shiftMonth(2026, 10, 3)).toEqual({ year: 2027, month: 1 })
  })
})

describe('shiftWeek', () => {
  it('advances by 7 days', () => {
    const d = Temporal.PlainDate.from('2026-06-08')
    expect(shiftWeek(d, 1).toString()).toBe('2026-06-15')
  })

  it('goes backward by 7 days', () => {
    const d = Temporal.PlainDate.from('2026-06-08')
    expect(shiftWeek(d, -1).toString()).toBe('2026-06-01')
  })

  it('crosses month boundary', () => {
    const d = Temporal.PlainDate.from('2026-06-29')
    expect(shiftWeek(d, 1).toString()).toBe('2026-07-06')
  })
})

describe('formatCalendarLabel', () => {
  it('formats month mode', () => {
    const label = formatCalendarLabel('month', 2026, 6)
    expect(label).toBe('June 2026')
  })

  it('formats week mode with date range', () => {
    const weekStart = Temporal.PlainDate.from('2026-06-08')
    const label = formatCalendarLabel('week', 2026, 6, weekStart)
    expect(label).toBe('Jun 8 – 14, 2026')
  })

  it('formats week mode crossing month boundary', () => {
    const weekStart = Temporal.PlainDate.from('2026-06-29')
    const label = formatCalendarLabel('week', 2026, 6, weekStart)
    expect(label).toBe('Jun 29 – Jul 5, 2026')
  })
})
