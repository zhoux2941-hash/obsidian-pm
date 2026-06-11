import type { Task, StatusConfig, PriorityConfig } from '../../types'
import { safeAsync, getStatusConfig, getPriorityConfig, isTaskOverdue } from '../../utils'
import type { CalendarDay, TaskPlacement, WeekDayColumn } from './calendarDates'
import { getWeekdayLabels, assignTaskRows, getTaskSpanInWeek } from './calendarDates'

/* ── Types ───────────────────────────────────────────────────────── */

export interface MonthGridProps {
  grid: CalendarDay[][]
  tasks: Task[]
  statuses: StatusConfig[]
  priorities: PriorityConfig[]
  onTaskClick: (task: Task) => void
  onDrop: (taskId: string, newDate: string) => Promise<void>
}

export interface WeekGridProps {
  columns: WeekDayColumn[]
  statuses: StatusConfig[]
  priorities: PriorityConfig[]
  onTaskClick: (task: Task) => void
  onDrop: (taskId: string, newDate: string) => Promise<void>
}

/* ── Calendar card renderer ──────────────────────────────────────── */

function renderCalendarCard(
  parentEl: HTMLElement,
  task: Task,
  statuses: StatusConfig[],
  priorities: PriorityConfig[],
  span: number,
  onTaskClick: (task: Task) => void,
): HTMLElement {
  const card = parentEl.createDiv('pm-cal-card')
  card.dataset.taskId = task.id

  const statusConfig = getStatusConfig(statuses, task.status)
  if (statusConfig) {
    card.style.borderLeftColor = statusConfig.color
  }

  // Priority indicator for high/critical
  const priorityConfig = getPriorityConfig(priorities, task.priority)
  if (priorityConfig && (task.priority === 'critical' || task.priority === 'high')) {
    const bar = card.createDiv('pm-cal-card-priority-bar')
    bar.style.background = priorityConfig.color
  }

  // Milestone: diamond icon + single-cell rendering
  if (task.type === 'milestone') {
    card.addClass('pm-cal-card--milestone')
    const icon = card.createSpan({ cls: 'pm-cal-card-milestone-icon', text: '\u25C6' })
    if (statusConfig) icon.style.color = statusConfig.color
    card.createSpan({ text: task.title, cls: 'pm-cal-card-title' })

    card.addEventListener('click', () => onTaskClick(task))
    card.draggable = true
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer?.setData('text/plain', task.id)
      card.addClass('pm-cal-card--dragging')
    })
    card.addEventListener('dragend', () => {
      card.removeClass('pm-cal-card--dragging')
    })
    return card
  }

  // Title
  card.createSpan({ text: task.title, cls: 'pm-cal-card-title' })

  // Footer: compact info
  if (task.assignees.length > 0) {
    const footer = card.createSpan('pm-cal-card-footer')
    footer.setText(task.assignees.slice(0, 2).join(', '))
  }

  // Card interactions
  card.addEventListener('click', () => onTaskClick(task))
  card.draggable = true
  card.addEventListener('dragstart', (e) => {
    e.dataTransfer?.setData('text/plain', task.id)
    card.addClass('pm-cal-card--dragging')
  })
  card.addEventListener('dragend', () => {
    card.removeClass('pm-cal-card--dragging')
  })

  return card
}

/* ── Drop zone wiring ────────────────────────────────────────────── */

function wireDropZone(
  el: HTMLElement,
  date: string,
  activeClass: string,
  onDrop: (taskId: string, newDate: string) => Promise<void>,
): void {
  el.addEventListener('dragover', (e) => {
    e.preventDefault()
    el.addClass(activeClass)
  })
  el.addEventListener('dragleave', () => {
    el.removeClass(activeClass)
  })
  el.addEventListener(
    'drop',
    safeAsync(async (e: DragEvent) => {
      e.preventDefault()
      el.removeClass(activeClass)
      const taskId = e.dataTransfer?.getData('text/plain') ?? ''
      if (!taskId) return
      await onDrop(taskId, date)
    }),
  )
}

/* ── Month grid ──────────────────────────────────────────────────── */

export function renderMonthGrid(parentEl: HTMLElement, props: MonthGridProps): void {
  const wrapper = parentEl.createDiv('pm-calendar-month')
  const labels = getWeekdayLabels()

  // Header row
  const headerRow = wrapper.createDiv('pm-calendar-header-row')
  for (const label of labels) {
    headerRow.createSpan({ text: label, cls: 'pm-calendar-header-cell' })
  }

  // Grid body: 6 week rows
  const gridEl = wrapper.createDiv('pm-calendar-grid')

  for (const row of props.grid) {
    const weekRowEl = gridEl.createDiv('pm-calendar-week-row')
    const weekStart = row[0].date

    // Compute placements for this week
    const placements = assignTaskRows(props.tasks, weekStart)

    // Render day cells as the base layer
    for (let col = 0; col < 7; col++) {
      const day = row[col]
      const cellEl = weekRowEl.createDiv('pm-calendar-cell')
      if (!day.isCurrentMonth) cellEl.addClass('pm-calendar-cell--outside')
      if (day.isToday) cellEl.addClass('pm-calendar-cell--today')
      cellEl.dataset.date = day.date.toString()

      // Day number
      cellEl.createSpan({ text: String(day.date.day), cls: 'pm-calendar-day-num' })

      // Wire drop zone
      wireDropZone(cellEl, day.date.toString(), 'pm-calendar-cell--drop-target', props.onDrop)
    }

    // Overlay: render task bars using grid placement
    // Group placements by row for positioning
    const maxRow = placements.reduce((max, p) => Math.max(max, p.row), -1)

    for (const p of placements) {
      const cardEl = weekRowEl.createDiv('pm-cal-card pm-cal-bar-spanning')
      cardEl.dataset.taskId = p.task.id
      cardEl.style.gridColumn = `${p.startCol + 1} / span ${p.span}`
      cardEl.style.gridRow = `${p.row + 2}` // row 1 is the day-number row

      const statusConfig = getStatusConfig(props.statuses, p.task.status)
      if (statusConfig) {
        cardEl.style.borderLeftColor = statusConfig.color
      }

      // Milestone styling
      if (p.task.type === 'milestone') {
        cardEl.addClass('pm-cal-card--milestone')
        const icon = cardEl.createSpan({ cls: 'pm-cal-card-milestone-icon', text: '\u25C6' })
        if (statusConfig) icon.style.color = statusConfig.color
        cardEl.createSpan({ text: p.task.title, cls: 'pm-cal-card-title' })
      } else {
        const priorityConfig = getPriorityConfig(props.priorities, p.task.priority)
        if (priorityConfig && (p.task.priority === 'critical' || p.task.priority === 'high')) {
          const bar = cardEl.createDiv('pm-cal-card-priority-bar')
          bar.style.background = priorityConfig.color
        }
        cardEl.createSpan({ text: p.task.title, cls: 'pm-cal-card-title' })
      }

      // Interactions
      cardEl.addEventListener('click', () => props.onTaskClick(p.task))
      cardEl.draggable = true
      cardEl.addEventListener('dragstart', (e) => {
        e.dataTransfer?.setData('text/plain', p.task.id)
        cardEl.addClass('pm-cal-card--dragging')
      })
      cardEl.addEventListener('dragend', () => {
        cardEl.removeClass('pm-cal-card--dragging')
      })
    }
  }
}

/* ── Week grid ───────────────────────────────────────────────────── */

export function renderWeekGrid(parentEl: HTMLElement, props: WeekGridProps): void {
  const wrapper = parentEl.createDiv('pm-calendar-week')
  const labels = getWeekdayLabels()

  // Header row with day labels + numbers
  const headerRow = wrapper.createDiv('pm-calendar-week-header')
  for (let i = 0; i < props.columns.length; i++) {
    const col = props.columns[i]
    const headerCell = headerRow.createDiv('pm-calendar-week-header-cell')
    if (col.isToday) headerCell.addClass('pm-calendar-week-header-cell--today')
    headerCell.createSpan({ text: labels[i] })
    headerCell.createSpan({ text: String(col.date.day), cls: 'pm-calendar-week-day-num' })
  }

  // Body: 7 columns, tasks listed vertically in each
  const body = wrapper.createDiv('pm-calendar-week-body')

  for (const col of props.columns) {
    const colEl = body.createDiv('pm-calendar-week-col')
    colEl.dataset.date = col.date.toString()
    if (col.isToday) colEl.addClass('pm-calendar-week-col--today')

    for (const task of col.tasks) {
      renderCalendarCard(colEl, task, props.statuses, props.priorities, 1, props.onTaskClick)
    }

    // Drop zone
    wireDropZone(colEl, col.date.toString(), 'pm-calendar-week-col--drop-target', props.onDrop)
  }
}
