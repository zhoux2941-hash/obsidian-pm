import type { Task, Recurrence, StatusConfig } from '../types'
import { makeId } from '../types'
import { parsePlainDate, Temporal } from '../dates'
import { isTerminalStatus, getDefaultStatusId } from '../utils'

export interface NextDates {
  start: string // YYYY-MM-DD or empty string
  due: string // YYYY-MM-DD or empty string
}

/**
 * Build a Temporal.DurationLike from a Recurrence config.
 */
function buildDuration(recurrence: Recurrence): Temporal.DurationLike {
  switch (recurrence.interval) {
    case 'daily':
      return { days: recurrence.every }
    case 'weekly':
      return { weeks: recurrence.every }
    case 'monthly':
      return { months: recurrence.every }
    case 'yearly':
      return { years: recurrence.every }
  }
}

/**
 * Shift start/due forward by the recurrence interval.
 * Returns null when the task has no start AND no due date.
 */
export function computeNextDates(task: Task, recurrence: Recurrence): NextDates | null {
  const dur = buildDuration(recurrence)
  const hasStart = !!task.start
  const hasDue = !!task.due
  if (!hasStart && !hasDue) return null

  const startDate = hasStart ? parsePlainDate(task.start) : null
  const dueDate = hasDue ? parsePlainDate(task.due) : null

  return {
    start: startDate ? startDate.add(dur).toString() : '',
    due: dueDate ? dueDate.add(dur).toString() : ''
  }
}

/**
 * Guard: should we generate the next occurrence?
 *
 * Returns true only when ALL of:
 *  - task has a recurrence config
 *  - oldStatus is defined and NOT terminal (idempotency: re-saving a done task won't re-trigger)
 *  - newStatus IS terminal
 *  - task has at least one date (start or due) to shift
 */
export function shouldGenerateNextOccurrence(
  task: Task,
  oldStatus: string | undefined,
  newStatus: string,
  statuses: StatusConfig[]
): boolean {
  if (!task.recurrence) return false
  if (oldStatus === undefined) return false
  if (isTerminalStatus(oldStatus, statuses)) return false
  if (!isTerminalStatus(newStatus, statuses)) return false
  if (!task.start && !task.due) return false
  return true
}

/**
 * Check whether the computed next dates exceed the recurrence endDate.
 * Only strictly-after is blocked; equal to endDate is allowed.
 * Returns false when no endDate is set.
 */
export function exceedsEndDate(nextDates: NextDates, recurrence: Recurrence): boolean {
  if (!recurrence.endDate) return false
  const end = parsePlainDate(recurrence.endDate)
  if (!end) return false

  // Prefer start for comparison; fall back to due
  const checkDate = nextDates.start || nextDates.due
  if (!checkDate) return false
  const next = parsePlainDate(checkDate)
  if (!next) return false

  return Temporal.PlainDate.compare(next, end) > 0
}

/**
 * Build the next occurrence task.
 *
 * Inherits: title, description, type, priority, assignees, tags,
 *           customFields, recurrence, timeEstimate, collapsed
 *
 * Resets:   id, status, progress, start/due, timeLogs, filePath,
 *           subtasks, dependencies, createdAt/updatedAt, archived
 */
export function createNextOccurrence(
  task: Task,
  nextDates: NextDates,
  defaultStatusId: string
): Task {
  const now = new Date().toISOString()
  return {
    id: makeId(),
    title: task.title,
    description: task.description,
    type: task.type,
    status: defaultStatusId,
    priority: task.priority,
    start: nextDates.start,
    due: nextDates.due,
    progress: 0,
    assignees: [...task.assignees],
    tags: [...task.tags],
    subtasks: [],
    dependencies: [],
    recurrence: task.recurrence ? { ...task.recurrence } : undefined,
    timeEstimate: task.timeEstimate,
    timeLogs: undefined,
    customFields: { ...task.customFields },
    collapsed: task.collapsed,
    createdAt: now,
    updatedAt: now
    // filePath, archived intentionally omitted (undefined)
  }
}

/**
 * Orchestrator: returns a new Task for the next occurrence, or null.
 *
 * Pipeline:
 * 1. shouldGenerateNextOccurrence → false? return null
 * 2. computeNextDates → null? return null
 * 3. exceedsEndDate → true? return null
 * 4. createNextOccurrence → return the new Task
 */
export function maybeGenerateNextOccurrence(
  task: Task,
  oldStatus: string | undefined,
  newStatus: string,
  statuses: StatusConfig[]
): Task | null {
  if (!shouldGenerateNextOccurrence(task, oldStatus, newStatus, statuses)) return null

  const recurrence = task.recurrence
  if (!recurrence) return null

  const nextDates = computeNextDates(task, recurrence)
  if (!nextDates) return null

  if (exceedsEndDate(nextDates, recurrence)) return null

  const defaultStatusId = getDefaultStatusId(statuses)
  return createNextOccurrence(task, nextDates, defaultStatusId)
}
