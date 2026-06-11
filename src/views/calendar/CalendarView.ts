import { ButtonComponent } from 'obsidian'
import type PMPlugin from '../../main'
import type { Project, FilterState, CalendarViewMode } from '../../types'
import { flattenTasks } from '../../store/TaskTreeOps'
import { applyTaskFilterFlat } from '../../store/TaskFilter'
import { openTaskModal } from '../../ui/ModalFactory'
import { SegmentedControl } from '../../ui/primitives/SegmentedControl'
import { Temporal, today } from '../../dates'
import type { SubView } from '../SubView'
import { renderMonthGrid, renderWeekGrid } from './CalendarGrid'
import { handleCalendarDrop } from './CalendarDragHandler'
import {
  getMonthGrid,
  getWeekDates,
  shiftMonth,
  shiftWeek,
  formatCalendarLabel,
  mapTasksToWeekColumns,
} from './calendarDates'

export class CalendarView implements SubView {
  private calendarMode: CalendarViewMode
  private focusDate: Temporal.PlainDate

  constructor(
    private container: HTMLElement,
    private project: Project,
    private plugin: PMPlugin,
    private onRefresh: () => Promise<void>,
    private filter: FilterState,
  ) {
    this.calendarMode = plugin.settings.calendarViewMode
    this.focusDate = today()
  }

  destroy(): void {
    // No persistent listeners to clean up — all handlers are attached
    // to DOM elements that get removed by container.empty()
  }

  render(): void {
    this.container.empty()
    this.container.addClass('pm-calendar-view')

    this.renderControls()
    this.renderCalendar()
  }

  private renderControls(): void {
    const bar = this.container.createDiv('pm-calendar-controls')

    // Month/Week segmented toggle
    new SegmentedControl<CalendarViewMode>(bar, {
      options: [
        { id: 'month', label: 'Month' },
        { id: 'week', label: 'Week' },
      ],
      active: this.calendarMode,
      onChange: (mode) => {
        this.calendarMode = mode
        this.plugin.settings.calendarViewMode = mode
        void this.plugin.saveSettings()
        this.render()
      },
    })

    bar.createSpan({ cls: 'pm-calendar-sep' })

    // Navigation: < Today >
    new ButtonComponent(bar)
      .setButtonText('\u25C0')
      .setTooltip('Previous')
      .onClick(() => this.navigate(-1))

    new ButtonComponent(bar)
      .setButtonText('Today')
      .onClick(() => {
        this.focusDate = today()
        this.render()
      })

    new ButtonComponent(bar)
      .setButtonText('\u25B6')
      .setTooltip('Next')
      .onClick(() => this.navigate(1))

    bar.createSpan({ cls: 'pm-calendar-sep' })

    // Label: "June 2026" or "Jun 8 – 14, 2026"
    const label = this.getLabel()
    bar.createSpan({ text: label, cls: 'pm-calendar-label' })
  }

  private navigate(delta: number): void {
    if (this.calendarMode === 'month') {
      const { year, month } = shiftMonth(this.focusDate.year, this.focusDate.month, delta)
      this.focusDate = Temporal.PlainDate.from({ year, month, day: 1 })
    } else {
      this.focusDate = shiftWeek(this.focusDate, delta)
    }
    this.render()
  }

  private getLabel(): string {
    if (this.calendarMode === 'month') {
      return formatCalendarLabel('month', this.focusDate.year, this.focusDate.month)
    }
    const weekStart = getWeekDates(this.focusDate)[0].date
    return formatCalendarLabel('week', this.focusDate.year, this.focusDate.month, weekStart)
  }

  private getFilteredTasks() {
    const flat = flattenTasks(this.project.tasks)
    return applyTaskFilterFlat(flat, this.filter, this.plugin.settings.statuses).map((ft) => ft.task)
  }

  private renderCalendar(): void {
    const bodyEl = this.container.createDiv('pm-calendar-body')
    const tasks = this.getFilteredTasks()

    if (this.calendarMode === 'month') {
      const grid = getMonthGrid(this.focusDate.year, this.focusDate.month)
      renderMonthGrid(bodyEl, {
        grid,
        tasks,
        statuses: this.plugin.settings.statuses,
        priorities: this.plugin.settings.priorities,
        onTaskClick: (task) => this.openTask(task),
        onDrop: (taskId, newDate) => this.handleDrop(taskId, newDate),
      })
    } else {
      const weekDates = getWeekDates(this.focusDate)
      const columns = mapTasksToWeekColumns(tasks, weekDates)
      renderWeekGrid(bodyEl, {
        columns,
        statuses: this.plugin.settings.statuses,
        priorities: this.plugin.settings.priorities,
        onTaskClick: (task) => this.openTask(task),
        onDrop: (taskId, newDate) => this.handleDrop(taskId, newDate),
      })
    }
  }

  private openTask(task: import('../../types').Task): void {
    openTaskModal(this.plugin, this.project, {
      task,
      onSave: async () => {
        await this.onRefresh()
      },
    })
  }

  private async handleDrop(taskId: string, newDate: string): Promise<void> {
    await handleCalendarDrop(this.plugin, this.project, taskId, newDate, this.onRefresh)
  }
}
