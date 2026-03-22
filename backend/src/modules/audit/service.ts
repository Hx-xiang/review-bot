import type { AuditEvent, ReviewRepositories } from '../../store/types.js'

export function createAuditQueryService(repositories: ReviewRepositories) {
  return {
    async getTaskTimeline(taskId: string): Promise<AuditEvent[]> {
      return repositories.auditRepo.listByTask(taskId)
    },
  }
}
