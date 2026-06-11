import { describe, expect, it } from 'vitest'
import {
  applyTaskFilter,
  applyTaskFilterFlat,
  applyTaskFilterPromote,
  countActiveFilters,
  isFilterActive,
  matchesFilter,
  sanitizeCustomFieldFilter
} from './TaskFilter'
import { flattenTasks } from './TaskTreeOps'
import { DEFAULT_STATUSES, makeDefaultFilter, makeTask, type CustomFieldDef, type FilterState, type Task } from '../types'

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

// ─── Custom-field fixtures ──────────────────────────────────────────────────

const cfDefs: CustomFieldDef[] = [
  { id: 'cf-select', name: 'Severity', type: 'select', options: ['low', 'medium', 'high'] },
  { id: 'cf-multi', name: 'Tags2', type: 'multiselect', options: ['a', 'b', 'c'] },
  { id: 'cf-person', name: 'Owner', type: 'person' },
  { id: 'cf-check', name: 'Blocked', type: 'checkbox' }
]

// ─── Custom-field filter tests ──────────────────────────────────────────────

describe('matchesFilter — custom fields', () => {
  it('matches select field with intersection', () => {
    const t = task({ id: 's1', customFields: { 'cf-select': 'high' } })
    expect(matchesFilter(t, filter({ customFields: { 'cf-select': ['high'] } }), [], cfDefs)).toBe(true)
    expect(matchesFilter(t, filter({ customFields: { 'cf-select': ['low'] } }), [], cfDefs)).toBe(false)
    expect(matchesFilter(t, filter({ customFields: { 'cf-select': ['low', 'high'] } }), [], cfDefs)).toBe(true)
  })

  it('matches multiselect field with any-overlap', () => {
    const t = task({ id: 'm1', customFields: { 'cf-multi': ['a', 'c'] } })
    expect(matchesFilter(t, filter({ customFields: { 'cf-multi': ['b'] } }), [], cfDefs)).toBe(false)
    expect(matchesFilter(t, filter({ customFields: { 'cf-multi': ['c'] } }), [], cfDefs)).toBe(true)
    expect(matchesFilter(t, filter({ customFields: { 'cf-multi': ['a', 'b'] } }), [], cfDefs)).toBe(true)
  })

  it('matches person field (single string on task)', () => {
    const t = task({ id: 'p1', customFields: { 'cf-person': 'Alice' } })
    expect(matchesFilter(t, filter({ customFields: { 'cf-person': ['Alice'] } }), [], cfDefs)).toBe(true)
    expect(matchesFilter(t, filter({ customFields: { 'cf-person': ['Bob'] } }), [], cfDefs)).toBe(false)
  })

  it('matches checkbox field', () => {
    const checked = task({ id: 'c1', customFields: { 'cf-check': true } })
    const unchecked = task({ id: 'c2', customFields: { 'cf-check': false } })
    const missing = task({ id: 'c3', customFields: {} })

    expect(matchesFilter(checked, filter({ customFields: { 'cf-check': true } }), [], cfDefs)).toBe(true)
    expect(matchesFilter(checked, filter({ customFields: { 'cf-check': false } }), [], cfDefs)).toBe(false)
    expect(matchesFilter(unchecked, filter({ customFields: { 'cf-check': false } }), [], cfDefs)).toBe(true)
    expect(matchesFilter(unchecked, filter({ customFields: { 'cf-check': true } }), [], cfDefs)).toBe(false)
    // missing task value treated as false
    expect(matchesFilter(missing, filter({ customFields: { 'cf-check': false } }), [], cfDefs)).toBe(true)
    expect(matchesFilter(missing, filter({ customFields: { 'cf-check': true } }), [], cfDefs)).toBe(false)
  })

  it('skips filter when value is null (no constraint)', () => {
    const t = task({ id: 'n1', customFields: { 'cf-select': 'high' } })
    expect(matchesFilter(t, filter({ customFields: { 'cf-select': null } }), [], cfDefs)).toBe(true)
  })

  it('skips filter when value is empty array', () => {
    const t = task({ id: 'e1', customFields: { 'cf-select': 'high' } })
    expect(matchesFilter(t, filter({ customFields: { 'cf-select': [] } }), [], cfDefs)).toBe(true)
  })

  it('combines custom field filters with built-in filters', () => {
    const t = task({ id: 'combo', status: 'in-progress', customFields: { 'cf-select': 'high' } })
    expect(matchesFilter(t, filter({ statuses: ['in-progress'], customFields: { 'cf-select': ['high'] } }), [], cfDefs)).toBe(true)
    expect(matchesFilter(t, filter({ statuses: ['done'], customFields: { 'cf-select': ['high'] } }), [], cfDefs)).toBe(false)
    expect(matchesFilter(t, filter({ statuses: ['in-progress'], customFields: { 'cf-select': ['low'] } }), [], cfDefs)).toBe(false)
  })
})

describe('graceful degradation — custom fields', () => {
  it('skips filter entries whose field def was deleted', () => {
    const t = task({ id: 'gd1', customFields: { 'deleted-field': 'value' } })
    // 'deleted-field' is not in cfDefs → skipped → task passes
    expect(matchesFilter(t, filter({ customFields: { 'deleted-field': ['value'] } }), [], cfDefs)).toBe(true)
  })

  it('skips filter entries when field type changed (boolean for a select field)', () => {
    const t = task({ id: 'gd2', customFields: { 'cf-select': 'high' } })
    // cf-select is type 'select' but filter value is boolean → type mismatch → skip
    expect(matchesFilter(t, filter({ customFields: { 'cf-select': true } }), [], cfDefs)).toBe(true)
  })

  it('skips filter entries when field type changed (array for a checkbox field)', () => {
    const t = task({ id: 'gd3', customFields: { 'cf-check': true } })
    // cf-check is type 'checkbox' but filter value is array → type mismatch → skip
    expect(matchesFilter(t, filter({ customFields: { 'cf-check': ['yes'] } }), [], cfDefs)).toBe(true)
  })

  it('works when no customFieldDefs are passed (empty array)', () => {
    const t = task({ id: 'gd4', customFields: { 'cf-select': 'high' } })
    // No defs → all custom field entries skipped → task passes
    expect(matchesFilter(t, filter({ customFields: { 'cf-select': ['high'] } }), [], [])).toBe(true)
  })

  it('applyTaskFilterPromote degrades gracefully with stale custom field filter', () => {
    const tasks = [
      task({ id: 'root', status: 'todo', customFields: { 'cf-select': 'high' } })
    ]
    // 'deleted-field' doesn't exist → skipped → all tasks match
    const out = applyTaskFilterPromote(
      tasks,
      filter({ customFields: { 'deleted-field': ['x'] } }),
      DEFAULT_STATUSES,
      cfDefs
    )
    expect(out.map((t) => t.id)).toEqual(['root'])
  })

  it('applyTaskFilterFlat filters custom fields correctly', () => {
    const tasks = [
      task({ id: 'a', customFields: { 'cf-select': 'high' } }),
      task({ id: 'b', customFields: { 'cf-select': 'low' } })
    ]
    const flat = flattenTasks(tasks)
    const out = applyTaskFilterFlat(flat, filter({ customFields: { 'cf-select': ['high'] } }), DEFAULT_STATUSES, cfDefs)
    expect(out.map((f) => f.task.id)).toEqual(['a'])
  })
})

describe('isFilterActive — custom fields', () => {
  it('returns true when a custom field string-array filter has entries', () => {
    expect(isFilterActive(filter({ customFields: { 'cf-select': ['high'] } }))).toBe(true)
  })

  it('returns true when a custom field checkbox filter is set', () => {
    expect(isFilterActive(filter({ customFields: { 'cf-check': true } }))).toBe(true)
    expect(isFilterActive(filter({ customFields: { 'cf-check': false } }))).toBe(true)
  })

  it('returns false for null or empty-array custom field filters', () => {
    expect(isFilterActive(filter({ customFields: { 'cf-select': null } }))).toBe(false)
    expect(isFilterActive(filter({ customFields: { 'cf-select': [] } }))).toBe(false)
  })
})

describe('countActiveFilters — custom fields', () => {
  it('counts each active custom field filter', () => {
    expect(
      countActiveFilters(
        filter({
          customFields: {
            'cf-select': ['high'],
            'cf-check': true,
            'cf-multi': [],
            'cf-person': null
          }
        })
      )
    ).toBe(2) // only 'cf-select' and 'cf-check' are active
  })
})

describe('sanitizeCustomFieldFilter', () => {
  it('drops entries for deleted field defs', () => {
    const result = sanitizeCustomFieldFilter({ 'deleted-field': ['x'] }, cfDefs)
    expect(result).toEqual({})
  })

  it('drops entries with wrong value type', () => {
    const result = sanitizeCustomFieldFilter(
      { 'cf-select': true, 'cf-check': ['yes'] },
      cfDefs
    )
    expect(result).toEqual({})
  })

  it('keeps valid entries', () => {
    const result = sanitizeCustomFieldFilter(
      {
        'cf-select': ['high'],
        'cf-multi': ['a', 'b'],
        'cf-person': ['Alice'],
        'cf-check': true
      },
      cfDefs
    )
    expect(result).toEqual({
      'cf-select': ['high'],
      'cf-multi': ['a', 'b'],
      'cf-person': ['Alice'],
      'cf-check': true
    })
  })

  it('drops empty arrays', () => {
    const result = sanitizeCustomFieldFilter({ 'cf-select': [] }, cfDefs)
    expect(result).toEqual({})
  })

  it('handles undefined input', () => {
    const result = sanitizeCustomFieldFilter(undefined, cfDefs)
    expect(result).toEqual({})
  })
})
