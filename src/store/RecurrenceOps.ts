import type { Task, Recurrence, StatusConfig } from '../types'
import { makeTask } from '../types'
import { parsePlainDate, today } from '../dates'
import { isTerminalStatus } from '../utils'
import { flattenTasks, addTaskToTree } from './TaskTreeOps'

/**
 * Shift a YYYY-MM-DD string forward by the recurrence interval.
 * Returns the new date as a YYYY-MM-DD string.
 */
function shiftDate(dateStr: string, recurrence: Recurrence): string {
  const date = parsePlainDate(dateStr)
  if (!date) return ''
  const n = recurrence.every
  switch (recurrence.interval) {
    case 'daily':
      return date.add({ days: n }).toString()
    case 'weekly':
      return date.add({ weeks: n }).toString()
    case 'monthly':
      return date.add({ months: n }).toString()
    case 'yearly':
      return date.add({ years: n }).toString()
  }
}

/**
 * Compute the next start/due pair for a recurring task.
 * Returns null when the next occurrence would fall after endDate.
 */
export function computeNextDates(task: Task): { start: string; due: string } | null {
  const rec = task.recurrence
  if (!rec) return null

  let nextStart = ''
  let nextDue = ''

  if (task.start && task.due) {
    nextStart = shiftDate(task.start, rec)
    nextDue = shiftDate(task.due, rec)
  } else if (task.due) {
    nextDue = shiftDate(task.due, rec)
  } else if (task.start) {
    nextStart = shiftDate(task.start, rec)
  } else {
    nextStart = today().toString()
  }

  // Check endDate against the anchor (due if available, otherwise start)
  const anchor = nextDue || nextStart
  if (rec.endDate && anchor) {
    const anchorDate = parsePlainDate(anchor)
    const endDate = parsePlainDate(rec.endDate)
    if (anchorDate && endDate && anchorDate.toString() > endDate.toString()) {
      return null
    }
  }

  return { start: nextStart, due: nextDue }
}

/**
 * Build the next occurrence task from a completed recurring task.
 * Inherits identity/config fields; resets progress, timeLogs, filePath, subtasks.
 */
export function buildNextOccurrence(task: Task, nextDates: { start: string; due: string }): Task {
  return makeTask({
    title: task.title,
    description: task.description,
    type: task.type,
    priority: task.priority,
    start: nextDates.start,
    due: nextDates.due,
    assignees: [...task.assignees],
    tags: [...task.tags],
    dependencies: [...task.dependencies],
    recurrence: task.recurrence ? { ...task.recurrence } : undefined,
    timeEstimate: task.timeEstimate,
    customFields: { ...task.customFields }
  })
}

/**
 * Guard: should we spawn a next occurrence for this status transition?
 * True only when transitioning from a non-terminal to a terminal status
 * on a task that has a recurrence defined.
 */
export function shouldSpawnRecurrence(
  oldStatus: string,
  newStatus: string,
  task: Task,
  statuses: StatusConfig[]
): boolean {
  if (!task.recurrence) return false
  if (isTerminalStatus(oldStatus, statuses)) return false
  return isTerminalStatus(newStatus, statuses)
}

/**
 * Top-level orchestrator: compute next dates, build the task, and insert
 * it as a sibling in the tree. Returns the new task or null if past endDate.
 */
export function spawnNextOccurrence(tasks: Task[], task: Task, statuses: StatusConfig[]): Task | null {
  const nextDates = computeNextDates(task)
  if (!nextDates) return null

  const nextTask = buildNextOccurrence(task, nextDates)

  const parentId = flattenTasks(tasks).find((f) => f.task.id === task.id)?.parentId ?? null
  addTaskToTree(tasks, nextTask, parentId)

  return nextTask
}
