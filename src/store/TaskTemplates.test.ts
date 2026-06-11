import { describe, expect, it } from 'vitest'
import { createTemplateFromTask, instantiateTemplate } from './TaskTemplates'
import { makeTask, makeTaskTemplate, type Task } from '../types'

const EXT = 'external-task-id'

/** Collect every id in a subtree (root first, depth-first). */
function allIds(t: Task): string[] {
  return [t.id, ...t.subtasks.flatMap(allIds)]
}

/**
 * Root with two children where child B depends on child A (an internal dep)
 * and on EXT (a dep pointing outside the subtree). Root also depends on EXT.
 */
function buildTemplateRoot(): Task {
  const a = makeTask({ id: 'TPL_A', title: 'A' })
  const b = makeTask({ id: 'TPL_B', title: 'B', dependencies: ['TPL_A', EXT] })
  return makeTask({ id: 'TPL_ROOT', title: 'Root', subtasks: [a, b], dependencies: [EXT] })
}

describe('instantiateTemplate', () => {
  it('mints a fresh id for the root and every subtask', () => {
    const tpl = makeTaskTemplate('T', buildTemplateRoot())
    const oldIds = new Set(allIds(tpl.task))
    const inst = instantiateTemplate(tpl)

    expect(allIds(inst)).toHaveLength(3)
    for (const id of allIds(inst)) {
      expect(oldIds.has(id)).toBe(false)
    }
  })

  it('remaps an internal dependency to the new instance node, not the template id', () => {
    const tpl = makeTaskTemplate('T', buildTemplateRoot())
    const inst = instantiateTemplate(tpl)
    const newA = inst.subtasks[0]
    const newB = inst.subtasks[1]

    expect(newB.dependencies).toContain(newA.id)
    expect(newB.dependencies).not.toContain('TPL_A')
    // the remapped dep is a real node id inside this instance
    const instIds = new Set(allIds(inst))
    const internalDep = newB.dependencies.find((d) => d !== EXT)
    expect(internalDep).toBeDefined()
    expect(instIds.has(internalDep as string)).toBe(true)
  })

  it('preserves dependencies that point outside the subtree', () => {
    const inst = instantiateTemplate(makeTaskTemplate('T', buildTemplateRoot()))
    expect(inst.dependencies).toEqual([EXT])
    expect(inst.subtasks[1].dependencies).toContain(EXT)
  })

  it('produces disjoint id sets across two instantiations', () => {
    const tpl = makeTaskTemplate('T', buildTemplateRoot())
    const first = new Set(allIds(instantiateTemplate(tpl)))
    for (const id of allIds(instantiateTemplate(tpl))) {
      expect(first.has(id)).toBe(false)
    }
  })

  it('clears filePath, resets collapsed and timestamps (inherits cloneTaskSubtree)', () => {
    const root = makeTask({
      id: 'TPL_ROOT',
      filePath: 'Projects/P_tasks/x.md',
      collapsed: true,
      createdAt: '2000-01-01T00:00:00.000Z',
      updatedAt: '2000-01-01T00:00:00.000Z'
    })
    const inst = instantiateTemplate(makeTaskTemplate('T', root))
    expect(inst.filePath).toBeUndefined()
    expect(inst.collapsed).toBe(false)
    expect(inst.createdAt).not.toBe('2000-01-01T00:00:00.000Z')
  })
})

describe('createTemplateFromTask', () => {
  it('with subtasks: snapshot ids differ from the source and internal deps stay self-contained', () => {
    const tpl = createTemplateFromTask(buildTemplateRoot(), 'T', true)
    const tplIds = allIds(tpl.task)

    expect(tplIds).not.toContain('TPL_ROOT')
    expect(tplIds).not.toContain('TPL_A')
    expect(tplIds).not.toContain('TPL_B')

    const a = tpl.task.subtasks[0]
    const b = tpl.task.subtasks[1]
    expect(b.dependencies).toContain(a.id)
    expect(b.dependencies).not.toContain('TPL_A')
    expect(b.dependencies).toContain(EXT)
  })

  it('without subtasks: drops children and copies dependencies verbatim', () => {
    const tpl = createTemplateFromTask(buildTemplateRoot(), 'T2', false)
    expect(tpl.task.subtasks).toEqual([])
    expect(tpl.task.dependencies).toEqual([EXT])
  })

  it('stores the given name on the template', () => {
    const tpl = createTemplateFromTask(buildTemplateRoot(), 'Sprint kickoff', true)
    expect(tpl.name).toBe('Sprint kickoff')
  })
})
