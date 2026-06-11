import { describe, expect, it } from 'vitest'
import { taskToTemplate, instantiateTemplate } from './TemplateOps'
import { makeTask, type Task } from '../types'

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask(overrides)
}

// ─── taskToTemplate ────────────────────────────────────────────────────────────

describe('taskToTemplate', () => {
  it('resets status to todo and progress to 0', () => {
    const source = task({ id: 'a', status: 'in-progress', progress: 75 })
    const tmpl = taskToTemplate(source)
    expect(tmpl.status).toBe('todo')
    expect(tmpl.progress).toBe(0)
  })

  it('clears start and due to empty strings', () => {
    const source = task({ id: 'a', start: '2026-04-01', due: '2026-04-10' })
    const tmpl = taskToTemplate(source)
    expect(tmpl.start).toBe('')
    expect(tmpl.due).toBe('')
  })

  it('converts subtasks recursively with fresh IDs', () => {
    const child = task({ id: 'child-1', title: 'Sub' })
    const source = task({ id: 'parent-1', title: 'Parent', subtasks: [child] })
    const tmpl = taskToTemplate(source)

    expect(tmpl.subtasks).toHaveLength(1)
    expect(tmpl.subtasks[0].id).not.toBe('child-1')
    expect(tmpl.subtasks[0].title).toBe('Sub')
    expect(tmpl.id).not.toBe('parent-1')
  })

  it('remaps internal dependencies to new template IDs', () => {
    const b = task({ id: 'b' })
    const a = task({ id: 'a', dependencies: ['b'] })
    const source = task({ id: 'root', subtasks: [a, b] })
    const tmpl = taskToTemplate(source)

    const tmplA = tmpl.subtasks[0]
    const tmplB = tmpl.subtasks[1]
    expect(tmplA.dependencies).toEqual([tmplB.id])
    expect(tmplA.dependencies[0]).not.toBe('b')
  })

  it('preserves external dependencies as-is', () => {
    const a = task({ id: 'a', dependencies: ['external-task-99'] })
    const source = task({ id: 'root', subtasks: [a] })
    const tmpl = taskToTemplate(source)

    expect(tmpl.subtasks[0].dependencies).toEqual(['external-task-99'])
  })

  it('preserves recurrence, timeEstimate, customFields, assignees, tags', () => {
    const source = task({
      id: 'a',
      assignees: ['Alice', 'Bob'],
      tags: ['design', 'api'],
      recurrence: { interval: 'weekly', every: 2, endDate: '2026-12-31' },
      timeEstimate: 8,
      customFields: { impact: 'high', score: 42 }
    })
    const tmpl = taskToTemplate(source)

    expect(tmpl.assignees).toEqual(['Alice', 'Bob'])
    expect(tmpl.tags).toEqual(['design', 'api'])
    expect(tmpl.recurrence).toEqual({ interval: 'weekly', every: 2, endDate: '2026-12-31' })
    expect(tmpl.timeEstimate).toBe(8)
    expect(tmpl.customFields).toEqual({ impact: 'high', score: 42 })
  })

  it('uses provided name or falls back to task title', () => {
    const source = task({ id: 'a', title: 'Sprint Checklist' })
    expect(taskToTemplate(source).name).toBe('Sprint Checklist')
    expect(taskToTemplate(source, 'My Template').name).toBe('My Template')
  })
})

// ─── instantiateTemplate ──────────────────────────────────────────────────────

describe('instantiateTemplate', () => {
  it('produces fresh IDs different from template IDs', () => {
    const tmpl = taskToTemplate(task({ id: 'orig', title: 'T' }))
    const result = instantiateTemplate(tmpl)
    expect(result.id).not.toBe(tmpl.id)
  })

  it('remaps internal deps to new task IDs', () => {
    const child = task({ id: 'c' })
    const parent = task({ id: 'p', subtasks: [task({ id: 'a', dependencies: ['c'] }), child] })
    const tmpl = taskToTemplate(parent)
    const result = instantiateTemplate(tmpl)

    const instA = result.subtasks[0]
    const instC = result.subtasks[1]
    expect(instA.dependencies).toEqual([instC.id])
    expect(instA.dependencies[0]).not.toBe(tmpl.subtasks[1].id)
  })

  it('preserves external dependencies', () => {
    const tmpl = taskToTemplate(task({ id: 'x', dependencies: ['outside-1'] }))
    const result = instantiateTemplate(tmpl)
    expect(result.dependencies).toEqual(['outside-1'])
  })

  it('produces deep copies — two instantiations share no mutable references', () => {
    const tmpl = taskToTemplate(
      task({
        id: 'root',
        assignees: ['Alice'],
        tags: ['a'],
        customFields: { x: 1 },
        subtasks: [task({ id: 'sub' })]
      })
    )
    const a = instantiateTemplate(tmpl)
    const b = instantiateTemplate(tmpl)

    expect(a.id).not.toBe(b.id)
    expect(a.assignees).toEqual(b.assignees)
    expect(a.assignees).not.toBe(b.assignees) // different array instances
    expect(a.tags).not.toBe(b.tags)
    expect(a.customFields).not.toBe(b.customFields)
    expect(a.subtasks[0].id).not.toBe(b.subtasks[0].id)
  })

  it('leaves filePath undefined', () => {
    const tmpl = taskToTemplate(task({ id: 'a', filePath: 'Projects/P_tasks/a.md' }))
    const result = instantiateTemplate(tmpl)
    expect(result.filePath).toBeUndefined()
  })

  it('sets createdAt and updatedAt to recent ISO timestamps', () => {
    const before = new Date().toISOString()
    const tmpl = taskToTemplate(task({ id: 'a' }))
    const result = instantiateTemplate(tmpl)
    const after = new Date().toISOString()

    expect(result.createdAt >= before).toBe(true)
    expect(result.createdAt <= after).toBe(true)
    expect(result.updatedAt >= before).toBe(true)
    expect(result.updatedAt <= after).toBe(true)
  })
})

// ─── Integration ──────────────────────────────────────────────────────────────

describe('taskToTemplate + instantiateTemplate round-trip', () => {
  it('full cycle: task → template → task preserves fields with fresh IDs', () => {
    const childB = task({ id: 'b', title: 'Review', assignees: ['Bob'], customFields: { score: 10 } })
    const childA = task({ id: 'a', title: 'Draft', dependencies: ['b'] })
    const root = task({
      id: 'root',
      title: 'Sprint',
      status: 'in-progress',
      progress: 50,
      start: '2026-04-01',
      due: '2026-04-10',
      recurrence: { interval: 'weekly', every: 1 },
      timeEstimate: 16,
      subtasks: [childA, childB]
    })

    const tmpl = taskToTemplate(root, 'Sprint Template')
    const result = instantiateTemplate(tmpl)

    // Status/progress reset in template, carried through to instantiation
    expect(result.status).toBe('todo')
    expect(result.progress).toBe(0)
    expect(result.start).toBe('')
    expect(result.due).toBe('')

    // Title and structure preserved
    expect(result.title).toBe('Sprint')
    expect(result.subtasks).toHaveLength(2)
    expect(result.subtasks[0].title).toBe('Draft')
    expect(result.subtasks[1].title).toBe('Review')

    // Fresh IDs everywhere
    expect(result.id).not.toBe('root')
    expect(result.subtasks[0].id).not.toBe('a')
    expect(result.subtasks[1].id).not.toBe('b')

    // Internal dep remapped
    expect(result.subtasks[0].dependencies).toEqual([result.subtasks[1].id])

    // Fields preserved
    expect(result.subtasks[1].assignees).toEqual(['Bob'])
    expect(result.subtasks[1].customFields).toEqual({ score: 10 })
    expect(result.recurrence).toEqual({ interval: 'weekly', every: 1 })
    expect(result.timeEstimate).toBe(16)
  })

  it('two instantiations are completely independent', () => {
    const root = task({
      id: 'r',
      title: 'Release',
      tags: ['release'],
      subtasks: [task({ id: 's1', title: 'Build' }), task({ id: 's2', title: 'Deploy' })]
    })
    const tmpl = taskToTemplate(root)
    const a = instantiateTemplate(tmpl)
    const b = instantiateTemplate(tmpl)

    // Mutating one does not affect the other
    a.title = 'Modified'
    a.tags.push('extra')
    a.subtasks[0].title = 'Changed'

    expect(b.title).toBe('Release')
    expect(b.tags).toEqual(['release'])
    expect(b.subtasks[0].title).toBe('Build')
  })
})
