import { describe, expect, it } from 'vitest'
import { addDays, computeSchedule, daysBetween, wouldCreateCycle } from './Scheduler'
import { DEFAULT_STATUSES, makeTask, type StatusConfig, type Task } from '../types'
import { type WorkdayConfig, isWorkday, nextWorkday, prevWorkday, addWorkdays, countWorkdays } from '../dates'
import { Temporal } from '../dates'

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask({
    start: '',
    due: '',
    ...overrides
  })
}

const statuses: StatusConfig[] = DEFAULT_STATUSES

describe('daysBetween', () => {
  it('returns 0 for the same date', () => {
    expect(daysBetween('2026-04-23', '2026-04-23')).toBe(0)
  })

  it('returns a positive count when b is after a', () => {
    expect(daysBetween('2026-04-23', '2026-04-30')).toBe(7)
  })

  it('returns a negative count when b is before a', () => {
    expect(daysBetween('2026-04-30', '2026-04-23')).toBe(-7)
  })

  it('crosses month boundaries', () => {
    expect(daysBetween('2026-01-30', '2026-02-02')).toBe(3)
  })
})

describe('addDays', () => {
  it('adds zero days', () => {
    expect(addDays('2026-04-23', 0)).toBe('2026-04-23')
  })

  it('adds positive days', () => {
    expect(addDays('2026-04-23', 7)).toBe('2026-04-30')
  })

  it('subtracts with negative days', () => {
    expect(addDays('2026-04-23', -3)).toBe('2026-04-20')
  })

  it('rolls over month boundaries', () => {
    expect(addDays('2026-01-30', 3)).toBe('2026-02-02')
  })

  it('rolls over year boundaries', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  })
})

describe('wouldCreateCycle', () => {
  it('returns false for disjoint tasks', () => {
    const tasks = [task({ id: 'a' }), task({ id: 'b' })]
    expect(wouldCreateCycle(tasks, 'a', 'b')).toBe(false)
  })

  it('returns true when from can already reach to via dependents', () => {
    // b depends on a → there is a path a → b in scheduling direction.
    // Adding "a depends on b" (edge b → a) would close the cycle.
    const tasks = [task({ id: 'a' }), task({ id: 'b', dependencies: ['a'] })]
    expect(wouldCreateCycle(tasks, 'a', 'b')).toBe(true)
  })

  it('detects transitive cycles', () => {
    const tasks = [task({ id: 'a' }), task({ id: 'b', dependencies: ['a'] }), task({ id: 'c', dependencies: ['b'] })]
    expect(wouldCreateCycle(tasks, 'a', 'c')).toBe(true)
  })

  it('returns false for a valid chain extension', () => {
    const tasks = [task({ id: 'a' }), task({ id: 'b', dependencies: ['a'] }), task({ id: 'c' })]
    // Adding "c depends on b" does not cycle.
    expect(wouldCreateCycle(tasks, 'c', 'b')).toBe(false)
  })

  it('traverses into subtasks', () => {
    const child = task({ id: 'child', dependencies: ['root'] })
    const tasks = [task({ id: 'root', subtasks: [child] })]
    expect(wouldCreateCycle(tasks, 'root', 'child')).toBe(true)
  })
})

describe('computeSchedule', () => {
  it('returns no patches when there are no dependencies', () => {
    const tasks = [
      task({ id: 'a', start: '2026-04-01', due: '2026-04-05' }),
      task({ id: 'b', start: '2026-04-10', due: '2026-04-12' })
    ]
    const result = computeSchedule(tasks, undefined, statuses)
    expect(result.patches).toEqual([])
    expect(result.cycles).toEqual([])
  })

  it('shifts a successor that starts before its predecessor ends', () => {
    const tasks = [
      task({ id: 'a', start: '2026-04-01', due: '2026-04-10' }),
      task({ id: 'b', start: '2026-04-05', due: '2026-04-08', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses)
    const patch = result.patches.find((p) => p.taskId === 'b')
    // Earliest start = day after predecessor due (2026-04-11). Duration was 4 days.
    expect(patch).toEqual({ taskId: 'b', start: '2026-04-11', due: '2026-04-14' })
  })

  it('leaves a successor alone when it already starts after the predecessor', () => {
    const tasks = [
      task({ id: 'a', start: '2026-04-01', due: '2026-04-05' }),
      task({ id: 'b', start: '2026-04-10', due: '2026-04-12', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses)
    expect(result.patches).toEqual([])
  })

  it('cascades across a chain of dependencies', () => {
    const tasks = [
      task({ id: 'a', start: '2026-04-01', due: '2026-04-10' }),
      task({ id: 'b', start: '2026-04-02', due: '2026-04-04', dependencies: ['a'] }),
      task({ id: 'c', start: '2026-04-05', due: '2026-04-06', dependencies: ['b'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses)
    const b = result.patches.find((p) => p.taskId === 'b')
    const c = result.patches.find((p) => p.taskId === 'c')
    expect(b).toEqual({ taskId: 'b', start: '2026-04-11', due: '2026-04-13' })
    // c must start after b's new due
    expect(c).toEqual({ taskId: 'c', start: '2026-04-14', due: '2026-04-15' })
  })

  it('shifts a milestone by its due date only', () => {
    const tasks = [
      task({ id: 'a', start: '2026-04-01', due: '2026-04-10' }),
      task({ id: 'm', type: 'milestone', start: '', due: '2026-04-05', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses)
    const patch = result.patches.find((p) => p.taskId === 'm')
    expect(patch).toEqual({ taskId: 'm', start: '', due: '2026-04-11' })
  })

  it('skips tasks in a terminal status', () => {
    const tasks = [
      task({ id: 'a', start: '2026-04-01', due: '2026-04-10' }),
      task({ id: 'b', start: '2026-04-02', due: '2026-04-03', status: 'done', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses)
    expect(result.patches).toEqual([])
  })

  it('ignores archived predecessors when computing earliest start', () => {
    const tasks = [
      task({ id: 'a', start: '2026-04-01', due: '2026-04-20', archived: true }),
      task({ id: 'b', start: '2026-04-01', due: '2026-04-05', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses)
    expect(result.patches).toEqual([])
  })

  it('detects cycles and reports them in cycles', () => {
    const tasks = [
      task({ id: 'a', start: '2026-04-01', due: '2026-04-02', dependencies: ['b'] }),
      task({ id: 'b', start: '2026-04-03', due: '2026-04-04', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses)
    expect(result.cycles).toHaveLength(1)
    expect(new Set(result.cycles[0])).toEqual(new Set(['a', 'b']))
  })

  it('scopes rescheduling to downstream dependents of changedTaskId', () => {
    const tasks = [
      task({ id: 'x', start: '2026-04-01', due: '2026-04-05' }),
      task({ id: 'y', start: '2026-04-01', due: '2026-04-02', dependencies: ['x'] }),
      task({ id: 'unrelated', start: '2026-04-01', due: '2026-04-02' })
    ]
    const result = computeSchedule(tasks, 'x', statuses)
    expect(result.patches.map((p) => p.taskId)).toEqual(['y'])
  })

  it('ignores missing dependency ids silently', () => {
    const tasks = [task({ id: 'a', start: '2026-04-01', due: '2026-04-05', dependencies: ['ghost'] })]
    const result = computeSchedule(tasks, undefined, statuses)
    expect(result.patches).toEqual([])
    expect(result.cycles).toEqual([])
  })
})

/* ── Workday utility tests ──────────────────────────────────────────── */

const weekdayOnly: WorkdayConfig = { workweekDays: [1, 2, 3, 4, 5], exceptionHolidays: [] }

describe('isWorkday', () => {
  it('returns true for a Monday', () => {
    // 2026-04-06 is a Monday
    expect(isWorkday(Temporal.PlainDate.from('2026-04-06'), weekdayOnly)).toBe(true)
  })

  it('returns false for a Saturday', () => {
    // 2026-04-04 is a Saturday
    expect(isWorkday(Temporal.PlainDate.from('2026-04-04'), weekdayOnly)).toBe(false)
  })

  it('returns false for a Sunday', () => {
    // 2026-04-05 is a Sunday
    expect(isWorkday(Temporal.PlainDate.from('2026-04-05'), weekdayOnly)).toBe(false)
  })

  it('returns false for an exception holiday', () => {
    const config: WorkdayConfig = { workweekDays: [1, 2, 3, 4, 5], exceptionHolidays: ['2026-04-06'] }
    expect(isWorkday(Temporal.PlainDate.from('2026-04-06'), config)).toBe(false)
  })
})

describe('nextWorkday', () => {
  it('returns the same date if it is a workday', () => {
    // 2026-04-06 is a Monday
    expect(nextWorkday(Temporal.PlainDate.from('2026-04-06'), weekdayOnly).toString()).toBe('2026-04-06')
  })

  it('skips Saturday to Monday', () => {
    // 2026-04-04 is a Saturday → next Monday 2026-04-06
    expect(nextWorkday(Temporal.PlainDate.from('2026-04-04'), weekdayOnly).toString()).toBe('2026-04-06')
  })

  it('skips Sunday to Monday', () => {
    // 2026-04-05 is a Sunday → next Monday 2026-04-06
    expect(nextWorkday(Temporal.PlainDate.from('2026-04-05'), weekdayOnly).toString()).toBe('2026-04-06')
  })

  it('skips exception holiday to next workday', () => {
    const config: WorkdayConfig = { workweekDays: [1, 2, 3, 4, 5], exceptionHolidays: ['2026-04-06'] }
    // 2026-04-06 is Monday but a holiday → next is 2026-04-07 (Tuesday)
    expect(nextWorkday(Temporal.PlainDate.from('2026-04-06'), config).toString()).toBe('2026-04-07')
  })
})

describe('prevWorkday', () => {
  it('returns the same date if it is a workday', () => {
    // 2026-04-10 is a Friday
    expect(prevWorkday(Temporal.PlainDate.from('2026-04-10'), weekdayOnly).toString()).toBe('2026-04-10')
  })

  it('skips Saturday back to Friday', () => {
    // 2026-04-04 is a Saturday → prev Friday 2026-04-03
    expect(prevWorkday(Temporal.PlainDate.from('2026-04-04'), weekdayOnly).toString()).toBe('2026-04-03')
  })

  it('skips Sunday back to Friday', () => {
    // 2026-04-05 is a Sunday → prev Friday 2026-04-03
    expect(prevWorkday(Temporal.PlainDate.from('2026-04-05'), weekdayOnly).toString()).toBe('2026-04-03')
  })
})

describe('addWorkdays', () => {
  it('adds 5 workdays from Monday to next Monday', () => {
    // 2026-04-06 is Monday + 5 workdays = 2026-04-13 (next Monday)
    expect(addWorkdays(Temporal.PlainDate.from('2026-04-06'), 5, weekdayOnly).toString()).toBe('2026-04-13')
  })

  it('adds 1 workday from Friday to Monday', () => {
    // 2026-04-10 is Friday + 1 workday = 2026-04-13 (Monday)
    expect(addWorkdays(Temporal.PlainDate.from('2026-04-10'), 1, weekdayOnly).toString()).toBe('2026-04-13')
  })

  it('subtracts workdays with negative n', () => {
    // 2026-04-06 is Monday - 1 workday = 2026-04-03 (Friday)
    expect(addWorkdays(Temporal.PlainDate.from('2026-04-06'), -1, weekdayOnly).toString()).toBe('2026-04-03')
  })
})

describe('countWorkdays', () => {
  it('counts 5 workdays Mon–Fri', () => {
    expect(
      countWorkdays(Temporal.PlainDate.from('2026-04-06'), Temporal.PlainDate.from('2026-04-10'), weekdayOnly)
    ).toBe(5)
  })

  it('counts 5 workdays across a weekend (Mon–Mon)', () => {
    // 2026-04-06 (Mon) to 2026-04-13 (Mon) = 6 workdays (Mon-Fri + Mon)
    expect(
      countWorkdays(Temporal.PlainDate.from('2026-04-06'), Temporal.PlainDate.from('2026-04-13'), weekdayOnly)
    ).toBe(6)
  })

  it('returns 0 when from > to', () => {
    expect(
      countWorkdays(Temporal.PlainDate.from('2026-04-10'), Temporal.PlainDate.from('2026-04-06'), weekdayOnly)
    ).toBe(0)
  })
})

/* ── Workday-aware scheduling tests ─────────────────────────────────── */

describe('computeSchedule with workday config', () => {
  const wc: WorkdayConfig = { workweekDays: [1, 2, 3, 4, 5], exceptionHolidays: [] }

  it('shifts successor to next workday when predecessor ends on Friday', () => {
    // a ends on Friday 2026-04-10; b should start on Monday 2026-04-13
    const tasks = [
      task({ id: 'a', start: '2026-04-06', due: '2026-04-10' }),
      task({ id: 'b', start: '2026-04-07', due: '2026-04-09', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses, wc)
    const patch = result.patches.find((p) => p.taskId === 'b')
    expect(patch).toBeDefined()
    // b's original duration: Mon-Wed = 3 workdays. New start Mon, + 2 workdays = Wed
    expect(patch!.start).toBe('2026-04-13')
    expect(patch!.due).toBe('2026-04-15')
  })

  it('skips weekends when cascading across a chain', () => {
    // a ends Fri 2026-04-10, b depends on a (1-day task), c depends on b (1-day task)
    const tasks = [
      task({ id: 'a', start: '2026-04-06', due: '2026-04-10' }),
      task({ id: 'b', start: '2026-04-01', due: '2026-04-01', dependencies: ['a'] }),
      task({ id: 'c', start: '2026-04-02', due: '2026-04-02', dependencies: ['b'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses, wc)
    const b = result.patches.find((p) => p.taskId === 'b')
    const c = result.patches.find((p) => p.taskId === 'c')
    // b starts Mon 2026-04-13, due same day (1 workday)
    expect(b!.start).toBe('2026-04-13')
    expect(b!.due).toBe('2026-04-13')
    // c starts Tue 2026-04-14
    expect(c!.start).toBe('2026-04-14')
    expect(c!.due).toBe('2026-04-14')
  })

  it('shifts a milestone to next workday', () => {
    // a ends Fri 2026-04-10; milestone m depends on a
    const tasks = [
      task({ id: 'a', start: '2026-04-06', due: '2026-04-10' }),
      task({ id: 'm', type: 'milestone', start: '', due: '2026-04-05', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses, wc)
    const patch = result.patches.find((p) => p.taskId === 'm')
    // Earliest start = day after a's due = Sat 2026-04-11, snapped to Mon 2026-04-13
    expect(patch!.start).toBe('')
    expect(patch!.due).toBe('2026-04-13')
  })

  it('respects exception holidays in scheduling', () => {
    // 2026-04-13 is Monday but marked as holiday
    const holidayConfig: WorkdayConfig = { workweekDays: [1, 2, 3, 4, 5], exceptionHolidays: ['2026-04-13'] }
    const tasks = [
      task({ id: 'a', start: '2026-04-06', due: '2026-04-10' }),
      task({ id: 'b', start: '2026-04-07', due: '2026-04-08', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses, holidayConfig)
    const patch = result.patches.find((p) => p.taskId === 'b')
    // Earliest start = Sat 2026-04-11 → next workday skipping holiday Mon → Tue 2026-04-14
    expect(patch!.start).toBe('2026-04-14')
  })

  it('preserves workday duration when shifting a task spanning a weekend', () => {
    // a ends Fri 2026-04-10
    // b originally spans Wed 2026-04-01 to Fri 2026-04-03 (3 workdays)
    const tasks = [
      task({ id: 'a', start: '2026-03-30', due: '2026-04-10' }),
      task({ id: 'b', start: '2026-04-01', due: '2026-04-03', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses, wc)
    const patch = result.patches.find((p) => p.taskId === 'b')
    // b new start: Mon 2026-04-13, 3 workdays → Mon-Wed → due 2026-04-15
    expect(patch!.start).toBe('2026-04-13')
    expect(patch!.due).toBe('2026-04-15')
  })

  it('handles subtask dependencies with workdays', () => {
    const child = task({ id: 'child', start: '2026-04-01', due: '2026-04-02', dependencies: ['root'] })
    const tasks = [
      task({ id: 'root', start: '2026-04-06', due: '2026-04-10', subtasks: [child] })
    ]
    const result = computeSchedule(tasks, undefined, statuses, wc)
    const patch = result.patches.find((p) => p.taskId === 'child')
    expect(patch).toBeDefined()
    // child starts after root ends: Mon 2026-04-13
    expect(patch!.start).toBe('2026-04-13')
  })

  it('leaves successor alone when it already starts after predecessor on a workday', () => {
    const tasks = [
      task({ id: 'a', start: '2026-04-06', due: '2026-04-08' }),
      task({ id: 'b', start: '2026-04-13', due: '2026-04-15', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses, wc)
    expect(result.patches).toEqual([])
  })

  it('works without workday config (backwards compatible)', () => {
    // Without config, behaves exactly as before (calendar days)
    const tasks = [
      task({ id: 'a', start: '2026-04-01', due: '2026-04-10' }),
      task({ id: 'b', start: '2026-04-05', due: '2026-04-08', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses)
    const patch = result.patches.find((p) => p.taskId === 'b')
    // Without workday config: earliest start = 2026-04-11 (Saturday), no snapping
    expect(patch!.start).toBe('2026-04-11')
    expect(patch!.due).toBe('2026-04-14')
  })

  it('handles all-7-day workweek with no snapping', () => {
    const allDays: WorkdayConfig = { workweekDays: [0, 1, 2, 3, 4, 5, 6], exceptionHolidays: [] }
    const tasks = [
      task({ id: 'a', start: '2026-04-01', due: '2026-04-10' }),
      task({ id: 'b', start: '2026-04-05', due: '2026-04-08', dependencies: ['a'] })
    ]
    const result = computeSchedule(tasks, undefined, statuses, allDays)
    const patch = result.patches.find((p) => p.taskId === 'b')
    // With all days as workdays, same as no config
    expect(patch!.start).toBe('2026-04-11')
  })
})
