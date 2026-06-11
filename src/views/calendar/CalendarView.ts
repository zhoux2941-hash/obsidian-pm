import { Menu, Notice } from 'obsidian'
import type PMPlugin from '../../main'
import type { Project, Task, FilterState } from '../../types'
import { applyTaskFilterPromote } from '../../store/TaskFilter'
import { flattenTasks } from '../../store/TaskTreeOps'
import { addDays, daysBetween } from '../../store/Scheduler'
import { Temporal, today, parsePlainDate } from '../../dates'
import { formatDateShort, safeAsync } from '../../utils'
import { openTaskModal } from '../../ui/ModalFactory'
import { buildTaskContextMenu } from '../../ui/TaskContextMenu'
import { SegmentedControl } from '../../ui/primitives/SegmentedControl'
import type { SubView } from '../SubView'
import {
  buildMonthGrid,
  buildWeekDays,
  layoutWeek,
  taskDateRange,
  type EventSegment,
  type LayoutItem
} from './CalendarLayout'
import { goToday, setMode, shiftAnchor, type CalendarViewState } from './CalendarState'
import { renderEventSegment } from './CalendarEventBar'

const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export class CalendarView implements SubView {
  private dragTask: Task | null = null

  constructor(
    private container: HTMLElement,
    private project: Project,
    private plugin: PMPlugin,
    private onRefresh: () => Promise<void>,
    private filter: FilterState,
    private state: CalendarViewState,
    private onStateChange: (s: CalendarViewState) => void
  ) {}

  render(): void {
    this.container.empty()
    this.container.addClass('pm-calendar-view')
    this.renderToolbar()
    const body = this.container.createDiv('pm-calendar-body')
    if (this.state.mode === 'month') this.renderMonth(body)
    else this.renderWeek(body)
  }

  destroy(): void {
    this.dragTask = null
  }

  private anchorDate(): Temporal.PlainDate {
    return parsePlainDate(this.state.anchor) ?? today()
  }

  private updateState(next: CalendarViewState): void {
    this.state = next
    this.onStateChange(next)
    this.render()
  }

  // ─── Toolbar ───────────────────────────────────────────────────

  private renderToolbar(): void {
    const bar = this.container.createDiv('pm-calendar-toolbar')
    new SegmentedControl(bar, {
      options: [
        { id: 'month', label: 'Month' },
        { id: 'week', label: 'Week' }
      ],
      active: this.state.mode,
      onChange: (mode) => this.updateState(setMode(this.state, mode))
    })

    const nav = bar.createDiv('pm-calendar-nav')
    const prev = nav.createEl('button', { cls: 'pm-calendar-nav-btn', text: '‹' })
    prev.addEventListener('click', () => this.updateState(shiftAnchor(this.state, -1)))
    nav.createSpan({ cls: 'pm-calendar-nav-label', text: this.currentLabel() })
    const next = nav.createEl('button', { cls: 'pm-calendar-nav-btn', text: '›' })
    next.addEventListener('click', () => this.updateState(shiftAnchor(this.state, 1)))
    const todayBtn = nav.createEl('button', { cls: 'pm-calendar-today-btn', text: 'Today' })
    todayBtn.addEventListener('click', () => this.updateState(goToday(this.state)))
  }

  private currentLabel(): string {
    if (this.state.mode === 'month') return buildMonthGrid(this.anchorDate()).monthLabel
    const days = buildWeekDays(this.anchorDate())
    return `${formatDateShort(days[0].toString())} – ${formatDateShort(days[6].toString())}, ${days[6].year}`
  }

  // ─── Data ──────────────────────────────────────────────────────

  private buildItems(): LayoutItem[] {
    const statuses = this.plugin.settings.statuses
    const filtered = applyTaskFilterPromote(this.project.tasks, this.filter, statuses)
    const items: LayoutItem[] = []
    for (const { task } of flattenTasks(filtered)) {
      const range = taskDateRange(task)
      if (range) items.push({ task, range })
    }
    return items
  }

  // ─── Month layout ──────────────────────────────────────────────

  private renderMonth(body: HTMLElement): void {
    const grid = buildMonthGrid(this.anchorDate())
    const items = this.buildItems()
    const todayStr = today().toString()

    const header = body.createDiv('pm-calendar-weekday-header')
    for (const wd of WEEKDAY_NAMES) header.createSpan({ cls: 'pm-calendar-weekday', text: wd })

    const gridEl = body.createDiv('pm-calendar-grid')
    for (const week of grid.weeks) {
      const row = gridEl.createDiv('pm-calendar-week-row')
      for (const day of week) {
        const cell = row.createDiv('pm-calendar-day-cell')
        if (!grid.inMonth(day)) cell.addClass('pm-calendar-day-cell--outside')
        if (day.toString() === todayStr) cell.addClass('pm-calendar-day-cell--today')
        cell.createSpan({ cls: 'pm-calendar-day-number', text: String(day.day) })
        this.attachDropTarget(cell, day)
      }
      const layer = row.createDiv('pm-calendar-week-events')
      for (const seg of layoutWeek(week, items).segments) this.renderSegment(layer, seg)
    }
  }

  // ─── Week layout ───────────────────────────────────────────────

  private renderWeek(body: HTMLElement): void {
    const days = buildWeekDays(this.anchorDate())
    const items = this.buildItems()
    const todayStr = today().toString()

    const header = body.createDiv('pm-calendar-weekday-header')
    for (const day of days) {
      header.createSpan({ cls: 'pm-calendar-weekday', text: `${WEEKDAY_NAMES[day.dayOfWeek - 1]} ${day.day}` })
    }

    const gridEl = body.createDiv('pm-calendar-grid')
    gridEl.addClass('pm-calendar-grid--week')
    const row = gridEl.createDiv('pm-calendar-week-row')
    row.addClass('pm-calendar-week-row--week')
    for (const day of days) {
      const cell = row.createDiv('pm-calendar-day-cell')
      if (day.toString() === todayStr) cell.addClass('pm-calendar-day-cell--today')
      this.attachDropTarget(cell, day)
    }
    const layer = row.createDiv('pm-calendar-week-events')
    for (const seg of layoutWeek(days, items).segments) this.renderSegment(layer, seg)
  }

  // ─── Segment rendering + interaction ───────────────────────────

  private renderSegment(layer: HTMLElement, seg: EventSegment): void {
    renderEventSegment(layer, seg, {
      priorities: this.plugin.settings.priorities,
      statuses: this.plugin.settings.statuses,
      onClick: (task) => this.openTask(task),
      onContextMenu: (task, e) => this.openContextMenu(task, e),
      onDragStart: (task) => {
        this.dragTask = task
      },
      onDragEnd: () => {
        this.dragTask = null
      }
    })
  }

  private openTask(task: Task): void {
    openTaskModal(this.plugin, this.project, {
      task,
      onSave: async () => {
        await this.onRefresh()
      }
    })
  }

  private openContextMenu(task: Task, e: MouseEvent): void {
    const menu = new Menu()
    buildTaskContextMenu(menu, task, { plugin: this.plugin, project: this.project, onRefresh: this.onRefresh })
    menu.showAtMouseEvent(e)
  }

  // ─── Drag-to-reschedule (whole-day move, preserves duration) ───

  private attachDropTarget(cell: HTMLElement, day: Temporal.PlainDate): void {
    cell.addEventListener('dragover', (e) => {
      if (!this.dragTask) return
      e.preventDefault()
      cell.addClass('pm-calendar-day-cell--drop')
    })
    cell.addEventListener('dragleave', () => cell.removeClass('pm-calendar-day-cell--drop'))
    cell.addEventListener(
      'drop',
      safeAsync(async (e: DragEvent) => {
        e.preventDefault()
        cell.removeClass('pm-calendar-day-cell--drop')
        const task = this.dragTask
        this.dragTask = null
        if (task) await this.moveTaskTo(task, day)
      })
    )
  }

  /** Patch for shifting a task by `delta` days, keeping duration intact. */
  private shiftPatch(task: Task, delta: number): Partial<Task> | null {
    if (task.type === 'milestone') {
      return task.due ? { due: addDays(task.due, delta) } : null
    }
    const hasStart = !!task.start
    const hasDue = !!task.due
    if (hasStart && hasDue) return { start: addDays(task.start, delta), due: addDays(task.due, delta) }
    if (hasDue) return { due: addDays(task.due, delta) }
    if (hasStart) return { start: addDays(task.start, delta) }
    return null
  }

  private async moveTaskTo(task: Task, day: Temporal.PlainDate): Promise<void> {
    const range = taskDateRange(task)
    if (!range) return
    const delta = daysBetween(range.start.toString(), day.toString())
    if (delta === 0) return
    const patch = this.shiftPatch(task, delta)
    if (!patch) return

    const taskId = task.id
    const oldStart = task.start
    const oldDue = task.due

    try {
      await this.plugin.store.updateTask(this.project, taskId, patch)
    } catch (err) {
      new Notice('Failed to move task. Please try again.')
      console.error('CalendarView: move save failed', err)
      return
    }

    const redoPatch: Partial<Task> = { ...patch }
    this.plugin.pushUndo({
      undo: async () => {
        await this.plugin.store.updateTask(this.project, taskId, { start: oldStart, due: oldDue })
        if (this.plugin.settings.autoSchedule) {
          new Notice('Dates reverted. Dependent task dates may need adjustment.')
        }
        await this.onRefresh()
      },
      redo: async () => {
        await this.plugin.store.updateTask(this.project, taskId, redoPatch)
        if (this.plugin.settings.autoSchedule) {
          await this.plugin.store.scheduleAfterChange(this.project, taskId, this.plugin.settings.statuses)
        }
        await this.onRefresh()
      }
    })

    if (this.plugin.settings.autoSchedule) {
      await this.plugin.store.scheduleAfterChange(this.project, taskId, this.plugin.settings.statuses)
    }
    await this.onRefresh()
  }
}
