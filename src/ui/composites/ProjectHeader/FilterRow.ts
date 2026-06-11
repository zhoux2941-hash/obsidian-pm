import { ButtonComponent, Menu } from 'obsidian'
import type {
  Project,
  FilterState,
  StatusConfig,
  PriorityConfig,
  TaskPriority,
  DueDateFilter,
  CustomFieldDef,
  CustomFieldFilterValue
} from '../../../types'
import { collectAllAssignees, collectAllTags } from '../../../store'
import { countActiveFilters } from '../../../store/TaskFilter'
import { renderFilterDropdown } from '../../FilterDropdown'
import { Pill } from '../../primitives/Pill'
import { formatBadgeText } from '../../../utils'

export interface FilterRowProps {
  project: Project
  statuses: StatusConfig[]
  priorities: PriorityConfig[]
  filter: FilterState
  onFilterChange: () => void
  onClear: () => void
}

const DUE_LABELS: Record<DueDateFilter, string> = {
  any: 'Due date',
  overdue: 'Overdue',
  'this-week': 'This week',
  'this-month': 'This month',
  'no-date': 'No date'
}

export class FilterRow {
  el: HTMLElement
  private clearBtn: ButtonComponent | null = null

  constructor(
    parentEl: HTMLElement,
    private props: FilterRowProps
  ) {
    this.el = parentEl.createDiv('pm-project-header-filter')
    this.render()
  }

  private render(): void {
    this.el.empty()
    const { filter, statuses, priorities, project } = this.props

    const notify = () => {
      this.props.onFilterChange()
      this.updateClearButton()
    }

    renderFilterDropdown(
      this.el,
      'Status',
      filter.statuses,
      statuses.map((s) => ({ id: s.id, label: formatBadgeText(s.icon, s.label) })),
      (selected) => {
        filter.statuses = selected
        notify()
      }
    )

    renderFilterDropdown(
      this.el,
      'Priority',
      filter.priorities,
      priorities.map((p) => ({ id: p.id, label: formatBadgeText(p.icon, p.label) })),
      (selected) => {
        filter.priorities = selected as TaskPriority[]
        notify()
      }
    )

    const allAssignees = collectAllAssignees(project.tasks)
    if (allAssignees.length) {
      renderFilterDropdown(
        this.el,
        'Assignee',
        filter.assignees,
        allAssignees.map((a) => ({ id: a, label: a })),
        (selected) => {
          filter.assignees = selected
          notify()
        }
      )
    }

    const allTags = collectAllTags(project.tasks)
    if (allTags.length) {
      renderFilterDropdown(
        this.el,
        'Tag',
        filter.tags,
        allTags.map((t) => ({ id: t, label: t })),
        (selected) => {
          filter.tags = selected
          notify()
        }
      )
    }

    // ── Custom-field filter pills (select / multiselect / person / checkbox) ──
    for (const cf of project.customFields) {
      if (cf.type === 'select' || cf.type === 'multiselect') {
        this.renderListCustomFieldFilter(cf, cf.options ?? [], notify)
      } else if (cf.type === 'person') {
        const members = project.teamMembers ?? []
        if (members.length) {
          this.renderListCustomFieldFilter(cf, members, notify)
        }
      } else if (cf.type === 'checkbox') {
        this.renderCheckboxCustomFieldFilter(cf, notify)
      }
    }

    this.renderDueDatePill(notify)
    this.renderArchivedPill(notify)
    this.renderClearButton()
  }

  private getListCfSelected(cfId: string): string[] {
    const val = this.props.filter.customFields[cfId]
    if (Array.isArray(val)) return val
    // Initialise on first use so the dropdown can mutate in-place
    const init: string[] = []
    this.props.filter.customFields[cfId] = init
    return init
  }

  private renderListCustomFieldFilter(cf: CustomFieldDef, options: string[], notify: () => void): void {
    const { filter } = this.props
    const selected = this.getListCfSelected(cf.id)
    const label = cf.icon ? `${cf.icon} ${cf.name}` : cf.name
    renderFilterDropdown(
      this.el,
      label,
      selected,
      options.map((o) => ({ id: o, label: o })),
      (newSelected) => {
        filter.customFields[cf.id] = newSelected
        notify()
      }
    )
  }

  private renderCheckboxCustomFieldFilter(cf: CustomFieldDef, notify: () => void): void {
    const { filter } = this.props
    const pill = new Pill(this.el)
    const label = cf.icon ? `${cf.icon} ${cf.name}` : cf.name

    const stateLabel = (val: CustomFieldFilterValue): string => {
      if (val === true) return `${label}: Yes`
      if (val === false) return `${label}: No`
      return label
    }

    const updatePill = () => {
      const val = filter.customFields[cf.id]
      pill.setLabel(stateLabel(val)).setActive(val === true || val === false)
    }
    updatePill()

    pill.onClick((e) => {
      const menu = new Menu()
      const opts: { value: CustomFieldFilterValue; label: string }[] = [
        { value: null, label: 'Any' },
        { value: true, label: 'Checked' },
        { value: false, label: 'Unchecked' }
      ]
      for (const opt of opts) {
        menu.addItem((item) =>
          item
            .setTitle(opt.label)
            .setChecked(filter.customFields[cf.id] === opt.value)
            .onClick(() => {
              filter.customFields[cf.id] = opt.value
              updatePill()
              notify()
            })
        )
      }
      menu.showAtMouseEvent(e)
    })
  }

  private renderDueDatePill(notify: () => void): void {
    const { filter } = this.props
    const pill = new Pill(this.el)
    const updateLabel = () => {
      const current = filter.dueDateFilter
      pill.setLabel(current !== 'any' ? `Due: ${DUE_LABELS[current]}` : DUE_LABELS.any).setActive(current !== 'any')
    }
    updateLabel()
    pill.onClick((e) => {
      const menu = new Menu()
      const opts: DueDateFilter[] = ['any', 'overdue', 'this-week', 'this-month', 'no-date']
      for (const opt of opts) {
        menu.addItem((item) =>
          item
            .setTitle(DUE_LABELS[opt])
            .setChecked(filter.dueDateFilter === opt)
            .onClick(() => {
              filter.dueDateFilter = opt
              updateLabel()
              notify()
            })
        )
      }
      menu.showAtMouseEvent(e)
    })
  }

  private renderArchivedPill(notify: () => void): void {
    const { filter } = this.props
    const pill = new Pill(this.el).setLabel('Archived').setActive(filter.showArchived)
    pill.onClick(() => {
      filter.showArchived = !filter.showArchived
      pill.setActive(filter.showArchived)
      notify()
    })
  }

  private renderClearButton(): void {
    const count = countActiveFilters(this.props.filter)
    if (count === 0) {
      this.clearBtn = null
      return
    }
    this.clearBtn = new ButtonComponent(this.el).setButtonText(`Clear (${count})`).onClick(() => {
      this.props.onClear()
    })
  }

  refreshClearButton(): void {
    this.updateClearButton()
  }

  private updateClearButton(): void {
    if (this.clearBtn) {
      this.clearBtn.buttonEl.remove()
      this.clearBtn = null
    }
    this.renderClearButton()
  }
}
