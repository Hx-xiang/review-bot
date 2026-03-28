import type {
  AuditEvent,
  AuditRepo,
  CreateProjectRuleBindingInput,
  CreateRuleInput,
  CreateTaskInput,
  MessageReceipt,
  MessageReceiptRepo,
  ProjectRuleBindingRecord,
  ProjectRuleBindingRepo,
  ReviewRepositories,
  RuleRecord,
  RuleRepo,
  Setting,
  SettingsRepo,
  Task,
  TaskRepo,
  TaskRuleSnapshot,
  TaskRuleSnapshotRepo,
  TaskStatus,
} from './types.js'

function cloneTask(task: Task): Task {
  return {
    ...task,
    senderContext: task.senderContext ? { ...task.senderContext } : undefined,
    result: task.result ? JSON.parse(JSON.stringify(task.result)) as object : undefined,
  }
}

function cloneAuditEvent(event: AuditEvent): AuditEvent {
  return {
    ...event,
    eventPayload: event.eventPayload
      ? JSON.parse(JSON.stringify(event.eventPayload)) as Record<string, unknown>
      : undefined,
  }
}

function cloneSetting(setting: Setting): Setting {
  const clonedValue = setting.value === undefined
    ? undefined
    : JSON.parse(JSON.stringify(setting.value))

  return {
    key: setting.key,
    value: clonedValue,
    description: setting.description,
    updatedAt: setting.updatedAt,
  }
}

export function createMemoryRepositories(): ReviewRepositories {
  const tasksById = new Map<string, Task>()
  const taskIdsByKey = new Map<string, string>()
  const auditEvents: AuditEvent[] = []
  const receiptsByMessageId = new Map<string, MessageReceipt>()
  const rulesById = new Map<string, RuleRecord>()
  const settingsByKey = new Map<string, Setting>()
  const rulesByCode = new Map<string, string>()
  const bindingsById = new Map<string, ProjectRuleBindingRecord>()
  const snapshots: TaskRuleSnapshot[] = []

  const auditRepo: AuditRepo = {
    async recordEvent(taskId, eventType, eventPayload) {
      const event: AuditEvent = {
        id: crypto.randomUUID(),
        taskId,
        eventType,
        eventPayload,
        createdAt: Date.now(),
      }
      auditEvents.push(event)
      return cloneAuditEvent(event)
    },

    async listByTask(taskId) {
      return auditEvents.filter((event) => event.taskId === taskId).map(cloneAuditEvent)
    },
  }

  const messageReceiptRepo: MessageReceiptRepo = {
    async getByMessageId(messageId) {
      const receipt = receiptsByMessageId.get(messageId)
      return receipt ? { ...receipt } : undefined
    },

    async saveReceipt(input) {
      const existing = receiptsByMessageId.get(input.messageId)
      if (existing) {
        return { ...existing }
      }

      const receipt: MessageReceipt = {
        ...input,
        createdAt: Date.now(),
      }
      receiptsByMessageId.set(receipt.messageId, receipt)
      return { ...receipt }
    },
  }

  const ruleRepo: RuleRepo = {
    async upsertRule(input) {
      const now = Date.now()
      const existingId = rulesByCode.get(input.code)
      const record: RuleRecord = existingId && rulesById.has(existingId)
        ? {
            ...rulesById.get(existingId)!,
            name: input.name,
            description: input.description,
            enabled: input.enabled ?? true,
            content: input.content,
            version: input.version ?? rulesById.get(existingId)!.version,
            updatedAt: now,
          }
        : {
            id: input.id ?? crypto.randomUUID(),
            name: input.name,
            code: input.code,
            description: input.description,
            enabled: input.enabled ?? true,
            content: input.content,
            version: input.version ?? 1,
            createdAt: now,
            updatedAt: now,
          }

      rulesById.set(record.id, record)
      rulesByCode.set(record.code, record.id)
      return { ...record, content: JSON.parse(JSON.stringify(record.content)) as Record<string, unknown> }
    },

    async getRule(id) {
      const record = rulesById.get(id)
      return record ? { ...record, content: JSON.parse(JSON.stringify(record.content)) as Record<string, unknown> } : undefined
    },

    async listRules() {
      return [...rulesById.values()]
        .sort((left, right) => left.createdAt - right.createdAt)
        .map((record) => ({
          ...record,
          content: JSON.parse(JSON.stringify(record.content)) as Record<string, unknown>,
        }))
    },
  }

  const projectRuleBindingRepo: ProjectRuleBindingRepo = {
    async createBinding(input) {
      const now = Date.now()
      const record: ProjectRuleBindingRecord = {
        id: input.id ?? crypto.randomUUID(),
        projectPath: input.projectPath,
        ruleId: input.ruleId,
        enabled: input.enabled ?? true,
        priority: input.priority ?? 100,
        createdAt: now,
        updatedAt: now,
      }
      bindingsById.set(record.id, record)
      return { ...record }
    },

    async getBinding(projectPath, ruleId) {
      const record = [...bindingsById.values()].find((binding) => binding.projectPath === projectPath && binding.ruleId === ruleId)
      return record ? { ...record } : undefined
    },

    async listByProject(projectPath) {
      return [...bindingsById.values()]
        .filter((binding) => binding.projectPath === projectPath)
        .sort((left, right) => left.priority - right.priority || left.createdAt - right.createdAt)
        .map((binding) => ({ ...binding }))
    },

    async upsertBinding(input) {
      const existing = await this.getBinding(input.projectPath, input.ruleId)
      if (!existing) {
        return this.createBinding(input)
      }

      const record: ProjectRuleBindingRecord = {
        ...existing,
        enabled: input.enabled ?? existing.enabled,
        priority: input.priority ?? existing.priority,
        updatedAt: Date.now(),
      }
      bindingsById.set(record.id, record)
      return { ...record }
    },
  }

  const taskRuleSnapshotRepo: TaskRuleSnapshotRepo = {
    async listByTask(taskId) {
      return snapshots
        .filter((snapshot) => snapshot.taskId === taskId)
        .map((snapshot) => ({
          ...snapshot,
          content: JSON.parse(JSON.stringify(snapshot.content)) as Record<string, unknown>,
        }))
    },
  }

  const settingsRepo: SettingsRepo = {
    async listSettings() {
      return [...settingsByKey.values()].map(cloneSetting)
    },

    async getSetting(key) {
      const setting = settingsByKey.get(key)
      return setting ? cloneSetting(setting) : undefined
    },

    async upsertSetting(key, value, description) {
      const normalizedValue = value === undefined ? undefined : JSON.parse(JSON.stringify(value))
      const stored: Setting = {
        key,
        value: normalizedValue,
        description,
        updatedAt: Date.now(),
      }
      settingsByKey.set(key, stored)
      return cloneSetting(stored)
    },
  }

  const taskRepo: TaskRepo = {
    async createTask(input: CreateTaskInput) {
      const existingId = taskIdsByKey.get(input.key)
      if (existingId) {
        return cloneTask(tasksById.get(existingId)!)
      }

      const now = Date.now()
      const task: Task = {
        id: crypto.randomUUID(),
        key: input.key,
        status: 'queued',
        taskType: input.taskType ?? 'review',
        mrUrl: input.mrUrl,
        projectPath: input.projectPath,
        mrIid: input.mrIid,
        headSha: input.headSha,
        sourceBranch: input.sourceBranch,
        targetBranch: input.targetBranch,
        baseSha: input.baseSha,
        mergeBaseSha: input.mergeBaseSha,
        reviewStatus: input.reviewStatus ?? 'pending',
        publishStatus: input.publishStatus ?? 'pending',
        failureCode: input.failureCode,
        failureMessage: input.failureMessage,
        senderContext: input.senderContext ? { ...input.senderContext } : undefined,
        createdAt: now,
        updatedAt: now,
      }

      tasksById.set(task.id, task)
      taskIdsByKey.set(task.key, task.id)

      if (input.projectPath) {
        const bindings = await projectRuleBindingRepo.listByProject(input.projectPath)
        for (const binding of bindings) {
          if (!binding.enabled) continue
          const rule = await ruleRepo.getRule(binding.ruleId)
          if (!rule || !rule.enabled) continue
          snapshots.push({
            id: crypto.randomUUID(),
            taskId: task.id,
            ruleId: rule.id,
            ruleVersion: rule.version,
            content: JSON.parse(JSON.stringify(rule.content)) as Record<string, unknown>,
            createdAt: now,
          })
        }
      }

      await auditRepo.recordEvent(task.id, 'task.created', {
        key: task.key,
        taskType: task.taskType,
        projectPath: task.projectPath,
        mrIid: task.mrIid,
        headSha: task.headSha,
      })

      return cloneTask(task)
    },

    async findByKey(key) {
      const taskId = taskIdsByKey.get(key)
      if (!taskId) return undefined
      return cloneTask(tasksById.get(taskId)!)
    },

    async updateStatus(id, status: TaskStatus, result) {
      const task = tasksById.get(id)
      if (!task) return
      task.status = status
      task.updatedAt = Date.now()
      task.result = result ? JSON.parse(JSON.stringify(result)) as object : undefined
      if (result && typeof result === 'object') {
        const metadata = result as Record<string, unknown>
        if (typeof metadata['reviewStatus'] === 'string') {
          task.reviewStatus = metadata['reviewStatus'] as Task['reviewStatus']
        }
        if (typeof metadata['publishStatus'] === 'string') {
          task.publishStatus = metadata['publishStatus'] as Task['publishStatus']
        }
        if (typeof metadata['failureCode'] === 'string') {
          task.failureCode = metadata['failureCode']
        } else if (status === 'failed') {
          task.failureCode = 'unknown'
        }
        if (typeof metadata['failureMessage'] === 'string') {
          task.failureMessage = metadata['failureMessage']
        }
      } else if (status === 'failed') {
        task.failureCode = 'unknown'
      }
      await auditRepo.recordEvent(id, 'task.status_changed', { status })
    },

    async getTask(id) {
      const task = tasksById.get(id)
      return task ? cloneTask(task) : undefined
    },

    async listTasks(query = {}) {
      const { status, projectPath, limit = 20, offset = 0 } = query
      return [...tasksById.values()]
        .filter((task) => (status ? task.status === status : true))
        .filter((task) => (projectPath ? task.projectPath === projectPath : true))
        .sort((left, right) => right.createdAt - left.createdAt)
        .slice(offset, offset + limit)
        .map(cloneTask)
    },

    async countTasks(query = {}) {
      const { status, projectPath } = query
      return [...tasksById.values()]
        .filter((task) => (status ? task.status === status : true))
        .filter((task) => (projectPath ? task.projectPath === projectPath : true))
        .length
    },

    async listQueued(limit = 10) {
      return [...tasksById.values()]
        .filter((task) => task.status === 'queued')
        .sort((left, right) => left.createdAt - right.createdAt)
        .slice(0, limit)
        .map(cloneTask)
    },

    async deleteByKey(key) {
      const taskId = taskIdsByKey.get(key)
      if (!taskId) return
      await this.deleteTask(taskId)
    },

    async deleteTask(id) {
      const task = tasksById.get(id)
      if (!task) return
      tasksById.delete(id)
      const mappedKey = [...taskIdsByKey.entries()].find(([, value]) => value === id)?.[0]
      if (mappedKey) {
        taskIdsByKey.delete(mappedKey)
      } else {
        taskIdsByKey.delete(task.key)
      }

      const remainingSnapshots = snapshots.filter((snapshot) => snapshot.taskId !== id)
      snapshots.length = 0
      snapshots.push(...remainingSnapshots)

      const remainingEvents = auditEvents.filter((event) => event.taskId !== id)
      auditEvents.length = 0
      auditEvents.push(...remainingEvents)
    },
  }

  return {
    taskRepo,
    auditRepo,
    messageReceiptRepo,
    ruleRepo,
    projectRuleBindingRepo,
    taskRuleSnapshotRepo,
    settingsRepo,
  }
}
