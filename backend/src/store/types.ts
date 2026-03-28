export type TaskStatus = 'queued' | 'running' | 'success' | 'partial' | 'failed' | 'stale'
export type TaskType = 'review' | 'deep_review'
export type ReviewExecutionStatus = 'pending' | 'running' | 'success' | 'failed'
export type PublishStatus = 'pending' | 'running' | 'success' | 'failed' | 'partial' | 'skipped'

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
  taskType: TaskType
  mrUrl: string
  projectPath?: string
  mrIid?: number
  headSha?: string
  sourceBranch?: string
  targetBranch?: string
  baseSha?: string
  mergeBaseSha?: string
  reviewStatus?: ReviewExecutionStatus
  publishStatus?: PublishStatus
  failureCode?: string
  failureMessage?: string
  result?: object
  senderContext?: SenderContext
  createdAt: number
  updatedAt: number
}

export interface CreateTaskInput {
  mrUrl: string
  key: string
  taskType?: TaskType
  projectPath?: string
  mrIid?: number
  headSha?: string
  sourceBranch?: string
  targetBranch?: string
  baseSha?: string
  mergeBaseSha?: string
  reviewStatus?: ReviewExecutionStatus
  publishStatus?: PublishStatus
  failureCode?: string
  failureMessage?: string
  senderContext?: SenderContext
}

export interface AuditEvent {
  id: string
  taskId: string
  eventType: string
  eventPayload?: Record<string, unknown>
  createdAt: number
}

export interface MessageReceipt {
  messageId: string
  taskId?: string
  replyText: string
  mrUrl?: string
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

export interface Setting {
  key: string
  value: unknown
  description?: string
  updatedAt: number
}

export interface SettingsRepo {
  listSettings(): Promise<Setting[]>
  getSetting(key: string): Promise<Setting | undefined>
  upsertSetting(key: string, value: unknown, description?: string): Promise<Setting>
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
    offset?: number
  }): Promise<Task[]>
  countTasks(query?: {
    status?: TaskStatus
    projectPath?: string
  }): Promise<number>
  listQueued(limit?: number): Promise<Task[]>
  deleteByKey(key: string): Promise<void>
  deleteTask(id: string): Promise<void>
}

export interface AuditRepo {
  recordEvent(taskId: string, eventType: string, eventPayload?: Record<string, unknown>): Promise<AuditEvent>
  listByTask(taskId: string): Promise<AuditEvent[]>
}

export interface MessageReceiptRepo {
  getByMessageId(messageId: string): Promise<MessageReceipt | undefined>
  saveReceipt(input: Omit<MessageReceipt, 'createdAt'>): Promise<MessageReceipt>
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
  messageReceiptRepo: MessageReceiptRepo
  ruleRepo: RuleRepo
  projectRuleBindingRepo: ProjectRuleBindingRepo
  taskRuleSnapshotRepo: TaskRuleSnapshotRepo
  settingsRepo: SettingsRepo
}
