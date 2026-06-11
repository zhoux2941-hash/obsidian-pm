import { describe, expect, it } from 'vitest'
import { aggregateWorkload, isTaskBlocked } from './WorkloadAggregator'
import { makeTask, DEFAULT_STATUSES, type Task } from '../types'

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask(overrides)
}

describe('isTaskBlocked', () => {
  it('returns true when status is "blocked"', () => {
    expect(isTaskBlocked(task({ id: '1', status: 'blocked' }))).toBe(true)
  })

  it('returns false for non-blocked statuses', () => {
    expect(isTaskBlocked(task({ id: '1', status: 'in-progress' }))).toBe(false)
    expect(isTaskBlocked(task({ id: '1', status: 'todo' }))).toBe(false)
    expect(isTaskBlocked(task({ id: '1', status: 'done' }))).toBe(false)
  })
})

describe('aggregateWorkload', () => {
  it('returns empty array for empty task list', () => {
    expect(aggregateWorkload([], DEFAULT_STATUSES)).toEqual([])
  })

  it('aggregates a single task with one assignee', () => {
    const tasks = [
      task({
        id: '1',
        assignees: ['Alice'],
        timeEstimate: 10,
        timeLogs: [{ date: '2025-01-01', hours: 3, note: '' }]
      })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result).toHaveLength(1)
    expect(result[0].assignee).toBe('Alice')
    expect(result[0].estimateHours).toBe(10)
    expect(result[0].loggedHours).toBe(3)
    expect(result[0].remainingHours).toBe(7)
    expect(result[0].tasks).toHaveLength(1)
  })

  it('groups tasks by assignee and sums hours', () => {
    const tasks = [
      task({ id: '1', assignees: ['Alice'], timeEstimate: 8, timeLogs: [{ date: '2025-01-01', hours: 2, note: '' }] }),
      task({ id: '2', assignees: ['Alice'], timeEstimate: 4, timeLogs: [{ date: '2025-01-02', hours: 1, note: '' }] })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result).toHaveLength(1)
    expect(result[0].estimateHours).toBe(12)
    expect(result[0].loggedHours).toBe(3)
    expect(result[0].remainingHours).toBe(9)
    expect(result[0].tasks).toHaveLength(2)
  })

  it('splits estimate and logged hours equally for multi-assignee tasks', () => {
    const tasks = [
      task({
        id: '1',
        assignees: ['Alice', 'Bob'],
        timeEstimate: 10,
        timeLogs: [{ date: '2025-01-01', hours: 4, note: '' }]
      })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result).toHaveLength(2)

    const alice = result.find((r) => r.assignee === 'Alice')!
    const bob = result.find((r) => r.assignee === 'Bob')!
    expect(alice.estimateHours).toBe(5)
    expect(alice.loggedHours).toBe(2)
    expect(alice.remainingHours).toBe(3)
    expect(bob.estimateHours).toBe(5)
    expect(bob.loggedHours).toBe(2)
    expect(bob.remainingHours).toBe(3)
  })

  it('does NOT split overdue and blocked counts', () => {
    const tasks = [
      task({
        id: '1',
        assignees: ['Alice', 'Bob'],
        due: '2020-01-01',
        status: 'todo'
      })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    const alice = result.find((r) => r.assignee === 'Alice')!
    const bob = result.find((r) => r.assignee === 'Bob')!
    expect(alice.overdueCount).toBe(1)
    expect(bob.overdueCount).toBe(1)
  })

  it('does NOT split blocked counts across assignees', () => {
    const tasks = [
      task({
        id: '1',
        assignees: ['Alice', 'Bob'],
        status: 'blocked'
      })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    const alice = result.find((r) => r.assignee === 'Alice')!
    const bob = result.find((r) => r.assignee === 'Bob')!
    expect(alice.blockedCount).toBe(1)
    expect(bob.blockedCount).toBe(1)
  })

  it('places unassigned tasks in the empty-string bucket', () => {
    const tasks = [task({ id: '1', assignees: [], timeEstimate: 5 })]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result).toHaveLength(1)
    expect(result[0].assignee).toBe('')
    expect(result[0].estimateHours).toBe(5)
  })

  it('puts unassigned bucket last in sort order', () => {
    const tasks = [
      task({ id: '1', assignees: [] }),
      task({ id: '2', assignees: ['Alice'] })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result).toHaveLength(2)
    expect(result[0].assignee).toBe('Alice')
    expect(result[1].assignee).toBe('')
  })

  it('sorts assignees alphabetically', () => {
    const tasks = [
      task({ id: '1', assignees: ['Charlie'] }),
      task({ id: '2', assignees: ['Alice'] }),
      task({ id: '3', assignees: ['Bob'] })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result.map((r) => r.assignee)).toEqual(['Alice', 'Bob', 'Charlie'])
  })

  it('clamps remainingHours to zero when logged exceeds estimate', () => {
    const tasks = [
      task({
        id: '1',
        assignees: ['Alice'],
        timeEstimate: 5,
        timeLogs: [{ date: '2025-01-01', hours: 8, note: '' }]
      })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result[0].remainingHours).toBe(0)
  })

  it('handles tasks with no timeEstimate', () => {
    const tasks = [task({ id: '1', assignees: ['Alice'], timeEstimate: undefined })]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result[0].estimateHours).toBe(0)
    expect(result[0].remainingHours).toBe(0)
  })

  it('handles tasks with no timeLogs', () => {
    const tasks = [task({ id: '1', assignees: ['Alice'], timeEstimate: 10, timeLogs: undefined })]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result[0].loggedHours).toBe(0)
    expect(result[0].remainingHours).toBe(10)
  })

  it('includes subtasks in aggregation', () => {
    const child = task({ id: 'c1', assignees: ['Bob'], timeEstimate: 6 })
    const parent = task({ id: 'p1', assignees: ['Alice'], timeEstimate: 4, subtasks: [child] })
    const result = aggregateWorkload([parent], DEFAULT_STATUSES)

    const alice = result.find((r) => r.assignee === 'Alice')!
    const bob = result.find((r) => r.assignee === 'Bob')!
    expect(alice.estimateHours).toBe(4)
    expect(bob.estimateHours).toBe(6)
  })

  it('counts overdue tasks correctly', () => {
    const tasks = [
      task({ id: '1', assignees: ['Alice'], due: '2020-01-01', status: 'todo' })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result[0].overdueCount).toBe(1)
  })

  it('does not count completed tasks as overdue', () => {
    const tasks = [
      task({ id: '1', assignees: ['Alice'], due: '2020-01-01', status: 'done' })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result[0].overdueCount).toBe(0)
  })

  it('counts blocked tasks correctly', () => {
    const tasks = [
      task({ id: '1', assignees: ['Alice'], status: 'blocked' })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    expect(result[0].blockedCount).toBe(1)
  })

  it('task reference appears in each assignee tasks array for multi-assignee', () => {
    const shared = task({ id: '1', assignees: ['Alice', 'Bob'] })
    const result = aggregateWorkload([shared], DEFAULT_STATUSES)
    const alice = result.find((r) => r.assignee === 'Alice')!
    const bob = result.find((r) => r.assignee === 'Bob')!
    expect(alice.tasks[0]).toBe(shared)
    expect(bob.tasks[0]).toBe(shared)
  })

  it('splits correctly with three assignees', () => {
    const tasks = [
      task({
        id: '1',
        assignees: ['Alice', 'Bob', 'Charlie'],
        timeEstimate: 12,
        timeLogs: [{ date: '2025-01-01', hours: 6, note: '' }]
      })
    ]
    const result = aggregateWorkload(tasks, DEFAULT_STATUSES)
    for (const entry of result) {
      expect(entry.estimateHours).toBe(4)
      expect(entry.loggedHours).toBe(2)
      expect(entry.remainingHours).toBe(2)
    }
  })
})
