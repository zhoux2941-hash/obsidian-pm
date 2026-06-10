import { Menu } from 'obsidian'
import type PMPlugin from '../main'
import type { Project, Task, CustomFieldDef } from '../types'
import { renderChipList } from '../ui/FormField'
import { stringifyCustomValue } from '../utils'
import { coerceFieldValue } from '../store/CustomFieldCoerce'

export function renderCustomFieldInput(
  cf: CustomFieldDef,
  task: Task,
  project: Project,
  plugin: PMPlugin
): HTMLElement {
  const currentVal = task.customFields[cf.id]
  const wrap = createDiv('pm-prop-value')
  switch (cf.type) {
    case 'text':
    case 'url': {
      const input = wrap.createEl('input', { type: cf.type === 'url' ? 'url' : 'text', cls: 'pm-prop-text' })
      input.value = stringifyCustomValue(currentVal)
      input.placeholder = cf.name
      input.addEventListener('change', () => {
        task.customFields[cf.id] = input.value
      })
      break
    }
    case 'number': {
      const input = wrap.createEl('input', { type: 'number', cls: 'pm-prop-text' })
      input.value = stringifyCustomValue(currentVal)
      input.addEventListener('change', () => {
        task.customFields[cf.id] = parseFloat(input.value)
      })
      break
    }
    case 'date': {
      const input = wrap.createEl('input', { type: 'date', cls: 'pm-prop-date' })
      input.value = stringifyCustomValue(currentVal)
      input.addEventListener('change', () => {
        task.customFields[cf.id] = input.value
      })
      break
    }
    case 'checkbox': {
      const input = wrap.createEl('input', { type: 'checkbox', cls: 'pm-prop-checkbox' })
      input.checked = Boolean(currentVal)
      input.addEventListener('change', () => {
        task.customFields[cf.id] = input.checked
      })
      break
    }
    case 'select': {
      const coerced = coerceFieldValue(currentVal, cf)
      const val = coerced.value as string
      const isInvalid = coerced.invalid.length > 0
      const sel = wrap.createEl('select', { cls: 'pm-prop-select' })
      if (isInvalid) {
        const inv = sel.createEl('option', { value: val, text: `\u26a0 ${val}` })
        inv.disabled = true
        inv.selected = true
        inv.addClass('pm-cf-invalid-option')
      }
      sel.createEl('option', { value: '', text: '\u2014' })
      for (const opt of cf.options ?? []) {
        const o = sel.createEl('option', { value: opt, text: opt })
        if (!isInvalid && opt === val) o.selected = true
      }
      sel.addEventListener('change', () => {
        task.customFields[cf.id] = sel.value
      })
      break
    }
    case 'multiselect': {
      const coerced = coerceFieldValue(currentVal, cf)
      const vals = coerced.value as string[]
      const invalidSet = new Set(coerced.invalid)
      const renderMulti = () => {
        renderChipList(wrap, vals, {
          shape: 'pill',
          itemClass: (v) => invalidSet.has(v) ? 'pm-cf-invalid' : undefined,
          onRemove: (v) => {
            const idx = vals.indexOf(v)
            if (idx > -1) vals.splice(idx, 1)
            invalidSet.delete(v)
            task.customFields[cf.id] = [...vals]
            renderMulti()
          },
          onAdd: (e) => {
            const menu = new Menu()
            for (const opt of cf.options ?? []) {
              if (!vals.includes(opt)) {
                menu.addItem((item) =>
                  item.setTitle(opt).onClick(() => {
                    vals.push(opt)
                    task.customFields[cf.id] = [...vals]
                    renderMulti()
                  })
                )
              }
            }
            menu.showAtMouseEvent(e)
          }
        })
      }
      renderMulti()
      break
    }
    case 'person': {
      const coerced = coerceFieldValue(currentVal, cf)
      const input = wrap.createEl('input', { type: 'text', cls: 'pm-prop-text' })
      input.value = coerced.value as string
      input.placeholder = 'Person name'
      const all = [...new Set([...project.teamMembers, ...plugin.settings.globalTeamMembers])]
      input.setAttribute('list', `pm-persons-${cf.id}`)
      const dl = wrap.createEl('datalist', { attr: { id: `pm-persons-${cf.id}` } })
      for (const m of all) dl.createEl('option', { value: m })
      input.addEventListener('change', () => {
        task.customFields[cf.id] = input.value
      })
      break
    }
  }
  return wrap
}
