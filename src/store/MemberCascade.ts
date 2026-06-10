import { flattenTasks } from './TaskTreeOps'
import type { Project } from '../types'

/** Replace oldName with newName in an array, deduplicating if newName already present. */
function replaceInArray(arr: string[], oldName: string, newName: string): boolean {
  const idx = arr.indexOf(oldName)
  if (idx === -1) return false
  if (arr.includes(newName)) {
    arr.splice(idx, 1)
  } else {
    arr[idx] = newName
  }
  return true
}

/** Remove name from an array if present. */
function removeFromArray(arr: string[], name: string): boolean {
  const idx = arr.indexOf(name)
  if (idx === -1) return false
  arr.splice(idx, 1)
  return true
}

/**
 * Rename a member across all reference sites within a project (in-place).
 * Updates task assignees, person custom fields, saved view filters, and teamMembers.
 * Returns true if any data was changed.
 */
export function cascadeMemberRename(project: Project, oldName: string, newName: string): boolean {
  if (!oldName || !newName || oldName === newName) return false

  let changed = false
  const personFieldIds = project.customFields.filter((cf) => cf.type === 'person').map((cf) => cf.id)

  for (const { task } of flattenTasks(project.tasks)) {
    let taskChanged = false

    if (replaceInArray(task.assignees, oldName, newName)) taskChanged = true

    for (const cfId of personFieldIds) {
      if (task.customFields[cfId] === oldName) {
        task.customFields[cfId] = newName
        taskChanged = true
      }
    }

    if (taskChanged) {
      task.updatedAt = new Date().toISOString()
      changed = true
    }
  }

  for (const view of project.savedViews) {
    if (replaceInArray(view.filter.assignees, oldName, newName)) changed = true
  }

  if (replaceInArray(project.teamMembers, oldName, newName)) changed = true

  return changed
}

/**
 * Remove a member from all reference sites within a project (in-place).
 * Removes from task assignees, clears person custom fields, removes from
 * saved view filters, and removes from teamMembers.
 * Returns true if any data was changed.
 */
export function cascadeMemberDelete(project: Project, name: string): boolean {
  if (!name) return false

  let changed = false
  const personFieldIds = project.customFields.filter((cf) => cf.type === 'person').map((cf) => cf.id)

  for (const { task } of flattenTasks(project.tasks)) {
    let taskChanged = false

    if (removeFromArray(task.assignees, name)) taskChanged = true

    for (const cfId of personFieldIds) {
      if (task.customFields[cfId] === name) {
        task.customFields[cfId] = ''
        taskChanged = true
      }
    }

    if (taskChanged) {
      task.updatedAt = new Date().toISOString()
      changed = true
    }
  }

  for (const view of project.savedViews) {
    if (removeFromArray(view.filter.assignees, name)) changed = true
  }

  if (removeFromArray(project.teamMembers, name)) changed = true

  return changed
}
