import type { Task, TaskTemplate } from '../types'
import { makeId, makeTask } from '../types'

// ─── Task → Template ──────────────────────────────────────────────────────────

/**
 * Convert a live task (with its subtree) into a reusable template.
 * Fresh IDs are assigned so template IDs never collide with live task IDs.
 * Internal dependencies (pointing at another node in the subtree) are remapped
 * to the new template IDs; external dependencies are preserved as-is.
 * Runtime-only fields (filePath, timeLogs, timestamps, collapsed, archived) are stripped.
 */
export function taskToTemplate(source: Task, name?: string): TaskTemplate {
  const idMap = new Map<string, string>()
  const tmpl = convertNode(source, idMap)
  tmpl.name = name ?? source.title
  remapTemplateDeps(tmpl, idMap)
  return tmpl
}

function convertNode(source: Task, idMap: Map<string, string>): TaskTemplate {
  const newId = makeId()
  idMap.set(source.id, newId)
  return {
    id: newId,
    name: '',
    title: source.title,
    description: source.description,
    type: source.type,
    status: 'todo',
    priority: source.priority,
    start: '',
    due: '',
    progress: 0,
    assignees: [...source.assignees],
    tags: [...source.tags],
    subtasks: source.subtasks.map((s) => convertNode(s, idMap)),
    dependencies: [...source.dependencies],
    recurrence: source.recurrence ? { ...source.recurrence } : undefined,
    timeEstimate: source.timeEstimate,
    customFields: { ...source.customFields }
  }
}

function remapTemplateDeps(tmpl: TaskTemplate, idMap: Map<string, string>): void {
  tmpl.dependencies = tmpl.dependencies.map((id) => idMap.get(id) ?? id)
  for (const sub of tmpl.subtasks) remapTemplateDeps(sub, idMap)
}

// ─── Template → Task ──────────────────────────────────────────────────────────

/**
 * Instantiate a template into a live task. Every node in the template tree
 * gets a fresh task ID. Internal dependencies (those pointing at another node
 * in the template) are remapped to the new task IDs; external dependencies
 * are preserved as-is.
 */
export function instantiateTemplate(template: TaskTemplate): Task {
  const idMap = new Map<string, string>()
  const task = materializeNode(template, idMap)
  remapInstantiatedDeps(task, idMap)
  return task
}

function materializeNode(tmpl: TaskTemplate, idMap: Map<string, string>): Task {
  const now = new Date().toISOString()
  const newId = makeId()
  idMap.set(tmpl.id, newId)
  return makeTask({
    id: newId,
    title: tmpl.title,
    description: tmpl.description,
    type: tmpl.type,
    status: tmpl.status,
    priority: tmpl.priority,
    start: tmpl.start,
    due: tmpl.due,
    progress: tmpl.progress,
    assignees: [...tmpl.assignees],
    tags: [...tmpl.tags],
    subtasks: tmpl.subtasks.map((s) => materializeNode(s, idMap)),
    dependencies: [...tmpl.dependencies],
    recurrence: tmpl.recurrence ? { ...tmpl.recurrence } : undefined,
    timeEstimate: tmpl.timeEstimate,
    customFields: { ...tmpl.customFields },
    collapsed: false,
    createdAt: now,
    updatedAt: now
  })
}

function remapInstantiatedDeps(task: Task, idMap: Map<string, string>): void {
  task.dependencies = task.dependencies.map((id) => idMap.get(id) ?? id)
  for (const sub of task.subtasks) remapInstantiatedDeps(sub, idMap)
}
