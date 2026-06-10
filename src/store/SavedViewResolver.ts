import type { FilterState, SavedView, StatusConfig, PriorityConfig, PerProjectFilter } from '../types'
import { getStatusConfig, getPriorityConfig } from '../utils'

export interface FilterResolution {
  resolved: FilterState
  droppedStatuses: string[]
  droppedPriorities: string[]
}

/**
 * Sanitize a filter against the current status/priority config.
 * Unknown IDs are removed from the filter; the dropped lists report what was removed.
 */
export function resolveFilter(
  filter: FilterState,
  statuses: StatusConfig[],
  priorities: PriorityConfig[]
): FilterResolution {
  const droppedStatuses: string[] = []
  const droppedPriorities: string[] = []

  const validStatuses = filter.statuses.filter((id) => {
    if (getStatusConfig(statuses, id)) return true
    droppedStatuses.push(id)
    return false
  })

  const validPriorities = filter.priorities.filter((id) => {
    if (getPriorityConfig(priorities, id)) return true
    droppedPriorities.push(id)
    return false
  })

  return {
    resolved: { ...filter, statuses: validStatuses, priorities: validPriorities },
    droppedStatuses,
    droppedPriorities
  }
}

/** Whether any values were dropped. */
export function hasDropped(r: FilterResolution): boolean {
  return r.droppedStatuses.length > 0 || r.droppedPriorities.length > 0
}

/** Build a human-readable message describing what was dropped. */
export function describeDropped(r: FilterResolution, statuses: StatusConfig[], priorities: PriorityConfig[]): string {
  const parts: string[] = []
  if (r.droppedStatuses.length) {
    const labels = r.droppedStatuses.map((id) => {
      const cfg = getStatusConfig(statuses, id)
      return cfg ? cfg.label : id
    })
    parts.push(`status${r.droppedStatuses.length > 1 ? 'es' : ''}: ${labels.join(', ')}`)
  }
  if (r.droppedPriorities.length) {
    const labels = r.droppedPriorities.map((id) => {
      const cfg = getPriorityConfig(priorities, id as FilterState['priorities'][number])
      return cfg ? cfg.label : id
    })
    parts.push(`priorit${r.droppedPriorities.length > 1 ? 'ies' : 'y'}: ${labels.join(', ')}`)
  }
  return parts.length ? `Removed unknown ${parts.join(' and ')} from filter.` : ''
}

/**
 * Resolve all saved views in a project against the current config.
 * Mutates saved views in place. Returns whether any were changed and human messages.
 */
export function resolveSavedViews(
  savedViews: SavedView[],
  statuses: StatusConfig[],
  priorities: PriorityConfig[]
): { dirty: boolean; messages: string[] } {
  let dirty = false
  const messages: string[] = []

  for (const sv of savedViews) {
    const resolution = resolveFilter(sv.filter, statuses, priorities)
    if (hasDropped(resolution)) {
      sv.filter = resolution.resolved
      dirty = true
      const msg = describeDropped(resolution, statuses, priorities)
      if (msg) messages.push(`View "${sv.name}": ${msg}`)
    }
  }

  return { dirty, messages }
}

/**
 * Resolve all active project filters against the current config.
 * Mutates in place. Returns whether any were changed and human messages.
 */
export function resolveActiveFilters(
  projectFilters: Record<string, PerProjectFilter>,
  statuses: StatusConfig[],
  priorities: PriorityConfig[]
): { dirty: boolean; messages: string[] } {
  let dirty = false
  const messages: string[] = []

  for (const [path, entry] of Object.entries(projectFilters)) {
    const resolution = resolveFilter(entry.filter, statuses, priorities)
    if (hasDropped(resolution)) {
      entry.filter = resolution.resolved
      dirty = true
      const msg = describeDropped(resolution, statuses, priorities)
      if (msg) messages.push(`${path}: ${msg}`)
    }
  }

  return { dirty, messages }
}
