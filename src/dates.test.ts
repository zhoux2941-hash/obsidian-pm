import { describe, expect, it } from 'vitest'
import { Temporal, isWorkingDay, addWorkingDays, snapToWorkingDay, workingDaysInSpan, type WorkdayConfig } from './dates'

// Anchor week (2026-01-01 is a Thursday):
//   2026-01-05 Mon, 01-06 Tue, 01-07 Wed, 01-08 Thu, 01-09 Fri, 01-10 Sat, 01-11 Sun, 01-12 Mon
const d = (s: string) => Temporal.PlainDate.from(s)

const mf: WorkdayConfig = { workingWeekdays: [1, 2, 3, 4, 5], restDays: [] }
const all7: WorkdayConfig = { workingWeekdays: [1, 2, 3, 4, 5, 6, 7], restDays: [] }
const empty: WorkdayConfig = { workingWeekdays: [], restDays: [] }

describe('isWorkingDay', () => {
  it('is true for a weekday under Mon-Fri', () => {
    expect(isWorkingDay(d('2026-01-05'), mf)).toBe(true)
  })

  it('is false on Saturday and Sunday under Mon-Fri', () => {
    expect(isWorkingDay(d('2026-01-10'), mf)).toBe(false)
    expect(isWorkingDay(d('2026-01-11'), mf)).toBe(false)
  })

  it('is false on a rest day even if the weekday is enabled', () => {
    const cfg: WorkdayConfig = { workingWeekdays: [1, 2, 3, 4, 5], restDays: ['2026-01-07'] }
    expect(isWorkingDay(d('2026-01-07'), cfg)).toBe(false)
  })

  it('respects a custom weekend-working schedule', () => {
    const cfg: WorkdayConfig = { workingWeekdays: [6, 7], restDays: [] }
    expect(isWorkingDay(d('2026-01-10'), cfg)).toBe(true) // Sat
    expect(isWorkingDay(d('2026-01-05'), cfg)).toBe(false) // Mon
  })

  it('treats every day as working when all 7 are enabled', () => {
    expect(isWorkingDay(d('2026-01-10'), all7)).toBe(true)
  })
})

describe('addWorkingDays', () => {
  it('steps Friday +1 to Monday', () => {
    expect(addWorkingDays(d('2026-01-09'), 1, mf).toString()).toBe('2026-01-12')
  })

  it('steps Monday -1 back to the previous Friday', () => {
    expect(addWorkingDays(d('2026-01-12'), -1, mf).toString()).toBe('2026-01-09')
  })

  it('skips a rest day while counting', () => {
    const cfg: WorkdayConfig = { workingWeekdays: [1, 2, 3, 4, 5], restDays: ['2026-01-07'] }
    // Tue +1 working day skips Wed (rest) and lands on Thu.
    expect(addWorkingDays(d('2026-01-06'), 1, cfg).toString()).toBe('2026-01-08')
  })

  it('returns the same date for n === 0', () => {
    expect(addWorkingDays(d('2026-01-05'), 0, mf).toString()).toBe('2026-01-05')
  })

  it('degrades to plain calendar arithmetic when no weekdays are configured', () => {
    expect(addWorkingDays(d('2026-01-10'), 1, empty).toString()).toBe('2026-01-11')
  })

  it('matches calendar arithmetic under an all-7-day config', () => {
    expect(addWorkingDays(d('2026-01-05'), 5, all7).toString()).toBe('2026-01-10')
  })

  it('crosses a month boundary, skipping the weekend', () => {
    // 2026-01-30 is a Friday → +1 working day is Mon 2026-02-02.
    expect(addWorkingDays(d('2026-01-30'), 1, mf).toString()).toBe('2026-02-02')
  })

  it('crosses a year boundary', () => {
    // 2026-12-31 is a Thursday → +1 working day is Fri 2027-01-01.
    expect(addWorkingDays(d('2026-12-31'), 1, mf).toString()).toBe('2027-01-01')
  })

  it('skips several consecutive rest days plus the weekend', () => {
    const cfg: WorkdayConfig = { workingWeekdays: [1, 2, 3, 4, 5], restDays: ['2026-01-08', '2026-01-09'] }
    // Wed +1: Thu & Fri are rest, Sat/Sun off → Mon 2026-01-12.
    expect(addWorkingDays(d('2026-01-07'), 1, cfg).toString()).toBe('2026-01-12')
  })
})

describe('snapToWorkingDay', () => {
  it('snaps a Saturday forward to Monday', () => {
    expect(snapToWorkingDay(d('2026-01-10'), mf, 1).toString()).toBe('2026-01-12')
  })

  it('snaps a Saturday backward to Friday', () => {
    expect(snapToWorkingDay(d('2026-01-10'), mf, -1).toString()).toBe('2026-01-09')
  })

  it('leaves a working day unchanged', () => {
    expect(snapToWorkingDay(d('2026-01-05'), mf, 1).toString()).toBe('2026-01-05')
  })

  it('defaults to forward direction', () => {
    expect(snapToWorkingDay(d('2026-01-11'), mf).toString()).toBe('2026-01-12')
  })

  it('snaps off a rest day', () => {
    const cfg: WorkdayConfig = { workingWeekdays: [1, 2, 3, 4, 5], restDays: ['2026-01-05'] }
    expect(snapToWorkingDay(d('2026-01-05'), cfg, 1).toString()).toBe('2026-01-06')
  })
})

describe('workingDaysInSpan', () => {
  it('counts working days across a weekend', () => {
    // Mon 01-05 .. Mon 01-12 inclusive: Mon-Fri (5) + Mon (1) = 6.
    expect(workingDaysInSpan(d('2026-01-05'), d('2026-01-12'), mf)).toBe(6)
  })

  it('counts a single working day as 1', () => {
    expect(workingDaysInSpan(d('2026-01-05'), d('2026-01-05'), mf)).toBe(1)
  })

  it('counts a single non-working day as 0', () => {
    expect(workingDaysInSpan(d('2026-01-10'), d('2026-01-10'), mf)).toBe(0)
  })

  it('returns 0 when end is before start', () => {
    expect(workingDaysInSpan(d('2026-01-12'), d('2026-01-05'), mf)).toBe(0)
  })

  it('excludes rest days from the count', () => {
    const cfg: WorkdayConfig = { workingWeekdays: [1, 2, 3, 4, 5], restDays: ['2026-01-07'] }
    // Mon..Fri is 5 weekdays minus the Wed rest day = 4.
    expect(workingDaysInSpan(d('2026-01-05'), d('2026-01-09'), cfg)).toBe(4)
  })

  it('counts every day under an all-7-day config', () => {
    expect(workingDaysInSpan(d('2026-01-05'), d('2026-01-11'), all7)).toBe(7)
  })
})
