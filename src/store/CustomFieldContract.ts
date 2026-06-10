import type { CustomFieldDef, Task } from '../types'

/**
 * Runtime contract for constrained custom field types: select, multiselect, person.
 *
 * Policy: **Preserve** — invalid values stay in the data model as-is.
 * No silent mutation on load, no data loss. The UI surfaces the current value
 * faithfully but only allows valid values to be written through edits.
 */

const CONSTRAINED_TYPES = ['select', 'multiselect', 'person'] as const

function isConstrained(def: CustomFieldDef): boolean {
  return (CONSTRAINED_TYPES as readonly string[]).includes(def.type)
}

/**
 * Fix the *shape* of a value without changing its *content*.
 * Only operates on select / multiselect / person; returns `raw` for other types.
 */
export function normalizeValue(def: CustomFieldDef, raw: unknown): unknown {
  switch (def.type) {
    case 'select':
    case 'person':
      if (raw === undefined || raw === null) return ''
      return typeof raw === 'string' ? raw : String(raw)

    case 'multiselect':
      if (raw === undefined || raw === null) return []
      if (Array.isArray(raw)) return raw.map((v) => (typeof v === 'string' ? v : String(v)))
      return [typeof raw === 'string' ? raw : String(raw)]

    default:
      return raw
  }
}

/**
 * Whether a (normalized) value is valid per the definition.
 * - select: empty string or a value in `options`
 * - multiselect: array where every element is in `options`
 * - person: always valid (any string)
 */
export function isValidValue(def: CustomFieldDef, value: unknown): boolean {
  switch (def.type) {
    case 'select':
      return value === '' || (def.options ?? []).includes(value as string)

    case 'multiselect':
      if (!Array.isArray(value)) return false
      return value.every((v) => (def.options ?? []).includes(v))

    case 'person':
      return typeof value === 'string'

    default:
      return true
  }
}

/**
 * Format a value for display. Handles select, multiselect, person.
 * For other types, falls back to a generic stringification.
 */
export function displayValue(def: CustomFieldDef, value: unknown): string {
  if (value === undefined || value === null || value === '') return ''

  switch (def.type) {
    case 'select':
    case 'person':
      return typeof value === 'string' ? value : String(value)

    case 'multiselect':
      if (Array.isArray(value)) return value.map((v) => String(v)).join(', ')
      return String(value)

    default: {
      // Fallback for non-constrained types
      if (typeof value === 'string') return value
      if (typeof value === 'number' || typeof value === 'boolean') return String(value)
      if (Array.isArray(value)) return value.map((v) => String(v)).join(', ')
      return ''
    }
  }
}

/**
 * Deep-copy a customFields map.
 * Spreads primitives, clones arrays (multiselect values).
 */
export function cloneCustomFields(src: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(src)) {
    const val = src[key]
    out[key] = Array.isArray(val) ? [...val] : val
  }
  return out
}

/**
 * Normalize all constrained field values on a task against its project's defs.
 * Call after both the task and the project's CustomFieldDef[] are hydrated.
 * Only fixes shape (via normalizeValue); never alters content.
 */
export function normalizeCustomFields(task: Task, defs: CustomFieldDef[]): void {
  for (const def of defs) {
    if (!isConstrained(def)) continue
    const raw = task.customFields[def.id]
    if (raw === undefined) continue
    task.customFields[def.id] = normalizeValue(def, raw)
  }
}

/** Recursively normalize an entire task tree (top-level tasks + nested subtasks). */
export function normalizeTaskTree(tasks: Task[], defs: CustomFieldDef[]): void {
  for (const t of tasks) {
    normalizeCustomFields(t, defs)
    if (t.subtasks.length) normalizeTaskTree(t.subtasks, defs)
  }
}
