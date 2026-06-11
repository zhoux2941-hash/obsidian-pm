import { describe, expect, it } from 'vitest'
import {
  applyTaskFilter,
  applyTaskFilterFlat,
  applyTaskFilterPromote,
  countActiveFilters,
  isFilterActive,
  matchesFilter
} from './TaskFilter'
import { flattenTasks } from './TaskTreeOps'
import {
  DEFAULT_STATUSES,
  makeDefaultFilter,
  makeTask,
  type CustomFieldDef,
  type FilterState,
  type Task
} from '../types'

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask(overrides)
}

function filter(overrides: Partial<FilterState> = {}): FilterState {
  return { ...makeDefaultFilter(), ...overrides }
}

describe('isFilterActive', () => {
  it('returns false for the default filter', () => {
    expect(isFilterActive(makeDefaultFilter())).toBe(false)
  })

  it('returns true when text is set', () => {
    expect(isFilterActive(filter({ text: 'foo' }))).toBe(true)
  })

  it('returns true when any list filter has entries', () => {
    expect(isFilterActive(filter({ statuses: ['todo'] }))).toBe(true)
    expect(isFilterActive(filter({ priorities: ['high'] }))).toBe(true)
    expect(isFilterActive(filter({ assignees: ['alice'] }))).toBe(true)
    expect(isFilterActive(filter({ tags: ['urgent'] }))).toBe(true)
  })

  it('returns true when dueDateFilter is not "any"', () => {
    expect(isFilterActive(filter({ dueDateFilter: 'overdue' }))).toBe(true)
  })

  it('ignores showArchived (matches legacy semantics)', () => {
    expect(isFilterActive(filter({ showArchived: true }))).toBe(false)
  })
})

describe('countActiveFilters', () => {
  it('counts each active filter once', () => {
    expect(countActiveFilters(makeDefaultFilter())).toBe(0)
    expect(
      countActiveFilters(
        filter({
          text: 'x',
          statuses: ['todo'],
          priorities: ['high'],
          assignees: ['a'],
          tags: ['t'],
          dueDateFilter: 'overdue',
          showArchived: true
        })
      )
    ).toBe(7)
  })

  it('counts showArchived', () => {
    expect(countActiveFilters(filter({ showArchived: true }))).toBe(1)
  })
})

describe('matchesFilter', () => {
  it('hides archived tasks when showArchived is false', () => {
    const t = task({ id: 'a', archived: true })
    expect(matchesFilter(t, filter())).toBe(false)
    expect(matchesFilter(t, filter({ showArchived: true }))).toBe(true)
  })

  it('matches text against title, status, priority, assignees, and tags', () => {
    const t = task({ id: 'a', title: 'Refactor parser', assignees: ['Bob'], tags: ['cleanup'] })
    expect(matchesFilter(t, filter({ text: 'parser' }))).toBe(true)
    expect(matchesFilter(t, filter({ text: 'BOB' }))).toBe(true)
    expect(matchesFilter(t, filter({ text: 'cleanup' }))).toBe(true)
    expect(matchesFilter(t, filter({ text: 'unrelated' }))).toBe(false)
  })

  it('filters by status, priority, assignees, tags', () => {
    const t = task({ id: 'a', status: 'in-progress', priority: 'high', assignees: ['Alice'], tags: ['x'] })
    expect(matchesFilter(t, filter({ statuses: ['in-progress'] }))).toBe(true)
    expect(matchesFilter(t, filter({ statuses: ['done'] }))).toBe(false)
    expect(matchesFilter(t, filter({ priorities: ['high'] }))).toBe(true)
    expect(matchesFilter(t, filter({ priorities: ['low'] }))).toBe(false)
    expect(matchesFilter(t, filter({ assignees: ['Alice'] }))).toBe(true)
    expect(matchesFilter(t, filter({ assignees: ['Bob'] }))).toBe(false)
    expect(matchesFilter(t, filter({ tags: ['x'] }))).toBe(true)
    expect(matchesFilter(t, filter({ tags: ['y'] }))).toBe(false)
  })

  it('treats no-date dueDateFilter correctly', () => {
    expect(matchesFilter(task({ id: 'a', due: '' }), filter({ dueDateFilter: 'no-date' }))).toBe(true)
    expect(matchesFilter(task({ id: 'b', due: '2026-01-01' }), filter({ dueDateFilter: 'no-date' }))).toBe(false)
  })
})

describe('applyTaskFilter (tree-shaped)', () => {
  it('keeps tasks that match and rebuilds subtask trees', () => {
    const tasks = [
      task({ id: 'a', status: 'todo', subtasks: [task({ id: 'a1', status: 'todo' })] }),
      task({ id: 'b', status: 'done' })
    ]
    const out = applyTaskFilter(tasks, filter({ statuses: ['todo'] }), DEFAULT_STATUSES)
    expect(out.map((t) => t.id)).toEqual(['a'])
    expect(out[0].subtasks.map((t) => t.id)).toEqual(['a1'])
  })

  it('drops the entire subtree when the parent is filtered out (strict tree)', () => {
    const tasks = [task({ id: 'a', status: 'done', subtasks: [task({ id: 'a1', status: 'todo' })] })]
    const out = applyTaskFilter(tasks, filter({ statuses: ['todo'] }), DEFAULT_STATUSES)
    expect(out).toEqual([])
  })

  it('does not mutate the input tree', () => {
    const child = task({ id: 'a1', status: 'done' })
    const parent = task({ id: 'a', status: 'todo', subtasks: [child] })
    const out = applyTaskFilter([parent], filter({ statuses: ['todo'] }), DEFAULT_STATUSES)
    expect(parent.subtasks).toEqual([child])
    expect(out[0].subtasks).toEqual([])
  })
})

describe('applyTaskFilterPromote', () => {
  it('lifts a matching grandchild to the slot of its dropped parent', () => {
    const tasks = [
      task({
        id: 'root',
        status: 'todo',
        subtasks: [task({ id: 'mid', status: 'done', subtasks: [task({ id: 'leaf', status: 'todo' })] })]
      })
    ]
    const out = applyTaskFilterPromote(tasks, filter({ statuses: ['todo'] }), DEFAULT_STATUSES)
    expect(out.map((t) => t.id)).toEqual(['root'])
    expect(out[0].subtasks.map((t) => t.id)).toEqual(['leaf'])
  })

  it('promotes orphans all the way to top level when ancestors are dropped', () => {
    const tasks = [
      task({
        id: 'root',
        status: 'done',
        subtasks: [task({ id: 'mid', status: 'done', subtasks: [task({ id: 'leaf', status: 'todo' })] })]
      })
    ]
    const out = applyTaskFilterPromote(tasks, filter({ statuses: ['todo'] }), DEFAULT_STATUSES)
    expect(out.map((t) => t.id)).toEqual(['leaf'])
  })

  it('preserves a promoted task’s own subtree', () => {
    const tasks = [
      task({
        id: 'root',
        status: 'done',
        subtasks: [
          task({
            id: 'mid',
            status: 'todo',
            subtasks: [task({ id: 'leaf', status: 'todo' })]
          })
        ]
      })
    ]
    const out = applyTaskFilterPromote(tasks, filter({ statuses: ['todo'] }), DEFAULT_STATUSES)
    expect(out.map((t) => t.id)).toEqual(['mid'])
    expect(out[0].subtasks.map((t) => t.id)).toEqual(['leaf'])
  })

  it('drops branches with no matching descendants', () => {
    const tasks = [
      task({ id: 'a', status: 'done', subtasks: [task({ id: 'a1', status: 'done' })] }),
      task({ id: 'b', status: 'todo' })
    ]
    const out = applyTaskFilterPromote(tasks, filter({ statuses: ['todo'] }), DEFAULT_STATUSES)
    expect(out.map((t) => t.id)).toEqual(['b'])
  })
})

describe('applyTaskFilterFlat', () => {
  it('returns only entries whose task matches', () => {
    const tasks = [task({ id: 'a', status: 'todo' }), task({ id: 'b', status: 'done' })]
    const flat = flattenTasks(tasks)
    const out = applyTaskFilterFlat(flat, filter({ statuses: ['todo'] }), DEFAULT_STATUSES)
    expect(out.map((f) => f.task.id)).toEqual(['a'])
  })

  it('respects showArchived', () => {
    const tasks = [task({ id: 'a' }), task({ id: 'b', archived: true })]
    const flat = flattenTasks(tasks)
    expect(applyTaskFilterFlat(flat, filter(), DEFAULT_STATUSES).map((f) => f.task.id)).toEqual(['a'])
    expect(applyTaskFilterFlat(flat, filter({ showArchived: true }), DEFAULT_STATUSES).map((f) => f.task.id)).toEqual([
      'a',
      'b'
    ])
  })
})

describe('custom-field filters', () => {
  const selectDef: CustomFieldDef = { id: 'env', name: 'Env', type: 'select', options: ['prod', 'staging', 'dev'] }
  const personDef: CustomFieldDef = { id: 'owner', name: 'Owner', type: 'person' }
  const multiDef: CustomFieldDef = { id: 'labels', name: 'Labels', type: 'multiselect', options: ['a', 'b', 'c'] }
  const checkDef: CustomFieldDef = { id: 'flag', name: 'Flag', type: 'checkbox' }

  it('matches a select field (OR within the field)', () => {
    const t = task({ id: 'a', customFields: { env: 'prod' } })
    expect(matchesFilter(t, filter({ customFields: { env: ['prod'] } }), DEFAULT_STATUSES, [selectDef])).toBe(true)
    expect(matchesFilter(t, filter({ customFields: { env: ['staging'] } }), DEFAULT_STATUSES, [selectDef])).toBe(false)
    expect(matchesFilter(t, filter({ customFields: { env: ['prod', 'dev'] } }), DEFAULT_STATUSES, [selectDef])).toBe(
      true
    )
  })

  it('treats an unset select value as no match', () => {
    const t = task({ id: 'a' })
    expect(matchesFilter(t, filter({ customFields: { env: ['prod'] } }), DEFAULT_STATUSES, [selectDef])).toBe(false)
  })

  it('matches a person field like a single-value select', () => {
    const t = task({ id: 'a', customFields: { owner: 'Alice' } })
    expect(matchesFilter(t, filter({ customFields: { owner: ['Alice'] } }), DEFAULT_STATUSES, [personDef])).toBe(true)
    expect(matchesFilter(t, filter({ customFields: { owner: ['Bob'] } }), DEFAULT_STATUSES, [personDef])).toBe(false)
    expect(matchesFilter(t, filter({ customFields: { owner: ['Alice', 'Bob'] } }), DEFAULT_STATUSES, [personDef])).toBe(
      true
    )
  })

  it('matches a multiselect field by intersection', () => {
    const t = task({ id: 'a', customFields: { labels: ['a', 'b'] } })
    expect(matchesFilter(t, filter({ customFields: { labels: ['b'] } }), DEFAULT_STATUSES, [multiDef])).toBe(true)
    expect(matchesFilter(t, filter({ customFields: { labels: ['c'] } }), DEFAULT_STATUSES, [multiDef])).toBe(false)
    expect(matchesFilter(t, filter({ customFields: { labels: ['c', 'a'] } }), DEFAULT_STATUSES, [multiDef])).toBe(true)
  })

  it('treats an unset multiselect value as no match', () => {
    const t = task({ id: 'a' })
    expect(matchesFilter(t, filter({ customFields: { labels: ['a'] } }), DEFAULT_STATUSES, [multiDef])).toBe(false)
  })

  it('matches a checkbox field, treating unset as false', () => {
    const checked = task({ id: 'a', customFields: { flag: true } })
    const unchecked = task({ id: 'b', customFields: { flag: false } })
    const unset = task({ id: 'c' })
    expect(matchesFilter(checked, filter({ customFields: { flag: ['true'] } }), DEFAULT_STATUSES, [checkDef])).toBe(
      true
    )
    expect(matchesFilter(checked, filter({ customFields: { flag: ['false'] } }), DEFAULT_STATUSES, [checkDef])).toBe(
      false
    )
    expect(matchesFilter(unchecked, filter({ customFields: { flag: ['false'] } }), DEFAULT_STATUSES, [checkDef])).toBe(
      true
    )
    expect(matchesFilter(unset, filter({ customFields: { flag: ['false'] } }), DEFAULT_STATUSES, [checkDef])).toBe(true)
    expect(matchesFilter(unset, filter({ customFields: { flag: ['true'] } }), DEFAULT_STATUSES, [checkDef])).toBe(false)
  })

  it('ANDs across multiple custom fields', () => {
    const t = task({ id: 'a', customFields: { env: 'prod', owner: 'Alice' } })
    const defs = [selectDef, personDef]
    expect(
      matchesFilter(t, filter({ customFields: { env: ['prod'], owner: ['Alice'] } }), DEFAULT_STATUSES, defs)
    ).toBe(true)
    expect(matchesFilter(t, filter({ customFields: { env: ['prod'], owner: ['Bob'] } }), DEFAULT_STATUSES, defs)).toBe(
      false
    )
  })

  it('ignores a filter that targets a field missing from the defs (graceful degradation)', () => {
    const t = task({ id: 'a' })
    expect(matchesFilter(t, filter({ customFields: { ghost: ['x'] } }), DEFAULT_STATUSES, [])).toBe(true)
    expect(matchesFilter(t, filter({ customFields: { ghost: ['x'] } }), DEFAULT_STATUSES, [selectDef])).toBe(true)
  })

  it('ignores an empty value list for a known field', () => {
    const t = task({ id: 'a', customFields: { env: 'staging' } })
    expect(matchesFilter(t, filter({ customFields: { env: [] } }), DEFAULT_STATUSES, [selectDef])).toBe(true)
  })

  it('counts custom-field filters in isFilterActive and countActiveFilters', () => {
    expect(isFilterActive(filter({ customFields: { env: ['prod'] } }))).toBe(true)
    expect(isFilterActive(filter({ customFields: { env: [] } }))).toBe(false)
    expect(isFilterActive(filter({ customFields: {} }))).toBe(false)
    expect(countActiveFilters(filter({ customFields: { env: ['prod'], owner: ['Alice'] } }))).toBe(2)
    expect(countActiveFilters(filter({ customFields: { env: ['prod'], owner: [] } }))).toBe(1)
  })

  it('produces identical results across tree, promote, and flat filters', () => {
    const tasks = [
      task({ id: 'a', customFields: { env: 'prod' } }),
      task({ id: 'b', customFields: { env: 'staging' } }),
      task({ id: 'c', customFields: { env: 'prod' } })
    ]
    const f = filter({ customFields: { env: ['prod'] } })
    const defs = [selectDef]
    const tree = applyTaskFilter(tasks, f, DEFAULT_STATUSES, defs).map((t) => t.id)
    const promote = applyTaskFilterPromote(tasks, f, DEFAULT_STATUSES, defs).map((t) => t.id)
    const flat = applyTaskFilterFlat(flattenTasks(tasks), f, DEFAULT_STATUSES, defs).map((ft) => ft.task.id)
    expect(tree).toEqual(['a', 'c'])
    expect(promote).toEqual(['a', 'c'])
    expect(flat).toEqual(['a', 'c'])
  })
})
