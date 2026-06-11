import { Notice } from 'obsidian'
import type PMPlugin from '../../main'
import type { Project, Task } from '../../types'
import { findTask } from '../../store/TaskTreeOps'
import { daysBetween, addDays } from '../../store/Scheduler'

/**
 * Handles a task being dropped on a new calendar date.
 * Computes the date delta and updates start/due accordingly.
 * Triggers auto-schedule if enabled.
 * Pushes undo/redo entries.
 */
export async function handleCalendarDrop(
  plugin: PMPlugin,
  project: Project,
  taskId: string,
  newDate: string, // YYYY-MM-DD of the drop target cell
  onRefresh: () => Promise<void>,
): Promise<void> {
  const task = findTask(project.tasks, taskId)
  if (!task) return

  const oldStart = task.start
  const oldDue = task.due

  const patch: Partial<Task> = {}

  if (task.type === 'milestone') {
    // Milestones only have a due date
    patch.due = newDate
  } else if (oldStart && oldDue) {
    // Preserve duration, shift both dates
    const delta = daysBetween(oldStart, newDate)
    patch.start = newDate
    patch.due = addDays(oldDue, delta)
  } else if (oldStart && !oldDue) {
    // Only start: move start
    patch.start = newDate
  } else if (!oldStart && oldDue) {
    // Only due: move due
    patch.due = newDate
  } else {
    // No dates at all: set start to newDate
    patch.start = newDate
  }

  // No-op if nothing changed
  if (patch.start === oldStart && patch.due === oldDue) return

  try {
    await plugin.store.updateTask(project, taskId, patch)
  } catch (err) {
    new Notice('Failed to save date change. Please try again.')
    console.error('CalendarDragHandler: save failed', err)
    return
  }

  // Undo/redo (same pattern as GanttDragHandler)
  const redoPatch: Partial<Task> = { ...patch }
  plugin.pushUndo({
    undo: async () => {
      await plugin.store.updateTask(project, taskId, { start: oldStart, due: oldDue })
      if (plugin.settings.autoSchedule) {
        new Notice('Dates reverted. Dependent task dates may need adjustment.')
      }
      await onRefresh()
    },
    redo: async () => {
      await plugin.store.updateTask(project, taskId, redoPatch)
      if (plugin.settings.autoSchedule) {
        await plugin.store.scheduleAfterChange(project, taskId, plugin.settings.statuses)
      }
      await onRefresh()
    },
  })

  if (plugin.settings.autoSchedule) {
    await plugin.store.scheduleAfterChange(project, taskId, plugin.settings.statuses)
  }

  await onRefresh()
}
