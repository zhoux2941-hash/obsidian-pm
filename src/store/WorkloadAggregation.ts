import type { Task, StatusConfig, FilterState } from '../types'
import { flattenTasks } from './TaskTreeOps'
import { matchesFilter } from './TaskFilter'
import { isTaskOverdue, isTerminalStatus } from '../utils'
import { totalLoggedHours } from './TaskTreeOps'

export interface AssigneeWorkload {
  assignee: string
  /** Sum of pro-rata timeEstimate across all assigned tasks (hours) */
  estimate: number
  /** Sum of pro-rata logged hours across all assigned tasks */
  logged: number
  /** estimate - logged (can be negative if over-logged) */
  remaining: number
  /** Count of pro-rata overdue task contributions */
  overdue: number
  /** Count of pro-rata blocked-status task contributions */
  blocked: number
  /** Full task list (not split — each assignee sees the whole task) */
  tasks: Task[]
}

/**
 * Allocation rules for multi-assignee tasks:
 *
 * 1. Each task's numeric contributions (estimate, logged, remaining, overdue
 *    count, blocked count) are divided equally among all N assignees, i.e.
 *    each assignee receives 1/N of the value.
 * 2. If a task has zero assignees it is placed under the bucket key
 *    `UNASSIGNED_BUCKET` ("(unassigned)").
 * 3. The task *list* is not split — the full task object appears in every
 *    assigned assignee's `tasks` array so the user can click through.
 * 4. Rounding is deferred to the display layer; aggregation keeps full
 *    floating-point precision.
 * 5. Overdue is defined as: due < today AND status is not terminal.
 *    Blocked is defined as: status === 'blocked' (matching DEFAULT_STATUSES).
 */

export const UNASSIGNED_BUCKET = '(unassigned)'

/**
 * Aggregate a flat list of tasks by assignee with stable pro-rata allocation.
 */
export function aggregateWorkload(
  tasks: Task[],
  statuses: StatusConfig[]
): Map<string, AssigneeWorkload> {
  const map = new Map<string, AssigneeWorkload>()

  function ensureBucket(name: string): AssigneeWorkload {
    let bucket = map.get(name)
    if (!bucket) {
      bucket = { assignee: name, estimate: 0, logged: 0, remaining: 0, overdue: 0, blocked: 0, tasks: [] }
      map.set(name, bucket)
    }
    return bucket
  }

  for (const task of tasks) {
    const assignees = task.assignees.length > 0 ? task.assignees : [UNASSIGNED_BUCKET]
    const share = 1 / assignees.length

    const est = task.timeEstimate ?? 0
    const logged = totalLoggedHours(task)
    const remaining = est - logged
    const overdue = isTaskOverdue(task, statuses) ? 1 : 0
    const blocked = task.status === 'blocked' ? 1 : 0

    for (const name of assignees) {
      const bucket = ensureBucket(name)
      bucket.estimate += est * share
      bucket.logged += logged * share
      bucket.remaining += remaining * share
      bucket.overdue += overdue * share
      bucket.blocked += blocked * share
      bucket.tasks.push(task)
    }
  }

  return map
}

/**
 * Collect filtered, flattened tasks for workload computation.
 * Uses the standard matchesFilter so saved-view filters apply.
 */
export function collectWorkloadTasks(
  projectTasks: Task[],
  filter: FilterState,
  statuses: StatusConfig[]
): Task[] {
  const flat = flattenTasks(projectTasks)
  return flat.filter(({ task }) => matchesFilter(task, filter, statuses)).map(({ task }) => task)
}

/**
 * Convenience: aggregate from project tasks + filter in one call.
 */
export function computeWorkload(
  projectTasks: Task[],
  filter: FilterState,
  statuses: StatusConfig[]
): Map<string, AssigneeWorkload> {
  return aggregateWorkload(collectWorkloadTasks(projectTasks, filter, statuses), statuses)
}
