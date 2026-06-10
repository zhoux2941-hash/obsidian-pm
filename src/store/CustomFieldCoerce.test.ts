import { describe, expect, it } from 'vitest'
import { coerceFieldValue } from './CustomFieldCoerce'
import type { CustomFieldDef } from '../types'

const selectDef: CustomFieldDef = { id: 'env', name: 'Environment', type: 'select', options: ['dev', 'staging', 'prod'] }
const multiDef: CustomFieldDef = { id: 'labels', name: 'Labels', type: 'multiselect', options: ['bug', 'feature', 'docs'] }
const personDef: CustomFieldDef = { id: 'owner', name: 'Owner', type: 'person' }
const textDef: CustomFieldDef = { id: 'notes', name: 'Notes', type: 'text' }

describe('coerceFieldValue — select', () => {
  it('passes through a valid option', () => {
    expect(coerceFieldValue('dev', selectDef)).toEqual({ value: 'dev', invalid: [] })
  })

  it('marks a value not in options as invalid', () => {
    expect(coerceFieldValue('qa', selectDef)).toEqual({ value: 'qa', invalid: ['qa'] })
  })

  it('coerces a number to string and marks invalid if not in options', () => {
    expect(coerceFieldValue(42, selectDef)).toEqual({ value: '42', invalid: ['42'] })
  })

  it('treats empty string as valid (no selection)', () => {
    expect(coerceFieldValue('', selectDef)).toEqual({ value: '', invalid: [] })
  })

  it('treats null as empty string', () => {
    expect(coerceFieldValue(null, selectDef)).toEqual({ value: '', invalid: [] })
  })

  it('treats undefined as empty string', () => {
    expect(coerceFieldValue(undefined, selectDef)).toEqual({ value: '', invalid: [] })
  })

  it('treats an object as empty string', () => {
    expect(coerceFieldValue({ a: 1 }, selectDef)).toEqual({ value: '', invalid: [] })
  })

  it('treats an array as empty string', () => {
    expect(coerceFieldValue(['dev'], selectDef)).toEqual({ value: '', invalid: [] })
  })
})

describe('coerceFieldValue — multiselect', () => {
  it('passes through a valid array', () => {
    expect(coerceFieldValue(['bug', 'docs'], multiDef)).toEqual({ value: ['bug', 'docs'], invalid: [] })
  })

  it('reports elements not in options as invalid', () => {
    expect(coerceFieldValue(['bug', 'chore'], multiDef)).toEqual({ value: ['bug', 'chore'], invalid: ['chore'] })
  })

  it('wraps a bare string into an array', () => {
    expect(coerceFieldValue('bug', multiDef)).toEqual({ value: ['bug'], invalid: [] })
  })

  it('wraps a bare string and marks invalid if not in options', () => {
    expect(coerceFieldValue('chore', multiDef)).toEqual({ value: ['chore'], invalid: ['chore'] })
  })

  it('coerces non-string array elements to strings', () => {
    expect(coerceFieldValue([42, true], multiDef)).toEqual({ value: ['42', 'true'], invalid: ['42', 'true'] })
  })

  it('treats null as empty array', () => {
    expect(coerceFieldValue(null, multiDef)).toEqual({ value: [], invalid: [] })
  })

  it('treats undefined as empty array', () => {
    expect(coerceFieldValue(undefined, multiDef)).toEqual({ value: [], invalid: [] })
  })

  it('treats empty string as empty array', () => {
    expect(coerceFieldValue('', multiDef)).toEqual({ value: [], invalid: [] })
  })

  it('wraps a number into an array', () => {
    expect(coerceFieldValue(99, multiDef)).toEqual({ value: ['99'], invalid: ['99'] })
  })
})

describe('coerceFieldValue — person', () => {
  it('passes through a string with no invalid', () => {
    expect(coerceFieldValue('Alice', personDef)).toEqual({ value: 'Alice', invalid: [] })
  })

  it('coerces a number to string', () => {
    expect(coerceFieldValue(123, personDef)).toEqual({ value: '123', invalid: [] })
  })

  it('treats null as empty string', () => {
    expect(coerceFieldValue(null, personDef)).toEqual({ value: '', invalid: [] })
  })

  it('treats undefined as empty string', () => {
    expect(coerceFieldValue(undefined, personDef)).toEqual({ value: '', invalid: [] })
  })
})

describe('coerceFieldValue — other types (pass-through)', () => {
  it('returns raw value with no invalid for text', () => {
    expect(coerceFieldValue('hello', textDef)).toEqual({ value: 'hello', invalid: [] })
  })
})
