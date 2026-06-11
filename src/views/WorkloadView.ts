import type PMPlugin from '../main'
import type { Project, FilterState, Task } from '../types'
import { computeWorkload, type AssigneeWorkload } from '../store/WorkloadAggregation'
import { isTaskOverdue } from '../utils'
import { openTaskModal } from '../ui/ModalFactory'
import type { SubView } from './SubView'

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function formatHours(n: number): string {
  const r = round1(n)
  return r === 0 ? '0' : String(r)
}

export class WorkloadView implements SubView {
  constructor(
    private container: HTMLElement,
    private project: Project,
    private plugin: PMPlugin,
    private onRefresh: () => Promise<void>,
    private filter: FilterState
  ) {}

  render(): void {
    this.container.empty()
    this.container.addClass('pm-workload-view')

    const workload = computeWorkload(this.project.tasks, this.filter, this.plugin.settings.statuses)

    if (workload.size === 0) {
      const empty = this.container.createDiv('pm-empty-state')
      empty.createEl('p', { text: 'No tasks match the current filters.' })
      return
    }

    // Sort: named assignees first (alphabetical), unassigned bucket last
    const entries = [...workload.entries()].sort(([a], [b]) => {
      if (a === '(unassigned)') return 1
      if (b === '(unassigned)') return -1
      return a.localeCompare(b)
    })

    const grid = this.container.createDiv('pm-workload-grid')

    for (const [, wl] of entries) {
      this.renderAssigneeCard(grid, wl)
    }
  }

  private renderAssigneeCard(parent: HTMLElement, wl: AssigneeWorkload): void {
    const card = parent.createDiv('pm-workload-card')

    // Header
    const header = card.createDiv('pm-workload-card-header')
    header.createSpan({ cls: 'pm-workload-assignee', text: wl.assignee })
    header.createSpan({ cls: 'pm-workload-task-count', text: `${wl.tasks.length} task${wl.tasks.length !== 1 ? 's' : ''}` })

    // Metrics row
    const metrics = card.createDiv('pm-workload-metrics')
    this.renderMetric(metrics, 'Estimate', `${formatHours(wl.estimate)}h`)
    this.renderMetric(metrics, 'Logged', `${formatHours(wl.logged)}h`)

    const remainingCls = wl.remaining < 0 ? 'pm-workload-metric pm-workload-metric--over' : 'pm-workload-metric'
    this.renderMetric(metrics, 'Remaining', `${formatHours(wl.remaining)}h`, remainingCls)

    if (wl.overdue > 0) {
      this.renderMetric(metrics, 'Overdue', String(round1(wl.overdue)), 'pm-workload-metric pm-workload-metric--warn')
    }
    if (wl.blocked > 0) {
      this.renderMetric(metrics, 'Blocked', String(round1(wl.blocked)), 'pm-workload-metric pm-workload-metric--warn')
    }

    // Progress bar (logged vs estimate)
    if (wl.estimate > 0) {
      const pct = Math.min((wl.logged / wl.estimate) * 100, 100)
      const barWrap = card.createDiv('pm-workload-bar-wrap')
      const bar = barWrap.createDiv('pm-workload-bar')
      bar.style.width = `${pct}%`
      if (wl.logged > wl.estimate) bar.addClass('pm-workload-bar--over')
    }

    // Task list
    const list = card.createDiv('pm-workload-task-list')
    for (const task of wl.tasks) {
      this.renderTaskRow(list, task)
    }
  }

  private renderMetric(parent: HTMLElement, label: string, value: string, cls = 'pm-workload-metric'): void {
    const el = parent.createDiv(cls)
    el.createSpan({ cls: 'pm-workload-metric-label', text: label })
    el.createSpan({ cls: 'pm-workload-metric-value', text: value })
  }

  private renderTaskRow(parent: HTMLElement, task: Task): void {
    const row = parent.createDiv('pm-workload-task-row')
    row.setAttr('role', 'button')
    row.setAttr('tabindex', '0')

    const statuses = this.plugin.settings.statuses
    const overdue = isTaskOverdue(task, statuses)
    if (overdue) row.addClass('pm-workload-task-row--overdue')
    if (task.status === 'blocked') row.addClass('pm-workload-task-row--blocked')

    // Status dot
    const statusCfg = statuses.find((s) => s.id === task.status)
    const dot = row.createSpan('pm-workload-dot')
    dot.style.backgroundColor = statusCfg?.color ?? '#888'

    row.createSpan({ cls: 'pm-workload-task-title', text: task.title })

    const est = task.timeEstimate ? `${formatHours(task.timeEstimate)}h` : ''
    if (est) row.createSpan({ cls: 'pm-workload-task-est', text: est })

    row.addEventListener('click', () => this.openTask(task))
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.openTask(task)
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
}
