import type PMPlugin from '../main'
import type { Project, Task, FilterState } from '../types'
import { applyTaskFilter } from '../store/TaskFilter'
import { aggregateWorkload, type AssigneeWorkload } from '../store/WorkloadAggregator'
import { stringToColor, isTaskOverdue, getStatusConfig, formatDateShort } from '../utils'
import { openTaskModal } from '../ui/ModalFactory'
import type { SubView } from './SubView'

function formatHours(n: number): string {
  return n % 1 === 0 ? `${n}h` : `${n.toFixed(1)}h`
}

export class WorkloadView implements SubView {
  private expanded = new Set<string>()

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

    const filtered = applyTaskFilter(this.project.tasks, this.filter, this.plugin.settings.statuses)
    const workloads = aggregateWorkload(filtered, this.plugin.settings.statuses)

    if (workloads.length === 0) {
      const empty = this.container.createDiv('pm-empty-state')
      empty.createEl('p', { text: 'No tasks match the current filters.' })
      return
    }

    for (const wl of workloads) {
      this.renderAssigneeCard(wl)
    }
  }

  private renderAssigneeCard(wl: AssigneeWorkload): void {
    const key = wl.assignee
    const isExpanded = this.expanded.has(key)

    const card = this.container.createDiv('pm-workload-assignee')

    const header = card.createDiv('pm-workload-header')
    header.setAttribute('role', 'button')
    header.setAttribute('tabindex', '0')

    const avatar = header.createSpan('pm-workload-avatar')
    const name = wl.assignee || 'Unassigned'
    avatar.style.backgroundColor = wl.assignee ? stringToColor(wl.assignee) : 'var(--pm-text-faint)'
    avatar.textContent = name.charAt(0).toUpperCase()

    header.createSpan({ text: name, cls: 'pm-workload-name' })

    const badge = header.createSpan({ cls: 'pm-workload-badge' })
    badge.textContent = `${wl.tasks.length}`

    const stats = header.createSpan({ cls: 'pm-workload-stats' })
    stats.createSpan({ text: `Est ${formatHours(wl.estimateHours)}`, cls: 'pm-workload-stat' })
    stats.createSpan({ text: `Log ${formatHours(wl.loggedHours)}`, cls: 'pm-workload-stat' })
    stats.createSpan({ text: `Rem ${formatHours(wl.remainingHours)}`, cls: 'pm-workload-stat' })

    if (wl.overdueCount > 0) {
      header.createSpan({ text: `${wl.overdueCount} overdue`, cls: 'pm-workload-pill pm-workload-pill--overdue' })
    }
    if (wl.blockedCount > 0) {
      header.createSpan({ text: `${wl.blockedCount} blocked`, cls: 'pm-workload-pill pm-workload-pill--blocked' })
    }

    const chevron = header.createSpan({ cls: 'pm-workload-chevron' })
    chevron.textContent = isExpanded ? '▾' : '▸'

    const taskList = card.createDiv('pm-workload-task-list')
    taskList.style.display = isExpanded ? 'block' : 'none'

    if (isExpanded) {
      this.renderTaskList(taskList, wl.tasks)
    }

    header.addEventListener('click', () => {
      if (this.expanded.has(key)) {
        this.expanded.delete(key)
        chevron.textContent = '▸'
        taskList.style.display = 'none'
        taskList.empty()
      } else {
        this.expanded.add(key)
        chevron.textContent = '▾'
        taskList.style.display = 'block'
        this.renderTaskList(taskList, wl.tasks)
      }
    })
  }

  private renderTaskList(container: HTMLElement, tasks: Task[]): void {
    const statuses = this.plugin.settings.statuses

    for (const t of tasks) {
      const row = container.createDiv('pm-workload-task-row')
      row.setAttribute('role', 'button')
      row.setAttribute('tabindex', '0')

      const statusCfg = getStatusConfig(statuses, t.status)
      const dot = row.createSpan('pm-workload-task-dot')
      dot.style.backgroundColor = statusCfg?.color ?? 'var(--pm-text-muted)'

      row.createSpan({ text: t.title, cls: 'pm-workload-task-title' })

      if (t.due) {
        const dueCls = isTaskOverdue(t, statuses)
          ? 'pm-workload-task-due pm-workload-task-due--overdue'
          : 'pm-workload-task-due'
        row.createSpan({ text: formatDateShort(t.due), cls: dueCls })
      }

      if (t.timeEstimate) {
        row.createSpan({ text: formatHours(t.timeEstimate), cls: 'pm-workload-task-hours' })
      }

      row.addEventListener('click', () => {
        openTaskModal(this.plugin, this.project, {
          task: t,
          onSave: async () => {
            await this.onRefresh()
          }
        })
      })
    }
  }
}
