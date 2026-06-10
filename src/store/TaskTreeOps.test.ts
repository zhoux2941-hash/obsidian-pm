import { describe, expect, it } from 'vitest'
import {
  addTaskToTree,
  cloneTaskSubtree,
  collectAllAssignees,
  collectAllTags,
  deleteTaskFromTree,
  filterArchived,
  findTask,
  flattenTasks,
  moveTaskInTree,
  totalLoggedHours,
  updateTaskInTree
} from './TaskTreeOps'
import { makeTask, type Task } from '../types'

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask(overrides)
}

describe('flattenTasks', () => {
  it('flattens a single-level list with depth 0', () => {
    const tasks = [task({ id: 'a' }), task({ id: 'b' })]
    const flat = flattenTasks(tasks)
    expect(flat).toHaveLength(2)
    expect(flat[0]).toMatchObject({ depth: 0, parentId: null, visible: true })
    expect(flat[1]).toMatchObject({ depth: 0, parentId: null, visible: true })
  })

  it('assigns depth and parentId to subtasks', () => {
    const tasks = [task({ id: 'a', subtasks: [task({ id: 'a1' })] })]
    const flat = flattenTasks(tasks)
    expect(flat[1]).toMatchObject({ depth: 1, parentId: 'a', visible: true })
  })

  it('marks descendants of a collapsed parent as invisible', () => {
    const tasks = [task({ id: 'a', collapsed: true, subtasks: [task({ id: 'a1' })] })]
    const flat = flattenTasks(tasks)
    expect(flat[0].visible).toBe(true)
    expect(flat[1].visible).toBe(false)
  })

  it('propagates invisibility through multiple levels', () => {
    const grandchild = task({ id: 'a1x' })
    const child = task({ id: 'a1', subtasks: [grandchild] })
    const root = task({ id: 'a', collapsed: true, subtasks: [child] })
    const flat = flattenTasks([root])
    expect(flat.find((f) => f.task.id === 'a1x')?.visible).toBe(false)
  })
})

describe('findTask', () => {
  it('finds a top-level task', () => {
    const target = task({ id: 'b' })
    expect(findTask([task({ id: 'a' }), target], 'b')).toBe(target)
  })

  it('finds a nested task', () => {
    const target = task({ id: 'deep' })
    const tasks = [task({ id: 'a', subtasks: [task({ id: 'a1', subtasks: [target] })] })]
    expect(findTask(tasks, 'deep')).toBe(target)
  })

  it('returns null when the id is not found', () => {
    expect(findTask([task({ id: 'a' })], 'missing')).toBeNull()
  })
})

describe('updateTaskInTree', () => {
  it('updates a top-level task and bumps updatedAt', () => {
    const t = task({ id: 'a', title: 'Old', updatedAt: '2020-01-01T00:00:00.000Z' })
    const tasks = [t]
    expect(updateTaskInTree(tasks, 'a', { title: 'New' })).toBe(true)
    expect(t.title).toBe('New')
    expect(t.updatedAt).not.toBe('2020-01-01T00:00:00.000Z')
  })

  it('updates a nested task', () => {
    const child = task({ id: 'c', title: 'Old' })
    const tasks = [task({ id: 'a', subtasks: [child] })]
    expect(updateTaskInTree(tasks, 'c', { title: 'New' })).toBe(true)
    expect(child.title).toBe('New')
  })

  it('returns false when the id is not found', () => {
    expect(updateTaskInTree([task({ id: 'a' })], 'missing', { title: 'x' })).toBe(false)
  })
})

describe('deleteTaskFromTree', () => {
  it('removes a top-level task', () => {
    const tasks = [task({ id: 'a' }), task({ id: 'b' })]
    expect(deleteTaskFromTree(tasks, 'a')).toBe(true)
    expect(tasks.map((t) => t.id)).toEqual(['b'])
  })

  it('removes a nested task', () => {
    const tasks = [task({ id: 'a', subtasks: [task({ id: 'a1' }), task({ id: 'a2' })] })]
    expect(deleteTaskFromTree(tasks, 'a1')).toBe(true)
    expect(tasks[0].subtasks.map((t) => t.id)).toEqual(['a2'])
  })

  it('returns false when the id is not found', () => {
    expect(deleteTaskFromTree([task({ id: 'a' })], 'missing')).toBe(false)
  })
})

describe('addTaskToTree', () => {
  it('appends at top level when parentId is null', () => {
    const tasks = [task({ id: 'a' })]
    addTaskToTree(tasks, task({ id: 'b' }), null)
    expect(tasks.map((t) => t.id)).toEqual(['a', 'b'])
  })

  it('appends under the named parent', () => {
    const tasks = [task({ id: 'a', subtasks: [] })]
    addTaskToTree(tasks, task({ id: 'a1' }), 'a')
    expect(tasks[0].subtasks.map((t) => t.id)).toEqual(['a1'])
  })

  it('falls back to top-level when the parent id is unknown', () => {
    const tasks = [task({ id: 'a' })]
    addTaskToTree(tasks, task({ id: 'orphan' }), 'missing')
    expect(tasks.map((t) => t.id)).toEqual(['a', 'orphan'])
  })
})

describe('moveTaskInTree', () => {
  it('moves a task before a sibling', () => {
    const tasks = [task({ id: 'a' }), task({ id: 'b' }), task({ id: 'c' })]
    expect(moveTaskInTree(tasks, 'c', 'a', 'before')).toBe(true)
    expect(tasks.map((t) => t.id)).toEqual(['c', 'a', 'b'])
  })

  it('moves a task after a sibling', () => {
    const tasks = [task({ id: 'a' }), task({ id: 'b' }), task({ id: 'c' })]
    expect(moveTaskInTree(tasks, 'a', 'c', 'after')).toBe(true)
    expect(tasks.map((t) => t.id)).toEqual(['b', 'c', 'a'])
  })

  it('recurses into subtask lists', () => {
    const tasks = [task({ id: 'p', subtasks: [task({ id: 'x' }), task({ id: 'y' })] })]
    expect(moveTaskInTree(tasks, 'y', 'x', 'before')).toBe(true)
    expect(tasks[0].subtasks.map((t) => t.id)).toEqual(['y', 'x'])
  })

  it('returns false when source and target are not siblings', () => {
    const tasks = [task({ id: 'a' }), task({ id: 'p', subtasks: [task({ id: 'x' })] })]
    expect(moveTaskInTree(tasks, 'a', 'x', 'before')).toBe(false)
  })
})

describe('filterArchived', () => {
  it('drops archived tasks at each level', () => {
    const tasks = [
      task({ id: 'a', archived: true }),
      task({ id: 'b', subtasks: [task({ id: 'b1', archived: true }), task({ id: 'b2' })] })
    ]
    const filtered = filterArchived(tasks)
    expect(filtered.map((t) => t.id)).toEqual(['b'])
    expect(filtered[0].subtasks.map((t) => t.id)).toEqual(['b2'])
  })

  it('does not mutate the input tree', () => {
    const original = [task({ id: 'a', archived: true })]
    filterArchived(original)
    expect(original.map((t) => t.id)).toEqual(['a'])
  })
})

describe('collectAllAssignees', () => {
  it('returns a sorted, deduplicated list across nested tasks', () => {
    const tasks = [
      task({ id: 'a', assignees: ['Bob', 'Alice'] }),
      task({ id: 'b', subtasks: [task({ id: 'b1', assignees: ['Alice', 'Carol'] })] })
    ]
    expect(collectAllAssignees(tasks)).toEqual(['Alice', 'Bob', 'Carol'])
  })

  it('merges the extra list in', () => {
    const tasks = [task({ id: 'a', assignees: ['Alice'] })]
    expect(collectAllAssignees(tasks, ['Dave'])).toEqual(['Alice', 'Dave'])
  })

  it('filters out empty strings', () => {
    const tasks = [task({ id: 'a', assignees: ['', 'Alice'] })]
    expect(collectAllAssignees(tasks)).toEqual(['Alice'])
  })
})

describe('collectAllTags', () => {
  it('returns a sorted, deduplicated list', () => {
    const tasks = [
      task({ id: 'a', tags: ['foo', 'bar'] }),
      task({ id: 'b', subtasks: [task({ id: 'b1', tags: ['bar', 'baz'] })] })
    ]
    expect(collectAllTags(tasks)).toEqual(['bar', 'baz', 'foo'])
  })
})

describe('totalLoggedHours', () => {
  it('returns 0 when no logs exist', () => {
    expect(totalLoggedHours(task({ id: 'a' }))).toBe(0)
  })

  it('sums hours across logs', () => {
    const t = task({
      id: 'a',
      timeLogs: [
        { date: '2026-04-01', hours: 2, note: '' },
        { date: '2026-04-02', hours: 3.5, note: '' }
      ]
    })
    expect(totalLoggedHours(t)).toBe(5.5)
  })
})

describe('cloneTaskSubtree', () => {
  it('produces a new id and clears filePath', () => {
    const source = task({ id: 'src', filePath: 'Projects/p_tasks/src.md' })
    const clone = cloneTaskSubtree(source, false)
    expect(clone.id).not.toBe('src')
    expect(clone.filePath).toBeUndefined()
  })

  it('generates fresh timestamps', () => {
    const source = task({ id: 'src', createdAt: '2020-01-01T00:00:00.000Z', updatedAt: '2020-01-01T00:00:00.000Z' })
    const clone = cloneTaskSubtree(source, false)
    expect(clone.createdAt).not.toBe('2020-01-01T00:00:00.000Z')
    expect(clone.updatedAt).not.toBe('2020-01-01T00:00:00.000Z')
  })

  it('clears archived on root', () => {
    const source = task({ id: 'src', archived: true })
    const clone = cloneTaskSubtree(source, false)
    expect(clone.archived).toBe(false)
  })

  it('clears archived on descendants', () => {
    const source = task({
      id: 'root',
      subtasks: [task({ id: 'child', archived: true, title: 'Archived Child' })]
    })
    const clone = cloneTaskSubtree(source, true)
    expect(clone.subtasks[0].archived).toBe(false)
  })

  it('produces empty subtasks when includeSubtasks is false', () => {
    const source = task({
      id: 'root',
      subtasks: [task({ id: 'a' }), task({ id: 'b' })]
    })
    const clone = cloneTaskSubtree(source, false)
    expect(clone.subtasks).toEqual([])
  })

  it('clones full subtree with unique ids and no file paths', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      filePath: 'root.md',
      subtasks: [
        task({ id: 'a', title: 'A', filePath: 'a.md', subtasks: [task({ id: 'a1', title: 'A1', filePath: 'a1.md' })] }),
        task({ id: 'b', title: 'B', filePath: 'b.md' })
      ]
    })
    const clone = cloneTaskSubtree(source, true)

    // All IDs are unique
    const allIds = new Set<string>()
    const walk = (t: Task) => {
      expect(allIds.has(t.id)).toBe(false)
      allIds.add(t.id)
      expect(t.filePath).toBeUndefined()
      t.subtasks.forEach(walk)
    }
    walk(clone)
    expect(allIds.size).toBe(4)

    // Structure preserved
    expect(clone.subtasks).toHaveLength(2)
    expect(clone.subtasks[0].subtasks).toHaveLength(1)
    expect(clone.subtasks[1].subtasks).toHaveLength(0)
  })

  it('appends (copy) to descendant titles but not root', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      subtasks: [
        task({ id: 'a', title: 'Sub A', subtasks: [task({ id: 'a1', title: 'Deep' })] })
      ]
    })
    const clone = cloneTaskSubtree(source, true)
    expect(clone.title).toBe('Root')
    expect(clone.subtasks[0].title).toBe('Sub A (copy)')
    expect(clone.subtasks[0].subtasks[0].title).toBe('Deep (copy)')
  })

  it('remaps internal dependencies to new ids', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      subtasks: [
        task({ id: 'a', title: 'A', dependencies: ['b'] }),
        task({ id: 'b', title: 'B', dependencies: [] })
      ]
    })
    const clone = cloneTaskSubtree(source, true)

    const newA = clone.subtasks[0]
    const newB = clone.subtasks[1]
    expect(newA.dependencies).toEqual([newB.id])
    expect(newA.dependencies[0]).not.toBe('b')
  })

  it('preserves external dependencies unchanged', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      subtasks: [
        task({ id: 'a', title: 'A', dependencies: ['external-task-id'] })
      ]
    })
    const clone = cloneTaskSubtree(source, true)
    expect(clone.subtasks[0].dependencies).toEqual(['external-task-id'])
  })

  it('removes self-referencing dependencies', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      dependencies: ['root']
    })
    const clone = cloneTaskSubtree(source, true)
    expect(clone.dependencies).toEqual([])
  })

  it('collapses duplicate dependencies after remap', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      subtasks: [
        task({ id: 'a', title: 'A', dependencies: ['b', 'b'] }),
        task({ id: 'b', title: 'B' })
      ]
    })
    const clone = cloneTaskSubtree(source, true)
    const newA = clone.subtasks[0]
    expect(newA.dependencies).toHaveLength(1)
  })

  it('does not mutate source arrays or objects', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      tags: ['foo'],
      assignees: ['Alice'],
      dependencies: ['dep1'],
      customFields: { key: 'value' },
      subtasks: [task({ id: 'a', title: 'A' })]
    })
    const originalTags = [...source.tags]
    const originalAssignees = [...source.assignees]
    const originalDeps = [...source.dependencies]
    const originalFields = { ...source.customFields }

    const clone = cloneTaskSubtree(source, true)

    // Mutate clone
    clone.tags.push('bar')
    clone.assignees.push('Bob')
    clone.dependencies.push('dep2')
    clone.customFields.newKey = 'newValue'

    // Source unchanged
    expect(source.tags).toEqual(originalTags)
    expect(source.assignees).toEqual(originalAssignees)
    expect(source.dependencies).toEqual(originalDeps)
    expect(source.customFields).toEqual(originalFields)
  })

  it('does not mutate source timeLogs or recurrence', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      timeLogs: [{ date: '2026-01-01', hours: 1, note: 'original' }],
      recurrence: { interval: 'weekly', every: 1 }
    })
    const clone = cloneTaskSubtree(source, false)

    // Mutate clone's deep structures
    clone.timeLogs![0].note = 'mutated'
    clone.recurrence!.every = 99

    // Source unchanged
    expect(source.timeLogs![0].note).toBe('original')
    expect(source.recurrence!.every).toBe(1)
  })

  it('handles cross-branch dependencies in deep trees', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      subtasks: [
        task({
          id: 'branch1',
          title: 'Branch 1',
          subtasks: [task({ id: 'leaf1', title: 'Leaf 1', dependencies: ['leaf2'] })]
        }),
        task({
          id: 'branch2',
          title: 'Branch 2',
          subtasks: [task({ id: 'leaf2', title: 'Leaf 2' })]
        })
      ]
    })
    const clone = cloneTaskSubtree(source, true)

    const newLeaf1 = clone.subtasks[0].subtasks[0]
    const newLeaf2 = clone.subtasks[1].subtasks[0]
    expect(newLeaf1.dependencies).toEqual([newLeaf2.id])
    expect(newLeaf1.dependencies[0]).not.toBe('leaf2')
  })

  it('handles mixed internal and external dependencies', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      subtasks: [
        task({ id: 'a', title: 'A', dependencies: ['b', 'external-1', 'external-2'] }),
        task({ id: 'b', title: 'B', dependencies: ['external-1'] })
      ]
    })
    const clone = cloneTaskSubtree(source, true)

    const newA = clone.subtasks[0]
    const newB = clone.subtasks[1]
    expect(newA.dependencies).toHaveLength(3)
    expect(newA.dependencies).toContain(newB.id)
    expect(newA.dependencies).toContain('external-1')
    expect(newA.dependencies).toContain('external-2')
    expect(newB.dependencies).toEqual(['external-1'])
  })

  it('preserves subtask ordering', () => {
    const source = task({
      id: 'root',
      title: 'Root',
      subtasks: [
        task({ id: 'c', title: 'C' }),
        task({ id: 'a', title: 'A' }),
        task({ id: 'b', title: 'B' })
      ]
    })
    const clone = cloneTaskSubtree(source, true)
    expect(clone.subtasks.map((s) => s.title)).toEqual(['C (copy)', 'A (copy)', 'B (copy)'])
  })
})
