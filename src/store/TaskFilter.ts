import type { Task, FilterState, DueDateFilter, StatusConfig, CustomFieldDef, CustomFieldFilterValue } from '../types'
import type { FlatTask } from './TaskTreeOps'
import { isTerminalStatus } from '../utils'
import { Temporal, today, parsePlainDate } from '../dates'

export function isFilterActive(filter: FilterState): boolean {
  return !!(
    filter.text ||
    filter.statuses.length ||
    filter.priorities.length ||
    filter.assignees.length ||
    filter.tags.length ||
    filter.dueDateFilter !== 'any' ||
    hasActiveCustomFieldFilter(filter)
  )
}

export function countActiveFilters(filter: FilterState): number {
  let count = 0
  if (filter.text) count++
  if (filter.statuses.length) count++
  if (filter.priorities.length) count++
  if (filter.assignees.length) count++
  if (filter.tags.length) count++
  if (filter.dueDateFilter !== 'any') count++
  if (filter.showArchived) count++
  count += countActiveCustomFieldFilters(filter)
  return count
}

export function matchesFilter(
  task: Task,
  filter: FilterState,
  statuses: StatusConfig[] = [],
  customFieldDefs: CustomFieldDef[] = []
): boolean {
  if (task.archived && !filter.showArchived) return false
  if (filter.text) {
    const q = filter.text.toLowerCase()
    if (
      !(
        task.title.toLowerCase().includes(q) ||
        task.status.includes(q) ||
        task.priority.includes(q) ||
        task.assignees.some((a) => a.toLowerCase().includes(q)) ||
        task.tags.some((t) => t.toLowerCase().includes(q))
      )
    ) {
      return false
    }
  }
  if (filter.statuses.length && !filter.statuses.includes(task.status)) return false
  if (filter.priorities.length && !filter.priorities.includes(task.priority)) return false
  if (filter.assignees.length && !task.assignees.some((a) => filter.assignees.includes(a))) return false
  if (filter.tags.length && !task.tags.some((t) => filter.tags.includes(t))) return false
  if (filter.dueDateFilter !== 'any' && !matchDueDateFilter(task, filter.dueDateFilter, statuses)) return false
  if (!matchesCustomFields(task, filter, customFieldDefs)) return false
  return true
}

export function applyTaskFilter(
  tasks: Task[],
  filter: FilterState,
  statuses: StatusConfig[] = [],
  customFieldDefs: CustomFieldDef[] = []
): Task[] {
  return tasks
    .filter((t) => matchesFilter(t, filter, statuses, customFieldDefs))
    .map((t) =>
      t.subtasks.length ? { ...t, subtasks: applyTaskFilter(t.subtasks, filter, statuses, customFieldDefs) } : t
    )
}

/**
 * Tree-shaped filter that lifts orphaned matching descendants to the slot of
 * their dropped ancestor. Used by the gantt view so a matching subtask doesn't
 * disappear when its parent doesn't match.
 */
export function applyTaskFilterPromote(
  tasks: Task[],
  filter: FilterState,
  statuses: StatusConfig[] = [],
  customFieldDefs: CustomFieldDef[] = []
): Task[] {
  const result: Task[] = []
  for (const t of tasks) {
    const filteredSubs = t.subtasks.length
      ? applyTaskFilterPromote(t.subtasks, filter, statuses, customFieldDefs)
      : []
    if (matchesFilter(t, filter, statuses, customFieldDefs)) {
      result.push({ ...t, subtasks: filteredSubs })
    } else {
      result.push(...filteredSubs)
    }
  }
  return result
}

export function applyTaskFilterFlat(
  flat: FlatTask[],
  filter: FilterState,
  statuses: StatusConfig[] = [],
  customFieldDefs: CustomFieldDef[] = []
): FlatTask[] {
  return flat.filter(({ task }) => matchesFilter(task, filter, statuses, customFieldDefs))
}

function matchDueDateFilter(task: Task, filter: DueDateFilter, statuses: StatusConfig[]): boolean {
  if (filter === 'no-date') return !task.due
  const due = parsePlainDate(task.due)
  if (!due) return false
  const now = today()

  switch (filter) {
    case 'overdue':
      return Temporal.PlainDate.compare(due, now) < 0 && !isTerminalStatus(task.status, statuses)
    case 'this-week': {
      const daysToEnd = 7 - (now.dayOfWeek % 7)
      const endOfWeek = now.add({ days: daysToEnd })
      return Temporal.PlainDate.compare(due, now) >= 0 && Temporal.PlainDate.compare(due, endOfWeek) <= 0
    }
    case 'this-month':
      return due.year === now.year && due.month === now.month && Temporal.PlainDate.compare(due, now) >= 0
    default:
      return true
  }
}

// ─── Custom-field helpers ─────────────────────────────────────────────────────

const LIST_CF_TYPES: ReadonlySet<string> = new Set(['select', 'multiselect', 'person'])

function isCfFilterActive(val: CustomFieldFilterValue): boolean {
  if (val === null || val === undefined) return false
  if (Array.isArray(val)) return val.length > 0
  return true // boolean
}

function hasActiveCustomFieldFilter(filter: FilterState): boolean {
  if (!filter.customFields) return false
  return Object.values(filter.customFields).some(isCfFilterActive)
}

function countActiveCustomFieldFilters(filter: FilterState): number {
  if (!filter.customFields) return 0
  return Object.values(filter.customFields).filter(isCfFilterActive).length
}

function matchesCustomFields(task: Task, filter: FilterState, customFieldDefs: CustomFieldDef[]): boolean {
  if (!filter.customFields) return true
  const defsById = new Map(customFieldDefs.map((d) => [d.id, d]))
  for (const [fieldId, filterVal] of Object.entries(filter.customFields)) {
    if (filterVal === null || filterVal === undefined) continue
    const def = defsById.get(fieldId)
    // Graceful degradation: skip if the field def was deleted or is unknown
    if (!def) continue
    const taskVal = task.customFields[fieldId]

    if (def.type === 'checkbox') {
      if (typeof filterVal !== 'boolean') continue // type mismatch → skip
      const taskBool = !!taskVal
      if (taskBool !== filterVal) return false
    } else if (LIST_CF_TYPES.has(def.type)) {
      if (!Array.isArray(filterVal) || filterVal.length === 0) continue
      if (def.type === 'multiselect') {
        // Task stores string[]
        const taskArr = Array.isArray(taskVal) ? taskVal : []
        if (!taskArr.some((v: string) => filterVal.includes(v))) return false
      } else {
        // select / person — task stores a single string
        const taskStr = typeof taskVal === 'string' ? taskVal : ''
        if (!filterVal.includes(taskStr)) return false
      }
    }
    // Unknown types are silently skipped
  }
  return true
}

/**
 * Strip entries from `filter.customFields` whose field definition is missing
 * or whose value shape no longer matches the field type. Returns a new Record
 * (does not mutate the input).
 */
export function sanitizeCustomFieldFilter(
  customFields: Record<string, CustomFieldFilterValue> | undefined,
  customFieldDefs: CustomFieldDef[]
): Record<string, CustomFieldFilterValue> {
  if (!customFields) return {}
  const defsById = new Map(customFieldDefs.map((d) => [d.id, d]))
  const result: Record<string, CustomFieldFilterValue> = {}
  for (const [fieldId, val] of Object.entries(customFields)) {
    const def = defsById.get(fieldId)
    if (!def) continue // field was deleted → drop
    if (def.type === 'checkbox') {
      if (typeof val === 'boolean') result[fieldId] = val
      // else: type mismatch → drop
    } else if (LIST_CF_TYPES.has(def.type)) {
      if (Array.isArray(val) && val.length > 0) result[fieldId] = val
      // else: empty or wrong type → drop
    }
    // Other field types (text, number, date, url) are not filterable → drop
  }
  return result
}
