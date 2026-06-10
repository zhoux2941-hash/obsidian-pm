import type { CustomFieldDef } from '../types'

export interface CoercedValue {
  /** Normalised value (correct JS type for the field) */
  value: string | string[]
  /** Concrete values that are not in the definition's options list (empty = all valid) */
  invalid: string[]
}

/**
 * Normalise a raw custom-field value to the correct JS type for its
 * definition and report which concrete values (if any) are not in the
 * allowed options list.
 *
 * Only person / select / multiselect are handled here; every other type
 * is returned as-is with no validation.
 */
export function coerceFieldValue(raw: unknown, def: CustomFieldDef): CoercedValue {
  switch (def.type) {
    case 'select':
      return coerceSelect(raw, def.options ?? [])
    case 'multiselect':
      return coerceMultiselect(raw, def.options ?? [])
    case 'person':
      return coercePerson(raw)
    default:
      return { value: raw as string, invalid: [] }
  }
}

function coerceSelect(raw: unknown, options: string[]): CoercedValue {
  if (raw === undefined || raw === null) return { value: '', invalid: [] }
  if (typeof raw === 'object') return { value: '', invalid: [] }
  const str = typeof raw === 'string' ? raw : String(raw)
  if (str === '') return { value: '', invalid: [] }
  const invalid = options.includes(str) ? [] : [str]
  return { value: str, invalid }
}

function coerceMultiselect(raw: unknown, options: string[]): CoercedValue {
  if (raw === undefined || raw === null) return { value: [], invalid: [] }

  let items: string[]
  if (Array.isArray(raw)) {
    items = raw.map((el) => (typeof el === 'string' ? el : String(el)))
  } else if (typeof raw === 'string' && raw !== '') {
    items = [raw]
  } else if (typeof raw === 'string') {
    return { value: [], invalid: [] }
  } else {
    items = [String(raw)]
  }

  const invalid = items.filter((v) => !options.includes(v))
  return { value: items, invalid }
}

function coercePerson(raw: unknown): CoercedValue {
  if (raw === undefined || raw === null) return { value: '', invalid: [] }
  const str = typeof raw === 'string' ? raw : String(raw)
  return { value: str, invalid: [] }
}
