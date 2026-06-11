import { describe, expect, it } from 'vitest'
import {
  computeNextDates,
  shouldGenerateNextOccurrence,
  exceedsEndDate,
  createNextOccurrence,
  maybeGenerateNextOccurrence
} from './RecurrenceEngine'
import { DEFAULT_STATUSES, makeTask, type Recurrence, type StatusConfig, type Task } from '../types'

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask({
    start: '',
    due: '',
    ...overrides
  })
}

const statuses: StatusConfig[] = DEFAULT_STATUSES

// ─── computeNextDates ────────────────────────────────────────────────────────

describe('computeNextDates', () => {
  it('returns null when task has no dates', () => {
    const t = task({ id: 'a', start: '', due: '' })
    const rec: Recurrence = { interval: 'daily', every: 1 }
    expect(computeNextDates(t, rec)).toBeNull()
  })

  it('shifts daily by N days', () => {
    const t = task({ id: 'a', start: '2026-01-01', due: '2026-01-05' })
    const rec: Recurrence = { interval: 'daily', every: 3 }
    expect(computeNextDates(t, rec)).toEqual({ start: '2026-01-04', due: '2026-01-08' })
  })

  it('shifts weekly by N weeks', () => {
    const t = task({ id: 'a', start: '2026-01-01', due: '2026-01-07' })
    const rec: Recurrence = { interval: 'weekly', every: 2 }
    expect(computeNextDates(t, rec)).toEqual({ start: '2026-01-15', due: '2026-01-21' })
  })

  it('shifts monthly by N months', () => {
    const t = task({ id: 'a', start: '2026-01-15', due: '2026-01-31' })
    const rec: Recurrence = { interval: 'monthly', every: 1 }
    expect(computeNextDates(t, rec)).toEqual({ start: '2026-02-15', due: '2026-02-28' })
  })

  it('shifts yearly by N years', () => {
    const t = task({ id: 'a', start: '2026-06-15', due: '2026-12-31' })
    const rec: Recurrence = { interval: 'yearly', every: 1 }
    expect(computeNextDates(t, rec)).toEqual({ start: '2027-06-15', due: '2027-12-31' })
  })

  it('shifts only start when due is empty', () => {
    const t = task({ id: 'a', start: '2026-03-01', due: '' })
    const rec: Recurrence = { interval: 'weekly', every: 1 }
    expect(computeNextDates(t, rec)).toEqual({ start: '2026-03-08', due: '' })
  })

  it('shifts only due when start is empty (milestone)', () => {
    const t = task({ id: 'a', start: '', due: '2026-03-15' })
    const rec: Recurrence = { interval: 'monthly', every: 1 }
    expect(computeNextDates(t, rec)).toEqual({ start: '', due: '2026-04-15' })
  })

  it('handles month-end overflow (Jan 31 + 1 month → Feb 28)', () => {
    const t = task({ id: 'a', start: '2026-01-31', due: '' })
    const rec: Recurrence = { interval: 'monthly', every: 1 }
    // Temporal constrains Jan 31 + 1 month to Feb 28
    expect(computeNextDates(t, rec)).toEqual({ start: '2026-02-28', due: '' })
  })
})

// ─── shouldGenerateNextOccurrence ────────────────────────────────────────────

describe('shouldGenerateNextOccurrence', () => {
  const rec: Recurrence = { interval: 'weekly', every: 1 }

  it('returns true on non-terminal → terminal transition with recurrence and dates', () => {
    const t = task({ id: 'a', start: '2026-01-01', recurrence: rec })
    expect(shouldGenerateNextOccurrence(t, 'todo', 'done', statuses)).toBe(true)
  })

  it('returns false when task has no recurrence', () => {
    const t = task({ id: 'a', start: '2026-01-01' })
    expect(shouldGenerateNextOccurrence(t, 'todo', 'done', statuses)).toBe(false)
  })

  it('returns false when old status was already terminal (idempotency)', () => {
    const t = task({ id: 'a', start: '2026-01-01', recurrence: rec })
    expect(shouldGenerateNextOccurrence(t, 'done', 'done', statuses)).toBe(false)
  })

  it('returns false when new status is not terminal', () => {
    const t = task({ id: 'a', start: '2026-01-01', recurrence: rec })
    expect(shouldGenerateNextOccurrence(t, 'todo', 'in-progress', statuses)).toBe(false)
  })

  it('returns false when task has no dates', () => {
    const t = task({ id: 'a', start: '', due: '', recurrence: rec })
    expect(shouldGenerateNextOccurrence(t, 'todo', 'done', statuses)).toBe(false)
  })

  it('returns false when oldStatus is undefined', () => {
    const t = task({ id: 'a', start: '2026-01-01', recurrence: rec })
    expect(shouldGenerateNextOccurrence(t, undefined, 'done', statuses)).toBe(false)
  })

  it('works with cancelled as the terminal status', () => {
    const t = task({ id: 'a', start: '2026-01-01', recurrence: rec })
    expect(shouldGenerateNextOccurrence(t, 'in-progress', 'cancelled', statuses)).toBe(true)
  })
})

// ─── exceedsEndDate ──────────────────────────────────────────────────────────

describe('exceedsEndDate', () => {
  it('returns false when no endDate is set', () => {
    const dates = { start: '2026-06-01', due: '' }
    const rec: Recurrence = { interval: 'weekly', every: 1 }
    expect(exceedsEndDate(dates, rec)).toBe(false)
  })

  it('returns false when next date is before endDate', () => {
    const dates = { start: '2026-06-01', due: '' }
    const rec: Recurrence = { interval: 'weekly', every: 1, endDate: '2026-12-31' }
    expect(exceedsEndDate(dates, rec)).toBe(false)
  })

  it('returns false when next date equals endDate (boundary allowed)', () => {
    const dates = { start: '2026-06-01', due: '' }
    const rec: Recurrence = { interval: 'weekly', every: 1, endDate: '2026-06-01' }
    expect(exceedsEndDate(dates, rec)).toBe(false)
  })

  it('returns true when next date is after endDate', () => {
    const dates = { start: '2026-06-02', due: '' }
    const rec: Recurrence = { interval: 'weekly', every: 1, endDate: '2026-06-01' }
    expect(exceedsEndDate(dates, rec)).toBe(true)
  })

  it('falls back to due date when start is empty', () => {
    const dates = { start: '', due: '2026-06-15' }
    const rec: Recurrence = { interval: 'monthly', every: 1, endDate: '2026-06-01' }
    expect(exceedsEndDate(dates, rec)).toBe(true)
  })
})

// ─── createNextOccurrence ────────────────────────────────────────────────────

describe('createNextOccurrence', () => {
  it('inherits core fields from source task', () => {
    const source = task({
      id: 'src',
      title: 'Weekly Report',
      description: 'Write the weekly report',
      type: 'task',
      priority: 'high',
      assignees: ['Alice', 'Bob'],
      tags: ['reports'],
      customFields: { dept: 'engineering' },
      recurrence: { interval: 'weekly', every: 1 },
      timeEstimate: 2,
      collapsed: true,
      start: '2026-01-01',
      due: '2026-01-07',
      progress: 100,
      timeLogs: [{ date: '2026-01-05', hours: 1.5, note: 'done' }],
      filePath: 'Projects/test_tasks/weekly-report.md',
      subtasks: [task({ id: 'sub1' })],
      dependencies: ['dep1']
    })

    const nextDates = { start: '2026-01-08', due: '2026-01-14' }
    const next = createNextOccurrence(source, nextDates, 'todo')

    expect(next.title).toBe('Weekly Report')
    expect(next.description).toBe('Write the weekly report')
    expect(next.type).toBe('task')
    expect(next.priority).toBe('high')
    expect(next.assignees).toEqual(['Alice', 'Bob'])
    expect(next.tags).toEqual(['reports'])
    expect(next.customFields).toEqual({ dept: 'engineering' })
    expect(next.recurrence).toEqual({ interval: 'weekly', every: 1 })
    expect(next.timeEstimate).toBe(2)
    expect(next.collapsed).toBe(true)
  })

  it('resets ephemeral fields', () => {
    const source = task({
      id: 'src',
      start: '2026-01-01',
      due: '2026-01-07',
      progress: 100,
      status: 'done',
      timeLogs: [{ date: '2026-01-05', hours: 1.5, note: 'done' }],
      filePath: 'Projects/test_tasks/weekly-report.md',
      subtasks: [task({ id: 'sub1' })],
      dependencies: ['dep1'],
      recurrence: { interval: 'weekly', every: 1 }
    })

    const nextDates = { start: '2026-01-08', due: '2026-01-14' }
    const next = createNextOccurrence(source, nextDates, 'todo')

    expect(next.id).not.toBe('src')
    expect(next.status).toBe('todo')
    expect(next.progress).toBe(0)
    expect(next.start).toBe('2026-01-08')
    expect(next.due).toBe('2026-01-14')
    expect(next.timeLogs).toBeUndefined()
    expect(next.filePath).toBeUndefined()
    expect(next.archived).toBeUndefined()
    expect(next.subtasks).toEqual([])
    expect(next.dependencies).toEqual([])
    expect(next.createdAt).toBeTruthy()
    expect(next.updatedAt).toBeTruthy()
  })

  it('deep copies arrays/objects (mutating new task does not affect source)', () => {
    const source = task({
      id: 'src',
      start: '2026-01-01',
      assignees: ['Alice'],
      tags: ['a'],
      customFields: { x: 1 },
      recurrence: { interval: 'weekly', every: 1 }
    })

    const nextDates = { start: '2026-01-08', due: '' }
    const next = createNextOccurrence(source, nextDates, 'todo')

    next.assignees.push('Bob')
    next.tags.push('b')
    next.customFields.y = 2
    next.recurrence!.every = 99

    expect(source.assignees).toEqual(['Alice'])
    expect(source.tags).toEqual(['a'])
    expect(source.customFields).toEqual({ x: 1 })
    expect(source.recurrence!.every).toBe(1)
  })
})

// ─── maybeGenerateNextOccurrence (integration) ──────────────────────────────

describe('maybeGenerateNextOccurrence', () => {
  const rec: Recurrence = { interval: 'weekly', every: 1 }

  it('returns a valid new task when all conditions are met', () => {
    const t = task({ id: 'a', start: '2026-01-01', due: '2026-01-07', recurrence: rec })
    const next = maybeGenerateNextOccurrence(t, 'todo', 'done', statuses)

    expect(next).not.toBeNull()
    expect(next!.start).toBe('2026-01-08')
    expect(next!.due).toBe('2026-01-14')
    expect(next!.status).toBe('todo')
    expect(next!.id).not.toBe('a')
    expect(next!.title).toBe(t.title)
  })

  it('returns null when endDate is exceeded', () => {
    const t = task({
      id: 'a',
      start: '2026-12-28',
      due: '',
      recurrence: { interval: 'weekly', every: 1, endDate: '2026-12-31' }
    })
    // 2026-12-28 + 7 days = 2027-01-04 > 2026-12-31
    expect(maybeGenerateNextOccurrence(t, 'todo', 'done', statuses)).toBeNull()
  })

  it('returns null when recurrence is not set', () => {
    const t = task({ id: 'a', start: '2026-01-01' })
    expect(maybeGenerateNextOccurrence(t, 'todo', 'done', statuses)).toBeNull()
  })

  it('returns null when old status was terminal (idempotency)', () => {
    const t = task({ id: 'a', start: '2026-01-01', recurrence: rec })
    expect(maybeGenerateNextOccurrence(t, 'done', 'done', statuses)).toBeNull()
  })

  it('returns null for non-terminal new status', () => {
    const t = task({ id: 'a', start: '2026-01-01', recurrence: rec })
    expect(maybeGenerateNextOccurrence(t, 'todo', 'in-progress', statuses)).toBeNull()
  })

  it('returns null when task has no dates', () => {
    const t = task({ id: 'a', start: '', due: '', recurrence: rec })
    expect(maybeGenerateNextOccurrence(t, 'todo', 'done', statuses)).toBeNull()
  })

  it('works for milestone (due only)', () => {
    const t = task({ id: 'a', type: 'milestone', start: '', due: '2026-03-15', recurrence: rec })
    const next = maybeGenerateNextOccurrence(t, 'todo', 'done', statuses)

    expect(next).not.toBeNull()
    expect(next!.start).toBe('')
    expect(next!.due).toBe('2026-03-22')
    expect(next!.type).toBe('milestone')
  })
})
