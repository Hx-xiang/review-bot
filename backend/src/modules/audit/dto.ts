export interface AuditTimelineQueryDto {
  taskId: string
}

export function parseAuditTimelineQuery(params: Record<string, unknown>): AuditTimelineQueryDto {
  const taskId = typeof params.taskId === 'string' ? params.taskId : ''
  if (!taskId) {
    throw new Error('taskId is required')
  }

  return { taskId }
}
