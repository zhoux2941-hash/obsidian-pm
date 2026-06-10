export { ProjectStore, TaskFileNameConflictError } from './ProjectStore'
export { parseFrontmatter, appendYaml, isOldFormat } from './YamlParser'
export { hydrateTasks } from './YamlHydrator'
export { serializeProject, serializeTask } from './YamlSerializer'
export {
  flattenTasks,
  findTask,
  updateTaskInTree,
  deleteTaskFromTree,
  addTaskToTree,
  moveTaskInTree,
  cloneTaskSubtree,
  totalLoggedHours,
  filterArchived,
  collectAllAssignees,
  collectAllTags
} from './TaskTreeOps'
export type { FlatTask } from './TaskTreeOps'
export {
  applyTaskFilter,
  applyTaskFilterFlat,
  applyTaskFilterPromote,
  countActiveFilters,
  isFilterActive,
  matchesFilter
} from './TaskFilter'
export { computeSchedule, wouldCreateCycle } from './Scheduler'
export {
  applyRenameToProject,
  applyDeleteFromProject,
  applyRenameToFilters,
  applyDeleteFromFilters,
  propagateGlobalRename,
  propagateGlobalDelete,
  diffMemberLists
} from './MemberPropagation'
export type { MemberChange, MemberRename, MemberDelete } from './MemberPropagation'
export { archiveTask, unarchiveTask } from './ArchiveOps'
