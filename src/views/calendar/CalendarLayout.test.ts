import { describe, expect, it } from 'vitest'
import {
  buildMonthGrid,
  buildWeekDays,
  clampRangeToWeek,
  layoutWeek,
  taskDateRange,
  type LayoutItem
} from './CalendarLayout'
import { matchesFilter } from '../../store/TaskFilter'
import { Temporal } from '../../dates'
import { DEFAULT_STATUSES, makeDefaultFilter, makeTask, type FilterState, type Task } from '../../types'

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask(overrides)
}

function filter(overrides: Partial<FilterState> = {}): FilterState {
  return { ...makeDefaultFilter(), ...overrides }
}

const PD = (s: string): Temporal.PlainDate => Temporal.PlainDate.from(s)

/** Map tasks through taskDateRange, dropping those with no range — mirrors the view pipeline. */
function toItems(tasks: Task[]): LayoutItem[] {
  const items: LayoutItem[] = []
  for (const t of tasks) {
    const range = taskDateRange(t)
    if (range) items.push({ task: t, range })
  }
  return items
}

describe('taskDateRange', () => {
  it('maps a milestone to its due date only', () => {
    const r = taskDateRange(task({ id: 'm', type: 'milestone', start: '', due: '2026-06-10' }))
    expect(r?.start.toString()).toBe('2026-06-10')
    expect(r?.end.toString()).toBe('2026-06-10')
  })

  it('ignores a milestone start date, keying only off due', () => {
    const r = taskDateRange(task({ id: 'm', type: 'milestone', start: '2026-06-01', due: '2026-06-10' }))
    expect(r?.start.toString()).toBe('2026-06-10')
    expect(r?.end.toString()).toBe('2026-06-10')
  })

  it('returns null for a milestone with no due date', () => {
    expect(taskDateRange(task({ id: 'm', type: 'milestone', start: '2026-06-01', due: '' }))).toBeNull()
  })

  it('maps a task with start and due to the full span', () => {
    const r = taskDateRange(task({ id: 't', type: 'task', start: '2026-06-01', due: '2026-06-05' }))
    expect(r?.start.toString()).toBe('2026-06-01')
    expect(r?.end.toString()).toBe('2026-06-05')
  })

  it('maps a task with only a start to that single day', () => {
    const r = taskDateRange(task({ id: 't', type: 'task', start: '2026-06-01', due: '' }))
    expect(r?.start.toString()).toBe('2026-06-01')
    expect(r?.end.toString()).toBe('2026-06-01')
  })

  it('maps a task with only a due to that single day', () => {
    const r = taskDateRange(task({ id: 't', type: 'task', start: '', due: '2026-06-05' }))
    expect(r?.start.toString()).toBe('2026-06-05')
    expect(r?.end.toString()).toBe('2026-06-05')
  })

  it('returns null for a task with neither date', () => {
    expect(taskDateRange(task({ id: 't', type: 'task', start: '', due: '' }))).toBeNull()
  })
})

describe('buildMonthGrid', () => {
  it('aligns every row to a Mon→Sun week', () => {
    const g = buildMonthGrid(PD('2026-06-15'))
    for (const week of g.weeks) {
      expect(week.length).toBe(7)
      expect(week[0].dayOfWeek).toBe(1) // Monday
      expect(week[6].dayOfWeek).toBe(7) // Sunday
    }
  })

  it('labels the anchored month', () => {
    expect(buildMonthGrid(PD('2026-06-15')).monthLabel).toBe('June 2026')
  })

  it('includes the first and last day of the month', () => {
    const flat = buildMonthGrid(PD('2026-06-15')).weeks.flat().map((d) => d.toString())
    expect(flat).toContain('2026-06-01')
    expect(flat).toContain('2026-06-30')
  })

  it('inMonth distinguishes in-month from spillover days', () => {
    const g = buildMonthGrid(PD('2026-06-15'))
    expect(g.inMonth(PD('2026-06-01'))).toBe(true)
    expect(g.inMonth(PD('2026-05-31'))).toBe(false)
    expect(g.inMonth(PD('2026-07-01'))).toBe(false)
  })

  it('handles leap February, including the 29th', () => {
    const g = buildMonthGrid(PD('2024-02-10'))
    expect(g.monthLabel).toBe('February 2024')
    expect(g.weeks.flat().map((d) => d.toString())).toContain('2024-02-29')
    expect(g.inMonth(PD('2024-02-29'))).toBe(true)
  })

  it('handles year-end, spilling into the next January', () => {
    const g = buildMonthGrid(PD('2026-12-10'))
    expect(g.monthLabel).toBe('December 2026')
    const flat = g.weeks.flat().map((d) => d.toString())
    expect(flat).toContain('2026-12-31')
    expect(g.inMonth(PD('2026-12-31'))).toBe(true)
    expect(g.inMonth(PD('2027-01-01'))).toBe(false)
  })

  it('produces a contiguous run of whole weeks', () => {
    const flat = buildMonthGrid(PD('2026-06-15')).weeks.flat()
    expect(flat.length % 7).toBe(0)
    for (let i = 1; i < flat.length; i++) {
      expect(flat[i].since(flat[i - 1], { largestUnit: 'days' }).days).toBe(1)
    }
  })
})

describe('buildWeekDays', () => {
  it('returns the seven Mon→Sun days containing the anchor', () => {
    const days = buildWeekDays(PD('2026-06-11'))
    expect(days.length).toBe(7)
    expect(days[0].dayOfWeek).toBe(1)
    expect(days[6].dayOfWeek).toBe(7)
    expect(days.map((d) => d.toString())).toContain('2026-06-11')
    for (let i = 1; i < days.length; i++) {
      expect(days[i].since(days[i - 1], { largestUnit: 'days' }).days).toBe(1)
    }
  })
})

describe('clampRangeToWeek', () => {
  const weekStart = PD('2026-06-08')
  const weekEnd = PD('2026-06-14')

  it('maps a single day to one column', () => {
    expect(clampRangeToWeek({ start: PD('2026-06-09'), end: PD('2026-06-09') }, weekStart, weekEnd)).toEqual({
      startCol: 1,
      endCol: 1,
      continuesLeft: false,
      continuesRight: false
    })
  })

  it('maps a Mon–Wed span to columns [0,2] with no continuation', () => {
    expect(clampRangeToWeek({ start: PD('2026-06-08'), end: PD('2026-06-10') }, weekStart, weekEnd)).toEqual({
      startCol: 0,
      endCol: 2,
      continuesLeft: false,
      continuesRight: false
    })
  })

  it('flags continuesLeft when the range starts before the week', () => {
    expect(clampRangeToWeek({ start: PD('2026-06-05'), end: PD('2026-06-10') }, weekStart, weekEnd)).toEqual({
      startCol: 0,
      endCol: 2,
      continuesLeft: true,
      continuesRight: false
    })
  })

  it('flags continuesRight when the range ends after the week', () => {
    expect(clampRangeToWeek({ start: PD('2026-06-12'), end: PD('2026-06-20') }, weekStart, weekEnd)).toEqual({
      startCol: 4,
      endCol: 6,
      continuesLeft: false,
      continuesRight: true
    })
  })

  it('returns null when the range is entirely before the week', () => {
    expect(clampRangeToWeek({ start: PD('2026-06-01'), end: PD('2026-06-05') }, weekStart, weekEnd)).toBeNull()
  })

  it('returns null when the range is entirely after the week', () => {
    expect(clampRangeToWeek({ start: PD('2026-06-15'), end: PD('2026-06-20') }, weekStart, weekEnd)).toBeNull()
  })
})

describe('layoutWeek', () => {
  const weekDays = buildWeekDays(PD('2026-06-10'))
  const ws = weekDays[0]

  function item(id: string, startOffset: number, endOffset: number, type: Task['type'] = 'task'): LayoutItem {
    return {
      task: task({ id, type }),
      range: { start: ws.add({ days: startOffset }), end: ws.add({ days: endOffset }) }
    }
  }

  it('places two overlapping tasks in separate lanes', () => {
    const out = layoutWeek(weekDays, [item('a', 0, 2), item('b', 1, 3)])
    const a = out.segments.find((s) => s.task.id === 'a')
    const b = out.segments.find((s) => s.task.id === 'b')
    expect(a?.lane).toBe(0)
    expect(b?.lane).toBe(1)
    expect([a?.startCol, a?.endCol]).toEqual([0, 2])
    expect([b?.startCol, b?.endCol]).toEqual([1, 3])
  })

  it('reuses a single lane for non-overlapping tasks', () => {
    const out = layoutWeek(weekDays, [item('a', 0, 1), item('b', 3, 4)])
    expect(out.segments.find((s) => s.task.id === 'a')?.lane).toBe(0)
    expect(out.segments.find((s) => s.task.id === 'b')?.lane).toBe(0)
  })

  it('emits a single-column milestone segment and a spanning bar for a task', () => {
    const milestoneOut = layoutWeek(weekDays, [item('m', 3, 3, 'milestone')])
    expect(milestoneOut.segments[0].kind).toBe('milestone')
    expect([milestoneOut.segments[0].startCol, milestoneOut.segments[0].endCol]).toEqual([3, 3])

    const barOut = layoutWeek(weekDays, [item('t', 0, 2)])
    expect(barOut.segments[0].kind).toBe('bar')
  })

  it('excludes tasks with no date range (caller filters via taskDateRange)', () => {
    const tasks = [
      task({ id: 'a', type: 'task', start: '', due: '' }),
      task({ id: 'b', type: 'task', start: ws.toString(), due: ws.add({ days: 1 }).toString() })
    ]
    const out = layoutWeek(weekDays, toItems(tasks))
    expect(out.segments.map((s) => s.task.id)).toEqual(['b'])
  })

  it('excludes tasks dropped by matchesFilter so they never reach segments', () => {
    const tasks = [
      task({ id: 'a', type: 'task', status: 'todo', start: ws.toString(), due: ws.add({ days: 2 }).toString() }),
      task({ id: 'b', type: 'task', status: 'done', start: ws.toString(), due: ws.add({ days: 2 }).toString() })
    ]
    const f = filter({ statuses: ['todo'] })
    const visible = tasks.filter((t) => matchesFilter(t, f, DEFAULT_STATUSES))
    const out = layoutWeek(weekDays, toItems(visible))
    expect(out.segments.map((s) => s.task.id)).toEqual(['a'])
  })
})
