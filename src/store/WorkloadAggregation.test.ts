import { describe, expect, it } from 'vitest'
import { aggregateWorkload, collectWorkloadTasks, computeWorkload, UNASSIGNED_BUCKET } from './WorkloadAggregation'
import { DEFAULT_STATUSES, makeDefaultFilter, makeTask, type Task } from '../types'

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask(overrides)
}

describe('aggregateWorkload', () => {
  it('aggregates estimate / logged / remaining for a single-assignee task', () => {
    const tasks = [
      task({ id: 'a', assignees: ['Alice'], timeEstimate: 10, timeLogs: [{ date: '2026-01-01', hours: 3, note: '' }] })
    ]
    const wl = aggregateWorkload(tasks, DEFAULT_STATUSES)
    const alice = wl.get('Alice')!
    expect(alice).toBeDefined()
    expect(alice.estimate).toBe(10)
    expect(alice.logged).toBe(3)
    expect(alice.remaining).toBe(7)
    expect(alice.tasks).toHaveLength(1)
  })

  it('splits hours pro-rata across multiple assignees (no double-counting)', () => {
    const tasks = [
      task({
        id: 'a',
        assignees: ['Alice', 'Bob'],
        timeEstimate: 8,
        timeLogs: [{ date: '2026-01-01', hours: 4, note: '' }]
      })
    ]
    const wl = aggregateWorkload(tasks, DEFAULT_STATUSES)
    const alice = wl.get('Alice')!
    const bob = wl.get('Bob')!
    // Each gets half
    expect(alice.estimate).toBe(4)
    expect(alice.logged).toBe(2)
    expect(alice.remaining).toBe(2)
    expect(bob.estimate).toBe(4)
    expect(bob.logged).toBe(2)
    expect(bob.remaining).toBe(2)
    // Sum across assignees equals original (no double-counting)
    expect(alice.estimate + bob.estimate).toBe(8)
    expect(alice.logged + bob.logged).toBe(4)
  })

  it('handles three assignees with correct 1/3 split', () => {
    const tasks = [task({ id: 'a', assignees: ['A', 'B', 'C'], timeEstimate: 9 })]
    const wl = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(wl.get('A')!.estimate).toBeCloseTo(3)
    expect(wl.get('B')!.estimate).toBeCloseTo(3)
    expect(wl.get('C')!.estimate).toBeCloseTo(3)
    // Sum is exact
    expect(wl.get('A')!.estimate + wl.get('B')!.estimate + wl.get('C')!.estimate).toBeCloseTo(9)
  })

  it('puts unassigned tasks into the UNASSIGNED_BUCKET', () => {
    const tasks = [task({ id: 'a', assignees: [], timeEstimate: 5 })]
    const wl = aggregateWorkload(tasks, DEFAULT_STATUSES)
    const bucket = wl.get(UNASSIGNED_BUCKET)!
    expect(bucket).toBeDefined()
    expect(bucket.estimate).toBe(5)
    expect(bucket.tasks).toHaveLength(1)
  })

  it('counts overdue tasks pro-rata', () => {
    // A task due in the past, not in a terminal status, assigned to 2 people
    const tasks = [task({ id: 'a', assignees: ['Alice', 'Bob'], due: '2020-01-01', status: 'todo' })]
    const wl = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(wl.get('Alice')!.overdue).toBe(0.5)
    expect(wl.get('Bob')!.overdue).toBe(0.5)
    // Total overdue across assignees = 1 (not 2)
    expect(wl.get('Alice')!.overdue + wl.get('Bob')!.overdue).toBe(1)
  })

  it('does not count terminal-status tasks as overdue', () => {
    const tasks = [task({ id: 'a', assignees: ['Alice'], due: '2020-01-01', status: 'done' })]
    const wl = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(wl.get('Alice')!.overdue).toBe(0)
  })

  it('counts blocked status tasks pro-rata', () => {
    const tasks = [
      task({ id: 'a', assignees: ['Alice'], status: 'blocked' }),
      task({ id: 'b', assignees: ['Alice', 'Bob'], status: 'blocked' })
    ]
    const wl = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(wl.get('Alice')!.blocked).toBe(1.5) // 1 + 0.5
    expect(wl.get('Bob')!.blocked).toBe(0.5)
  })

  it('aggregates multiple tasks for the same assignee', () => {
    const tasks = [
      task({ id: 'a', assignees: ['Alice'], timeEstimate: 4 }),
      task({ id: 'b', assignees: ['Alice'], timeEstimate: 6, timeLogs: [{ date: '2026-01-01', hours: 2, note: '' }] }),
      task({ id: 'c', assignees: ['Alice', 'Bob'], timeEstimate: 10 })
    ]
    const wl = aggregateWorkload(tasks, DEFAULT_STATUSES)
    const alice = wl.get('Alice')!
    // 4 + 6 + 5 (half of 10)
    expect(alice.estimate).toBe(15)
    expect(alice.logged).toBe(2)
    expect(alice.remaining).toBe(13)
    expect(alice.tasks).toHaveLength(3)
  })

  it('returns full task objects in the task list (not split)', () => {
    const t = task({ id: 'a', assignees: ['Alice', 'Bob'], title: 'Shared task' })
    const wl = aggregateWorkload([t], DEFAULT_STATUSES)
    expect(wl.get('Alice')!.tasks[0].title).toBe('Shared task')
    expect(wl.get('Bob')!.tasks[0].title).toBe('Shared task')
    expect(wl.get('Alice')!.tasks[0]).toBe(wl.get('Bob')!.tasks[0]) // same reference
  })

  it('treats missing timeEstimate as 0', () => {
    const tasks = [task({ id: 'a', assignees: ['Alice'] })]
    const wl = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(wl.get('Alice')!.estimate).toBe(0)
    expect(wl.get('Alice')!.remaining).toBe(0)
  })

  it('allows negative remaining when logged exceeds estimate', () => {
    const tasks = [
      task({
        id: 'a',
        assignees: ['Alice'],
        timeEstimate: 2,
        timeLogs: [{ date: '2026-01-01', hours: 5, note: '' }]
      })
    ]
    const wl = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(wl.get('Alice')!.remaining).toBe(-3)
  })

  it('returns an empty map for no tasks', () => {
    const wl = aggregateWorkload([], DEFAULT_STATUSES)
    expect(wl.size).toBe(0)
  })
})

describe('collectWorkloadTasks', () => {
  it('flattens and filters tasks', () => {
    const tasks = [
      task({ id: 'a', status: 'todo', subtasks: [task({ id: 'a1', status: 'done' })] }),
      task({ id: 'b', status: 'done' })
    ]
    const out = collectWorkloadTasks(tasks, { ...makeDefaultFilter(), statuses: ['todo'] }, DEFAULT_STATUSES)
    expect(out.map((t) => t.id)).toEqual(['a'])
  })

  it('includes subtasks when they match the filter', () => {
    const tasks = [
      task({ id: 'a', status: 'todo', subtasks: [task({ id: 'a1', status: 'todo' })] })
    ]
    const out = collectWorkloadTasks(tasks, { ...makeDefaultFilter(), statuses: ['todo'] }, DEFAULT_STATUSES)
    expect(out.map((t) => t.id)).toEqual(['a', 'a1'])
  })
})

describe('computeWorkload', () => {
  it('integrates filter + flatten + aggregate', () => {
    const tasks = [
      task({ id: 'a', assignees: ['Alice'], status: 'todo', timeEstimate: 8 }),
      task({ id: 'b', assignees: ['Bob'], status: 'done', timeEstimate: 4 }) // done is terminal
    ]
    const filter = { ...makeDefaultFilter(), statuses: ['todo'] }
    const wl = computeWorkload(tasks, filter, DEFAULT_STATUSES)
    expect(wl.has('Alice')).toBe(true)
    expect(wl.has('Bob')).toBe(false) // filtered out
    expect(wl.get('Alice')!.estimate).toBe(8)
  })

  it('handles multi-assignee task where one assignee is filtered out by assignee filter', () => {
    // assignee filter is OR-matched, so the task still passes if ANY assignee matches
    const tasks = [
      task({ id: 'a', assignees: ['Alice', 'Bob'], timeEstimate: 6 })
    ]
    const filter = { ...makeDefaultFilter(), assignees: ['Alice'] }
    const wl = computeWorkload(tasks, filter, DEFAULT_STATUSES)
    // Task passes filter (Alice matches), so both assignees get their share
    expect(wl.get('Alice')!.estimate).toBe(3)
    expect(wl.get('Bob')!.estimate).toBe(3)
  })
})
