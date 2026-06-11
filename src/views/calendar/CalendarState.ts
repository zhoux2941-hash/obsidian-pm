import type { CalendarMode, PMSettings } from '../../types'
import { today, parsePlainDate } from '../../dates'

export interface CalendarViewState {
  mode: CalendarMode
  anchor: string // YYYY-MM-DD — the focused day (week mode) or any day in the focused month (month mode)
}

/** Initial state derived from settings, anchored on today. */
export function defaultCalendarState(settings: PMSettings): CalendarViewState {
  return { mode: settings.defaultCalendarView, anchor: today().toString() }
}

/**
 * Move the anchor backward (dir -1) or forward (dir 1):
 * month mode jumps a whole month, week mode jumps 7 days.
 */
export function shiftAnchor(state: CalendarViewState, dir: -1 | 1): CalendarViewState {
  const anchor = parsePlainDate(state.anchor) ?? today()
  const next = state.mode === 'month' ? anchor.add({ months: dir }) : anchor.add({ days: dir * 7 })
  return { ...state, anchor: next.toString() }
}

/** Re-anchor on today, preserving the current mode. */
export function goToday(state: CalendarViewState): CalendarViewState {
  return { ...state, anchor: today().toString() }
}

/** Switch between month and week, preserving the anchor. */
export function setMode(state: CalendarViewState, mode: CalendarMode): CalendarViewState {
  return { ...state, mode }
}

/** Parse persisted state, falling back to safe defaults on invalid data. */
export function parseCalendarState(raw: { mode?: string; anchor?: string } | null | undefined): CalendarViewState {
  const mode: CalendarMode = raw?.mode === 'week' ? 'week' : 'month'
  const anchor = typeof raw?.anchor === 'string' && parsePlainDate(raw.anchor) ? raw.anchor : today().toString()
  return { mode, anchor }
}

/** Serialize for persistence in PerProjectFilter.calendar. */
export function serializeCalendarState(state: CalendarViewState): { mode: CalendarMode; anchor: string } {
  return { mode: state.mode, anchor: state.anchor }
}
