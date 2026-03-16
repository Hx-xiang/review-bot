import type { ReviewRepositories, Task, TaskRuleSnapshot } from '../../store/types.js'
import type { TaskListQueryDto } from './dto.js'

export interface TaskDetailDto {
  task: Task
  ruleSnapshots: TaskRuleSnapshot[]
}

export function createTaskQueryService(repositories: ReviewRepositories) {
  return {
    async listTasks(query: TaskListQueryDto): Promise<Task[]> {
      return repositories.taskRepo.listTasks(query)
    },

    async getTaskDetail(id: string): Promise<TaskDetailDto | undefined> {
      const task = await repositories.taskRepo.getTask(id)
      if (!task) return undefined

      const ruleSnapshots = await repositories.taskRuleSnapshotRepo.listByTask(id)
      return { task, ruleSnapshots }
    },
  }
}
