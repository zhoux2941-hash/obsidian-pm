import { describe, expect, it } from 'vitest'
import { makeTask, DEFAULT_STATUSES, type Task } from '../types'
import {
  computeNextDates,
  buildNextOccurrence,
  shouldSpawnRecurrence,
  spawnNextOccurrence
} from './RecurrenceOps'

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask(overrides)
}

const statuses = DEFAULT_STATUSES

describe('computeNextDates', () => {
  it('returns null when task has no recurrence', () => {
    const t = task({ id: 'a', due: '2026-03-01' })
    expect(computeNextDates(t)).toBeNull()
  })

  it('shifts due date daily', () => {
    const t = task({ id: 'a', start: '', due: '2026-03-01', recurrence: { interval: 'daily', every: 1 } })
    expect(computeNextDates(t)).toEqual({ start: '', due: '2026-03-02' })
  })

  it('shifts due date daily by every=3', () => {
    const t = task({ id: 'a', start: '', due: '2026-03-01', recurrence: { interval: 'daily', every: 3 } })
    expect(computeNextDates(t)).toEqual({ start: '', due: '2026-03-04' })
  })

  it('shifts due date weekly', () => {
    const t = task({ id: 'a', start: '', due: '2026-03-01', recurrence: { interval: 'weekly', every: 2 } })
    expect(computeNextDates(t)).toEqual({ start: '', due: '2026-03-15' })
  })

  it('shifts due date monthly', () => {
    const t = task({ id: 'a', start: '', due: '2026-01-31', recurrence: { interval: 'monthly', every: 1 } })
    expect(computeNextDates(t)).toEqual({ start: '', due: '2026-02-28' })
  })

  it('shifts due date yearly', () => {
    const t = task({ id: 'a', start: '', due: '2026-03-01', recurrence: { interval: 'yearly', every: 1 } })
    expect(computeNextDates(t)).toEqual({ start: '', due: '2027-03-01' })
  })

  it('shifts both start and due independently', () => {
    const t = task({
      id: 'a',
      start: '2026-03-01',
      due: '2026-03-05',
      recurrence: { interval: 'weekly', every: 1 }
    })
    expect(computeNextDates(t)).toEqual({ start: '2026-03-08', due: '2026-03-12' })
  })

  it('shifts only start when due is empty', () => {
    const t = task({ id: 'a', start: '2026-03-01', due: '', recurrence: { interval: 'daily', every: 1 } })
    expect(computeNextDates(t)).toEqual({ start: '2026-03-02', due: '' })
  })

  it('uses today when neither start nor due is set', () => {
    const t = task({ id: 'a', start: '', due: '', recurrence: { interval: 'daily', every: 1 } })
    const result = computeNextDates(t)
    expect(result).not.toBeNull()
    expect(result!.start).toBeTruthy()
    expect(result!.due).toBe('')
  })

  it('returns null when next date exceeds endDate', () => {
    const t = task({
      id: 'a',
      start: '',
      due: '2026-03-01',
      recurrence: { interval: 'weekly', every: 1, endDate: '2026-03-05' }
    })
    expect(computeNextDates(t)).toBeNull()
  })

  it('returns valid dates when next date equals endDate', () => {
    const t = task({
      id: 'a',
      start: '',
      due: '2026-03-01',
      recurrence: { interval: 'weekly', every: 1, endDate: '2026-03-08' }
    })
    expect(computeNextDates(t)).toEqual({ start: '', due: '2026-03-08' })
  })

  it('returns valid dates when no endDate is set', () => {
    const t = task({
      id: 'a',
      start: '',
      due: '2026-03-01',
      recurrence: { interval: 'daily', every: 1 }
    })
    expect(computeNextDates(t)).toEqual({ start: '', due: '2026-03-02' })
  })
})

describe('buildNextOccurrence', () => {
  const source = task({
    id: 'src',
    title: 'Weekly report',
    description: 'Write the report',
    type: 'task',
    priority: 'high',
    start: '2026-03-01',
    due: '2026-03-05',
    progress: 75,
    assignees: ['alice'],
    tags: ['weekly'],
    dependencies: ['dep1'],
    recurrence: { interval: 'weekly', every: 1 },
    timeEstimate: 4,
    timeLogs: [{ date: '2026-03-01', hours: 2, note: 'draft' }],
    customFields: { region: 'APAC' }
  })
  source.filePath = 'Projects/Demo_tasks/weekly-report.md'
  source.subtasks = [task({ id: 'sub1', title: 'Step 1' })]

  const next = buildNextOccurrence(source, { start: '2026-03-08', due: '2026-03-12' })

  it('generates a new id', () => {
    expect(next.id).not.toBe(source.id)
    expect(next.id).toBeTruthy()
  })

  it('copies title, description, type, priority', () => {
    expect(next.title).toBe('Weekly report')
    expect(next.description).toBe('Write the report')
    expect(next.type).toBe('task')
    expect(next.priority).toBe('high')
  })

  it('uses shifted dates', () => {
    expect(next.start).toBe('2026-03-08')
    expect(next.due).toBe('2026-03-12')
  })

  it('resets status to todo', () => {
    expect(next.status).toBe('todo')
  })

  it('resets progress to 0', () => {
    expect(next.progress).toBe(0)
  })

  it('does not carry timeLogs', () => {
    expect(next.timeLogs).toBeUndefined()
  })

  it('does not carry filePath', () => {
    expect(next.filePath).toBeUndefined()
  })

  it('has empty subtasks', () => {
    expect(next.subtasks).toEqual([])
  })

  it('copies assignees by value', () => {
    expect(next.assignees).toEqual(['alice'])
    expect(next.assignees).not.toBe(source.assignees)
  })

  it('copies tags by value', () => {
    expect(next.tags).toEqual(['weekly'])
    expect(next.tags).not.toBe(source.tags)
  })

  it('copies dependencies by value', () => {
    expect(next.dependencies).toEqual(['dep1'])
    expect(next.dependencies).not.toBe(source.dependencies)
  })

  it('copies recurrence by value', () => {
    expect(next.recurrence).toEqual({ interval: 'weekly', every: 1 })
    expect(next.recurrence).not.toBe(source.recurrence)
  })

  it('copies timeEstimate', () => {
    expect(next.timeEstimate).toBe(4)
  })

  it('copies customFields by value', () => {
    expect(next.customFields).toEqual({ region: 'APAC' })
    expect(next.customFields).not.toBe(source.customFields)
  })
})

describe('shouldSpawnRecurrence', () => {
  const recurring = task({
    id: 'r',
    recurrence: { interval: 'weekly', every: 1 }
  })
  const plain = task({ id: 'p' })

  it('returns true: non-terminal → terminal with recurrence', () => {
    expect(shouldSpawnRecurrence('todo', 'done', recurring, statuses)).toBe(true)
  })

  it('returns true: non-terminal → cancelled with recurrence', () => {
    expect(shouldSpawnRecurrence('in-progress', 'cancelled', recurring, statuses)).toBe(true)
  })

  it('returns false: no recurrence', () => {
    expect(shouldSpawnRecurrence('todo', 'done', plain, statuses)).toBe(false)
  })

  it('returns false: terminal → terminal (double-spawn prevention)', () => {
    expect(shouldSpawnRecurrence('done', 'cancelled', recurring, statuses)).toBe(false)
  })

  it('returns false: non-terminal → non-terminal', () => {
    expect(shouldSpawnRecurrence('todo', 'in-progress', recurring, statuses)).toBe(false)
  })

  it('returns false: terminal → non-terminal (reopen)', () => {
    expect(shouldSpawnRecurrence('done', 'todo', recurring, statuses)).toBe(false)
  })
})

describe('spawnNextOccurrence', () => {
  it('inserts new task at top level for a root task', () => {
    const root = task({
      id: 'r1',
      due: '2026-03-01',
      recurrence: { interval: 'weekly', every: 1 }
    })
    const tasks = [root]
    const spawned = spawnNextOccurrence(tasks, root, statuses)
    expect(spawned).not.toBeNull()
    expect(tasks).toHaveLength(2)
    expect(tasks[1].due).toBe('2026-03-08')
    expect(tasks[1].id).not.toBe(root.id)
  })

  it('inserts new task under same parent for a subtask', () => {
    const sub = task({
      id: 's1',
      due: '2026-03-01',
      recurrence: { interval: 'daily', every: 1 }
    })
    const parent = task({ id: 'p1', subtasks: [sub] })
    const tasks = [parent]
    const spawned = spawnNextOccurrence(tasks, sub, statuses)
    expect(spawned).not.toBeNull()
    expect(parent.subtasks).toHaveLength(2)
    expect(parent.subtasks[1].due).toBe('2026-03-02')
  })

  it('returns null and does not insert when past endDate', () => {
    const root = task({
      id: 'r2',
      due: '2026-03-01',
      recurrence: { interval: 'weekly', every: 1, endDate: '2026-03-05' }
    })
    const tasks = [root]
    const spawned = spawnNextOccurrence(tasks, root, statuses)
    expect(spawned).toBeNull()
    expect(tasks).toHaveLength(1)
  })

  it('works for milestones (no start date)', () => {
    const ms = task({
      id: 'm1',
      type: 'milestone',
      start: '',
      due: '2026-06-01',
      recurrence: { interval: 'monthly', every: 1 }
    })
    const tasks = [ms]
    const spawned = spawnNextOccurrence(tasks, ms, statuses)
    expect(spawned).not.toBeNull()
    expect(tasks[1].type).toBe('milestone')
    expect(tasks[1].due).toBe('2026-07-01')
    expect(tasks[1].start).toBe('')
  })
})
