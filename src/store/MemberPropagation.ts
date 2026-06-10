import { Notice } from 'obsidian'
import type PMPlugin from '../main'
import type { Project, PerProjectFilter } from '../types'
import { flattenTasks } from './TaskTreeOps'

// ─── Types ──────────────────────────────────────────────────────────────────

export interface MemberRename {
  type: 'rename'
  oldName: string
  newName: string
}

export interface MemberDelete {
  type: 'delete'
  name: string
}

export type MemberChange = MemberRename | MemberDelete

// ─── Layer 1: Pure in-memory mutators ────────────────────────────────────────

/**
 * Replace every occurrence of `oldName` with `newName` inside one project's
 * in-memory data: teamMembers, task assignees, person-type custom fields, and
 * saved-view assignee filters.  Returns `true` if anything was modified.
 */
export function applyRenameToProject(project: Project, oldName: string, newName: string): boolean {
  if (!oldName || oldName === newName) return false
  let modified = false

  // teamMembers
  for (let i = 0; i < project.teamMembers.length; i++) {
    if (project.teamMembers[i] === oldName) {
      project.teamMembers[i] = newName
      modified = true
    }
  }

  // Collect person-type custom field IDs
  const personCfIds = project.customFields.filter((cf) => cf.type === 'person').map((cf) => cf.id)

  // Tasks: assignees + person custom fields
  for (const { task } of flattenTasks(project.tasks)) {
    for (let i = 0; i < task.assignees.length; i++) {
      if (task.assignees[i] === oldName) {
        task.assignees[i] = newName
        task.updatedAt = new Date().toISOString()
        modified = true
      }
    }
    for (const cfId of personCfIds) {
      if (task.customFields[cfId] === oldName) {
        task.customFields[cfId] = newName
        task.updatedAt = new Date().toISOString()
        modified = true
      }
    }
  }

  // Saved views: filter.assignees
  for (const sv of project.savedViews) {
    for (let i = 0; i < sv.filter.assignees.length; i++) {
      if (sv.filter.assignees[i] === oldName) {
        sv.filter.assignees[i] = newName
        modified = true
      }
    }
  }

  return modified
}

/**
 * Remove every occurrence of `memberName` from one project's in-memory data.
 * Returns `true` if anything was modified.
 */
export function applyDeleteFromProject(project: Project, memberName: string): boolean {
  if (!memberName) return false
  let modified = false

  // teamMembers
  const idx = project.teamMembers.indexOf(memberName)
  if (idx !== -1) {
    project.teamMembers.splice(idx, 1)
    modified = true
  }

  const personCfIds = project.customFields.filter((cf) => cf.type === 'person').map((cf) => cf.id)

  // Tasks: assignees + person custom fields
  for (const { task } of flattenTasks(project.tasks)) {
    const aIdx = task.assignees.indexOf(memberName)
    if (aIdx !== -1) {
      task.assignees.splice(aIdx, 1)
      task.updatedAt = new Date().toISOString()
      modified = true
    }
    for (const cfId of personCfIds) {
      if (task.customFields[cfId] === memberName) {
        task.customFields[cfId] = ''
        task.updatedAt = new Date().toISOString()
        modified = true
      }
    }
  }

  // Saved views: filter.assignees
  for (const sv of project.savedViews) {
    const svIdx = sv.filter.assignees.indexOf(memberName)
    if (svIdx !== -1) {
      sv.filter.assignees.splice(svIdx, 1)
      modified = true
    }
  }

  return modified
}

/**
 * Replace `oldName` with `newName` in persisted project filters.
 * If `scopeFilePath` is set, only update that project's entry; otherwise all.
 */
export function applyRenameToFilters(
  filters: Record<string, PerProjectFilter>,
  oldName: string,
  newName: string,
  scopeFilePath?: string
): boolean {
  if (!oldName || oldName === newName) return false
  let modified = false
  const entries = scopeFilePath
    ? [[scopeFilePath, filters[scopeFilePath]] as const].filter(([, v]) => v)
    : Object.entries(filters)

  for (const [, entry] of entries) {
    for (let i = 0; i < entry.filter.assignees.length; i++) {
      if (entry.filter.assignees[i] === oldName) {
        entry.filter.assignees[i] = newName
        modified = true
      }
    }
  }
  return modified
}

/**
 * Remove `memberName` from persisted project filters.
 */
export function applyDeleteFromFilters(
  filters: Record<string, PerProjectFilter>,
  memberName: string,
  scopeFilePath?: string
): boolean {
  if (!memberName) return false
  let modified = false
  const entries = scopeFilePath
    ? [[scopeFilePath, filters[scopeFilePath]] as const].filter(([, v]) => v)
    : Object.entries(filters)

  for (const [, entry] of entries) {
    const idx = entry.filter.assignees.indexOf(memberName)
    if (idx !== -1) {
      entry.filter.assignees.splice(idx, 1)
      modified = true
    }
  }
  return modified
}

// ─── Layer 2: Full propagation with I/O ──────────────────────────────────────

/**
 * Propagate a global member rename across all projects and persisted filters.
 */
export async function propagateGlobalRename(
  plugin: PMPlugin,
  oldName: string,
  newName: string
): Promise<void> {
  if (!oldName || oldName === newName) return

  const folder = plugin.settings.projectsFolder
  const projects = await plugin.store.loadAllProjects(folder)
  let affectedTasks = 0

  for (const project of projects) {
    if (applyRenameToProject(project, oldName, newName)) {
      // Count affected tasks for the notice
      affectedTasks += flattenTasks(project.tasks).filter(
        ({ task }) => task.assignees.includes(newName) ||
          project.customFields.some(
            (cf) => cf.type === 'person' && task.customFields[cf.id] === newName
          )
      ).length
      await plugin.store.saveProject(project)
    }
  }

  const filtersModified = applyRenameToFilters(plugin.settings.projectFilters, oldName, newName)
  if (filtersModified) {
    await plugin.saveSettings()
  }

  if (affectedTasks > 0) {
    new Notice(
      `Renamed '${oldName}' → '${newName}' across ${affectedTasks} task${affectedTasks === 1 ? '' : 's'}.`
    )
  }
}

/**
 * Propagate a global member deletion across all projects and persisted filters.
 */
export async function propagateGlobalDelete(
  plugin: PMPlugin,
  memberName: string
): Promise<void> {
  if (!memberName) return

  const folder = plugin.settings.projectsFolder
  const projects = await plugin.store.loadAllProjects(folder)
  let affectedTasks = 0

  for (const project of projects) {
    // Count before deleting
    const count = flattenTasks(project.tasks).filter(
      ({ task }) =>
        task.assignees.includes(memberName) ||
        project.customFields.some(
          (cf) => cf.type === 'person' && task.customFields[cf.id] === memberName
        )
    ).length

    if (applyDeleteFromProject(project, memberName)) {
      affectedTasks += count
      await plugin.store.saveProject(project)
    }
  }

  const filtersModified = applyDeleteFromFilters(plugin.settings.projectFilters, memberName)
  if (filtersModified) {
    await plugin.saveSettings()
  }

  if (affectedTasks > 0) {
    new Notice(
      `Removed '${memberName}' from ${affectedTasks} task${affectedTasks === 1 ? '' : 's'}.`
    )
  }
}

// ─── Layer 3: Positional diff for ProjectModal ───────────────────────────────

/**
 * Compare old and new member lists positionally to derive rename/delete changes.
 *
 * The modal edits members by index (teamMembers[i] = newValue), so:
 * - Same index, different non-empty value → rename
 * - Same index, new value is empty → treated as delete of old value
 * - Old has entries beyond new's length → delete
 * - Same value at same index → no change
 */
export function diffMemberLists(oldMembers: string[], newMembers: string[]): MemberChange[] {
  const changes: MemberChange[] = []
  const maxLen = Math.max(oldMembers.length, newMembers.length)

  for (let i = 0; i < maxLen; i++) {
    const old = oldMembers[i] ?? ''
    const cur = newMembers[i] ?? ''

    if (i >= newMembers.length) {
      // Entry existed in old but was removed from the array
      if (old) changes.push({ type: 'delete', name: old })
    } else if (old !== cur) {
      if (!old) {
        // New entry at an index beyond old — not a rename, just an addition; skip
      } else if (!cur) {
        // Replaced with empty → treat as delete
        changes.push({ type: 'delete', name: old })
      } else {
        changes.push({ type: 'rename', oldName: old, newName: cur })
      }
    }
  }

  return changes
}
