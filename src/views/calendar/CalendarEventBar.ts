import type { Task, PriorityConfig, StatusConfig } from '../../types'
import { getPriorityConfig, isTaskOverdue } from '../../utils'
import type { EventSegment } from './CalendarLayout'

export interface EventSegmentContext {
  priorities: PriorityConfig[]
  statuses: StatusConfig[]
  onClick: (task: Task) => void
  onContextMenu: (task: Task, e: MouseEvent) => void
  onDragStart: (task: Task) => void
  onDragEnd: () => void
}

/**
 * Render one laid-out segment into a week's event layer. Tasks become spanning
 * bars (priority-tinted, with continuation rounding); milestones become a
 * single-column diamond marker. The element is placed via CSS grid using the
 * segment's column span and lane.
 */
export function renderEventSegment(layer: HTMLElement, seg: EventSegment, ctx: EventSegmentContext): void {
  const { task } = seg
  const el = layer.createDiv(seg.kind === 'milestone' ? 'pm-calendar-milestone' : 'pm-calendar-event-bar')
  el.style.gridColumn = `${seg.startCol + 1} / ${seg.endCol + 2}`
  el.style.gridRow = String(seg.lane + 1)

  const priority = getPriorityConfig(ctx.priorities, task.priority)
  const overdue = isTaskOverdue(task, ctx.statuses)

  if (seg.kind === 'milestone') {
    const marker = el.createDiv('pm-calendar-milestone-marker')
    if (priority) marker.style.backgroundColor = priority.color
    el.createSpan({ cls: 'pm-calendar-milestone-label', text: task.title })
    if (overdue) el.addClass('pm-calendar-milestone--overdue')
  } else {
    if (seg.continuesLeft) el.addClass('pm-calendar-event-bar--continues-left')
    if (seg.continuesRight) el.addClass('pm-calendar-event-bar--continues-right')
    if (priority) el.style.setProperty('--pm-bar-color', priority.color)
    if (overdue) el.addClass('pm-calendar-event-bar--overdue')
    el.createSpan({ cls: 'pm-calendar-event-bar-title', text: task.title })
  }

  el.draggable = true
  el.addEventListener('click', () => ctx.onClick(task))
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    ctx.onContextMenu(task, e)
  })
  el.addEventListener('dragstart', () => ctx.onDragStart(task))
  el.addEventListener('dragend', () => ctx.onDragEnd())
}
