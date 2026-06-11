import { describe, expect, it } from 'vitest'
import {
  defaultCalendarState,
  goToday,
  parseCalendarState,
  serializeCalendarState,
  setMode,
  shiftAnchor,
  type CalendarViewState
} from './CalendarState'
import { today } from '../../dates'
import { DEFAULT_SETTINGS, type PMSettings } from '../../types'

describe('defaultCalendarState', () => {
  it('uses the settings default view, anchored on today', () => {
    const s = defaultCalendarState(DEFAULT_SETTINGS)
    expect(s.mode).toBe('month')
    expect(s.anchor).toBe(today().toString())
  })

  it('respects a week default', () => {
    const settings: PMSettings = { ...DEFAULT_SETTINGS, defaultCalendarView: 'week' }
    expect(defaultCalendarState(settings).mode).toBe('week')
  })
})

describe('shiftAnchor', () => {
  it('moves a month forward across a year boundary', () => {
    expect(shiftAnchor({ mode: 'month', anchor: '2026-12-15' }, 1).anchor).toBe('2027-01-15')
  })

  it('moves a month backward across a year boundary', () => {
    expect(shiftAnchor({ mode: 'month', anchor: '2026-01-10' }, -1).anchor).toBe('2025-12-10')
  })

  it('moves a week forward by 7 days', () => {
    expect(shiftAnchor({ mode: 'week', anchor: '2026-06-11' }, 1).anchor).toBe('2026-06-18')
  })

  it('moves a week backward by 7 days', () => {
    expect(shiftAnchor({ mode: 'week', anchor: '2026-06-11' }, -1).anchor).toBe('2026-06-04')
  })

  it('preserves the mode', () => {
    expect(shiftAnchor({ mode: 'week', anchor: '2026-06-11' }, 1).mode).toBe('week')
  })
})

describe('setMode', () => {
  it('switches mode while preserving the anchor', () => {
    expect(setMode({ mode: 'month', anchor: '2026-06-11' }, 'week')).toEqual({ mode: 'week', anchor: '2026-06-11' })
  })
})

describe('goToday', () => {
  it('re-anchors on today while preserving the mode', () => {
    const s = goToday({ mode: 'week', anchor: '2020-01-01' })
    expect(s.anchor).toBe(today().toString())
    expect(s.mode).toBe('week')
  })
})

describe('parseCalendarState / serializeCalendarState', () => {
  it('round-trips valid state', () => {
    const s: CalendarViewState = { mode: 'week', anchor: '2026-06-11' }
    expect(parseCalendarState(serializeCalendarState(s))).toEqual(s)
  })

  it('serializes to a plain object', () => {
    expect(serializeCalendarState({ mode: 'month', anchor: '2026-06-11' })).toEqual({
      mode: 'month',
      anchor: '2026-06-11'
    })
  })

  it('falls back to month for an invalid mode', () => {
    const s = parseCalendarState({ mode: 'bad', anchor: '2026-06-11' })
    expect(s.mode).toBe('month')
    expect(s.anchor).toBe('2026-06-11')
  })

  it('falls back to today for an invalid anchor', () => {
    const s = parseCalendarState({ mode: 'week', anchor: 'not-a-date' })
    expect(s.anchor).toBe(today().toString())
    expect(s.mode).toBe('week')
  })

  it('falls back fully for null or undefined', () => {
    const expected = { mode: 'month', anchor: today().toString() }
    expect(parseCalendarState(null)).toEqual(expected)
    expect(parseCalendarState(undefined)).toEqual(expected)
  })
})
