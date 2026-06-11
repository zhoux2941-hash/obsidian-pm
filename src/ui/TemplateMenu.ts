import { Menu, Notice } from 'obsidian'
import type PMPlugin from '../main'
import type { Project, TaskTemplate } from '../types'
import { safeAsync } from '../utils'
import { TaskFileNameConflictError } from '../store'

export interface ShowTemplateMenuOpts {
  parentId: string | null
  onCreated: () => void | Promise<void>
  /**
   * Override the default store-backed instantiation. When provided, the chosen
   * template is handed to onSelect instead of being persisted via the store —
   * used by in-memory editing (e.g. the task modal's subtask panel).
   */
  onSelect?: (template: TaskTemplate) => void | Promise<void>
}

/**
 * Pops up a menu listing the project's task templates. Selecting one instantiates
 * it through the store (fresh ids throughout, internal dependencies remapped) under
 * opts.parentId — top-level when null — then runs opts.onCreated. A title-slug
 * collision surfaces as a Notice. Shows a disabled placeholder when there are none.
 */
export function showTemplateMenu(plugin: PMPlugin, project: Project, ev: MouseEvent, opts: ShowTemplateMenuOpts): void {
  const menu = new Menu()
  if (project.taskTemplates.length === 0) {
    menu.addItem((item) => item.setTitle('No templates').setDisabled(true))
  } else {
    for (const tpl of project.taskTemplates) {
      menu.addItem((item) =>
        item
          .setTitle(tpl.name)
          .setIcon('layout-template')
          .onClick(
            safeAsync(async () => {
              if (opts.onSelect) {
                await opts.onSelect(tpl)
              } else {
                try {
                  await plugin.store.createTaskFromTemplate(project, tpl.id, opts.parentId)
                } catch (e) {
                  if (e instanceof TaskFileNameConflictError) {
                    new Notice(`Can't create from template: a note named "${e.fileName}" already exists.`)
                    return
                  }
                  throw e
                }
              }
              await opts.onCreated()
            })
          )
      )
    }
  }
  menu.showAtMouseEvent(ev)
}
