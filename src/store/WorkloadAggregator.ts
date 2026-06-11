import type { Task, StatusConfig } from '../types'
import { flattenTasks, totalLoggedHours } from './TaskTreeOps'
import { isTaskOverdue } from '../utils'

export interface AssigneeWorkload {
  assignee: string
  estimateHours: number
  loggedHours: number
  remainingHours: number
  overdueCount: number
  blockedCount: number
  tasks: Task[]
}

export function isTaskBlocked(task: Task): boolean {
  return task.status === 'blocked'
}

export function aggregateWorkload(tasks: Task[], statuses: StatusConfig[]): AssigneeWorkload[] {
  const map = new Map<
    string,
    { estimateHours: number; loggedHours: number; overdueCount: number; blockedCount: number; tasks: Task[] }
  >()

  const flat = flattenTasks(tasks)

  for (const { task } of flat) {
    const assignees = task.assignees.length > 0 ? task.assignees : ['']
    const splitCount = assignees.length
    const splitEstimate = (task.timeEstimate ?? 0) / splitCount
    const splitLogged = totalLoggedHours(task) / splitCount
    const overdue = isTaskOverdue(task, statuses) ? 1 : 0
    const blocked = isTaskBlocked(task) ? 1 : 0

    for (const assignee of assignees) {
      let entry = map.get(assignee)
      if (!entry) {
        entry = { estimateHours: 0, loggedHours: 0, overdueCount: 0, blockedCount: 0, tasks: [] }
        map.set(assignee, entry)
      }
      entry.estimateHours += splitEstimate
      entry.loggedHours += splitLogged
      entry.overdueCount += overdue
      entry.blockedCount += blocked
      entry.tasks.push(task)
    }
  }

  const result: AssigneeWorkload[] = []
  for (const [assignee, data] of map) {
    result.push({
      assignee,
      estimateHours: data.estimateHours,
      loggedHours: data.loggedHours,
      remainingHours: Math.max(0, data.estimateHours - data.loggedHours),
      overdueCount: data.overdueCount,
      blockedCount: data.blockedCount,
      tasks: data.tasks
    })
  }

  result.sort((a, b) => {
    if (a.assignee === '' && b.assignee !== '') return 1
    if (a.assignee !== '' && b.assignee === '') return -1
    return a.assignee.localeCompare(b.assignee)
  })

  return result
}
