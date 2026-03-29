import type { TaskStatus } from '../../store/types.js'

export interface TaskListQueryDto {
  status?: TaskStatus
  projectPath?: string
  limit?: number
}

const TASK_STATUSES = new Set<TaskStatus>(['queued', 'running', 'success', 'partial', 'failed', 'stale'])

export function parseTaskListQuery(query: Record<string, unknown>): TaskListQueryDto {
  const status = typeof query.status === 'string' ? query.status : undefined
  const projectPath = typeof query.projectPath === 'string' && query.projectPath.length > 0
    ? query.projectPath
    : undefined
  const limit = typeof query.limit === 'string'
    ? Number.parseInt(query.limit, 10)
    : typeof query.limit === 'number'
      ? query.limit
      : undefined

  if (status && !TASK_STATUSES.has(status as TaskStatus)) {
    throw new Error(`invalid task status: ${status}`)
  }

  if (limit !== undefined && (!Number.isInteger(limit) || limit <= 0 || limit > 100)) {
    throw new Error('limit must be an integer between 1 and 100')
  }

  return {
    status: status as TaskStatus | undefined,
    projectPath,
    limit,
  }
}
