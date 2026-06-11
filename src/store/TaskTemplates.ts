import type { Task, TaskTemplate } from '../types'
import { makeTaskTemplate } from '../types'
import { cloneTaskSubtree } from './TaskTreeOps'

/**
 * Snapshot a task into a reusable template. The subtree is cloned with fresh
 * ids so the template is self-contained: dependencies between nodes inside the
 * subtree are remapped to the snapshot's ids and never point back at the source
 * task. When includeSubtasks is false, only the root task is captured.
 */
export function createTemplateFromTask(task: Task, name: string, includeSubtasks: boolean): TaskTemplate {
  return makeTaskTemplate(name, cloneTaskSubtree(task, includeSubtasks))
}

/**
 * Instantiate a template into a brand-new task subtree. Every task (root and
 * every descendant) gets a fresh id, and dependencies referencing another node
 * within the template are remapped to the new ids — so a freshly created group
 * depends on its own new tasks, not the template's stored ids. Dependencies
 * pointing outside the subtree are preserved as-is.
 */
export function instantiateTemplate(template: TaskTemplate): Task {
  return cloneTaskSubtree(template.task, true)
}
