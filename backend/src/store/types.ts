export type TaskStatus = 'queued' | 'running' | 'success' | 'failed' | 'stale'

export interface SenderContext {
  staffId?: string
  dingtalkId?: string
  nick?: string
  conversationId?: string
  sessionWebhook?: string
  sessionWebhookExpiredAt?: number
}

export interface Task {
  id: string
  key: string
  status: TaskStatus
  mrUrl: string
  projectPath?: string
  mrIid?: number
  headSha?: string
  result?: object
  senderContext?: SenderContext
  createdAt: number
  updatedAt: number
}

export interface CreateTaskInput {
  mrUrl: string
  key: string
  projectPath?: string
  mrIid?: number
  headSha?: string
  senderContext?: SenderContext
}

export interface AuditEvent {
  id: string
  taskId: string
  eventType: string
  eventPayload?: Record<string, unknown>
  createdAt: number
}

export interface CreateRuleInput {
  id?: string
  name: string
  code: string
  description?: string
  enabled?: boolean
  content: Record<string, unknown>
  version?: number
}

export interface RuleRecord {
  id: string
  name: string
  code: string
  description?: string
  enabled: boolean
  content: Record<string, unknown>
  version: number
  createdAt: number
  updatedAt: number
}

export interface CreateProjectRuleBindingInput {
  id?: string
  projectPath: string
  ruleId: string
  enabled?: boolean
  priority?: number
}

export interface ProjectRuleBindingRecord {
  id: string
  projectPath: string
  ruleId: string
  enabled: boolean
  priority: number
  createdAt: number
  updatedAt: number
}

export interface TaskRuleSnapshot {
  id: string
  taskId: string
  ruleId: string
  ruleVersion: number
  content: Record<string, unknown>
  createdAt: number
}

export interface TaskRepo {
  createTask(input: CreateTaskInput): Promise<Task>
  findByKey(key: string): Promise<Task | undefined>
  updateStatus(id: string, status: TaskStatus, result?: object): Promise<void>
  getTask(id: string): Promise<Task | undefined>
  listTasks(query?: {
    status?: TaskStatus
    projectPath?: string
    limit?: number
  }): Promise<Task[]>
  listQueued(limit?: number): Promise<Task[]>
  deleteByKey(key: string): Promise<void>
}

export interface AuditRepo {
  recordEvent(taskId: string, eventType: string, eventPayload?: Record<string, unknown>): Promise<AuditEvent>
  listByTask(taskId: string): Promise<AuditEvent[]>
}

export interface RuleRepo {
  upsertRule(input: CreateRuleInput): Promise<RuleRecord>
  getRule(id: string): Promise<RuleRecord | undefined>
  listRules(): Promise<RuleRecord[]>
}

export interface ProjectRuleBindingRepo {
  createBinding(input: CreateProjectRuleBindingInput): Promise<ProjectRuleBindingRecord>
  getBinding(projectPath: string, ruleId: string): Promise<ProjectRuleBindingRecord | undefined>
  listByProject(projectPath: string): Promise<ProjectRuleBindingRecord[]>
  upsertBinding(input: CreateProjectRuleBindingInput): Promise<ProjectRuleBindingRecord>
}

export interface TaskRuleSnapshotRepo {
  listByTask(taskId: string): Promise<TaskRuleSnapshot[]>
}

export interface ReviewRepositories {
  taskRepo: TaskRepo
  auditRepo: AuditRepo
  ruleRepo: RuleRepo
  projectRuleBindingRepo: ProjectRuleBindingRepo
  taskRuleSnapshotRepo: TaskRuleSnapshotRepo
}
