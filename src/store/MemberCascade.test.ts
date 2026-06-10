import { describe, expect, it } from 'vitest'
import { cascadeMemberRename, cascadeMemberDelete } from './MemberCascade'
import { makeProject, makeTask, makeDefaultFilter, type Project, type Task } from '../types'

function projectWith(overrides: Partial<Project>): Project {
  return { ...makeProject('Test', 'Projects/Test.md'), ...overrides }
}

function task(overrides: Partial<Task> & { id: string }): Task {
  return makeTask(overrides)
}

describe('cascadeMemberRename', () => {
  it('renames in task assignees', () => {
    const p = projectWith({
      tasks: [task({ id: 't1', assignees: ['Alice', 'Charlie'] })]
    })
    expect(cascadeMemberRename(p, 'Alice', 'Bob')).toBe(true)
    expect(p.tasks[0].assignees).toEqual(['Bob', 'Charlie'])
  })

  it('deduplicates when new name already present in assignees', () => {
    const p = projectWith({
      tasks: [task({ id: 't1', assignees: ['Alice', 'Bob'] })]
    })
    expect(cascadeMemberRename(p, 'Alice', 'Bob')).toBe(true)
    expect(p.tasks[0].assignees).toEqual(['Bob'])
  })

  it('renames in person custom fields', () => {
    const p = projectWith({
      customFields: [{ id: 'cf1', name: 'Reviewer', type: 'person' }],
      tasks: [task({ id: 't1', customFields: { cf1: 'Alice' } })]
    })
    expect(cascadeMemberRename(p, 'Alice', 'Bob')).toBe(true)
    expect(p.tasks[0].customFields.cf1).toBe('Bob')
  })

  it('does not touch non-person custom fields', () => {
    const p = projectWith({
      customFields: [{ id: 'cf1', name: 'Note', type: 'text' }],
      tasks: [task({ id: 't1', customFields: { cf1: 'Alice' } })]
    })
    expect(cascadeMemberRename(p, 'Alice', 'Bob')).toBe(false)
    expect(p.tasks[0].customFields.cf1).toBe('Alice')
  })

  it('renames in saved view filter assignees', () => {
    const p = projectWith({
      savedViews: [
        {
          id: 'v1',
          name: 'My View',
          filter: { ...makeDefaultFilter(), assignees: ['Alice', 'Charlie'] },
          sortKey: 'title',
          sortDir: 'asc'
        }
      ]
    })
    expect(cascadeMemberRename(p, 'Alice', 'Bob')).toBe(true)
    expect(p.savedViews[0].filter.assignees).toEqual(['Bob', 'Charlie'])
  })

  it('deduplicates in saved view filter assignees', () => {
    const p = projectWith({
      savedViews: [
        {
          id: 'v1',
          name: 'My View',
          filter: { ...makeDefaultFilter(), assignees: ['Alice', 'Bob'] },
          sortKey: 'title',
          sortDir: 'asc'
        }
      ]
    })
    expect(cascadeMemberRename(p, 'Alice', 'Bob')).toBe(true)
    expect(p.savedViews[0].filter.assignees).toEqual(['Bob'])
  })

  it('renames in teamMembers', () => {
    const p = projectWith({ teamMembers: ['Alice', 'Charlie'] })
    expect(cascadeMemberRename(p, 'Alice', 'Bob')).toBe(true)
    expect(p.teamMembers).toEqual(['Bob', 'Charlie'])
  })

  it('deduplicates in teamMembers', () => {
    const p = projectWith({ teamMembers: ['Alice', 'Bob'] })
    expect(cascadeMemberRename(p, 'Alice', 'Bob')).toBe(true)
    expect(p.teamMembers).toEqual(['Bob'])
  })

  it('renames in subtask assignees', () => {
    const parent = task({ id: 'p1', assignees: [] })
    parent.subtasks = [task({ id: 's1', assignees: ['Alice'] })]
    const p = projectWith({ tasks: [parent] })
    expect(cascadeMemberRename(p, 'Alice', 'Bob')).toBe(true)
    expect(p.tasks[0].subtasks[0].assignees).toEqual(['Bob'])
  })

  it('updates updatedAt on modified tasks', () => {
    const t = task({ id: 't1', assignees: ['Alice'] })
    t.updatedAt = '2000-01-01T00:00:00.000Z'
    const p = projectWith({ tasks: [t] })
    cascadeMemberRename(p, 'Alice', 'Bob')
    expect(p.tasks[0].updatedAt).not.toBe('2000-01-01T00:00:00.000Z')
  })

  it('returns false when name not found', () => {
    const p = projectWith({
      tasks: [task({ id: 't1', assignees: ['Charlie'] })],
      teamMembers: ['Charlie']
    })
    expect(cascadeMemberRename(p, 'Alice', 'Bob')).toBe(false)
  })

  it('returns false for empty oldName', () => {
    const p = projectWith({ tasks: [task({ id: 't1', assignees: ['Alice'] })] })
    expect(cascadeMemberRename(p, '', 'Bob')).toBe(false)
  })

  it('returns false for empty newName', () => {
    const p = projectWith({ tasks: [task({ id: 't1', assignees: ['Alice'] })] })
    expect(cascadeMemberRename(p, 'Alice', '')).toBe(false)
  })

  it('returns false when oldName equals newName', () => {
    const p = projectWith({ tasks: [task({ id: 't1', assignees: ['Alice'] })] })
    expect(cascadeMemberRename(p, 'Alice', 'Alice')).toBe(false)
  })
})

describe('cascadeMemberDelete', () => {
  it('removes from task assignees', () => {
    const p = projectWith({
      tasks: [task({ id: 't1', assignees: ['Alice', 'Bob'] })]
    })
    expect(cascadeMemberDelete(p, 'Alice')).toBe(true)
    expect(p.tasks[0].assignees).toEqual(['Bob'])
  })

  it('clears person custom field value', () => {
    const p = projectWith({
      customFields: [{ id: 'cf1', name: 'Reviewer', type: 'person' }],
      tasks: [task({ id: 't1', customFields: { cf1: 'Alice' } })]
    })
    expect(cascadeMemberDelete(p, 'Alice')).toBe(true)
    expect(p.tasks[0].customFields.cf1).toBe('')
  })

  it('does not touch non-person custom fields', () => {
    const p = projectWith({
      customFields: [{ id: 'cf1', name: 'Note', type: 'text' }],
      tasks: [task({ id: 't1', customFields: { cf1: 'Alice' } })]
    })
    expect(cascadeMemberDelete(p, 'Alice')).toBe(false)
    expect(p.tasks[0].customFields.cf1).toBe('Alice')
  })

  it('removes from saved view filter assignees', () => {
    const p = projectWith({
      savedViews: [
        {
          id: 'v1',
          name: 'My View',
          filter: { ...makeDefaultFilter(), assignees: ['Alice', 'Bob'] },
          sortKey: 'title',
          sortDir: 'asc'
        }
      ]
    })
    expect(cascadeMemberDelete(p, 'Alice')).toBe(true)
    expect(p.savedViews[0].filter.assignees).toEqual(['Bob'])
  })

  it('removes from teamMembers', () => {
    const p = projectWith({ teamMembers: ['Alice', 'Bob'] })
    expect(cascadeMemberDelete(p, 'Alice')).toBe(true)
    expect(p.teamMembers).toEqual(['Bob'])
  })

  it('removes from subtask assignees', () => {
    const parent = task({ id: 'p1', assignees: [] })
    parent.subtasks = [task({ id: 's1', assignees: ['Alice', 'Bob'] })]
    const p = projectWith({ tasks: [parent] })
    expect(cascadeMemberDelete(p, 'Alice')).toBe(true)
    expect(p.tasks[0].subtasks[0].assignees).toEqual(['Bob'])
  })

  it('updates updatedAt on modified tasks', () => {
    const t = task({ id: 't1', assignees: ['Alice'] })
    t.updatedAt = '2000-01-01T00:00:00.000Z'
    const p = projectWith({ tasks: [t] })
    cascadeMemberDelete(p, 'Alice')
    expect(p.tasks[0].updatedAt).not.toBe('2000-01-01T00:00:00.000Z')
  })

  it('returns false when name not found', () => {
    const p = projectWith({
      tasks: [task({ id: 't1', assignees: ['Bob'] })],
      teamMembers: ['Bob']
    })
    expect(cascadeMemberDelete(p, 'Alice')).toBe(false)
  })

  it('returns false for empty name', () => {
    const p = projectWith({ tasks: [task({ id: 't1', assignees: ['Alice'] })] })
    expect(cascadeMemberDelete(p, '')).toBe(false)
  })
})
