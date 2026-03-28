import { and, asc, desc, eq, sql } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import {
  auditEvents,
  messageReceipts,
  projectRuleBindings,
  rules,
  systemSettings,
  taskRuleSnapshots,
  tasks,
} from './schema.js'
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

type ReviewDb = MySql2Database<typeof import('./schema.js')>

function mapTask(row: typeof tasks.$inferSelect): Task {
  return {
    id: row.id,
    key: row.key,
    status: row.status as TaskStatus,
    taskType: row.taskType as Task['taskType'],
    mrUrl: row.mrUrl,
    projectPath: row.projectPath ?? undefined,
    mrIid: row.mrIid ?? undefined,
    headSha: row.headSha ?? undefined,
    sourceBranch: row.sourceBranch ?? undefined,
    targetBranch: row.targetBranch ?? undefined,
    baseSha: row.baseSha ?? undefined,
    mergeBaseSha: row.mergeBaseSha ?? undefined,
    reviewStatus: row.reviewStatus as Task['reviewStatus'],
    publishStatus: row.publishStatus as Task['publishStatus'],
    failureCode: row.failureCode ?? undefined,
    failureMessage: row.failureMessage ?? undefined,
    result: row.resultJson ? row.resultJson as object : undefined,
    senderContext: (
      row.senderStaffId ||
      row.senderDingtalkId ||
      row.senderNick ||
      row.conversationId ||
      row.sessionWebhook ||
      row.sessionWebhookExpiredAt
    )
      ? {
          staffId: row.senderStaffId ?? undefined,
          dingtalkId: row.senderDingtalkId ?? undefined,
          nick: row.senderNick ?? undefined,
          conversationId: row.conversationId ?? undefined,
          sessionWebhook: row.sessionWebhook ?? undefined,
          sessionWebhookExpiredAt: row.sessionWebhookExpiredAt ?? undefined,
        }
      : undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapAuditEvent(row: typeof auditEvents.$inferSelect): AuditEvent {
  return {
    id: row.id,
    taskId: row.taskId,
    eventType: row.eventType,
    eventPayload: row.eventPayloadJson ? row.eventPayloadJson as Record<string, unknown> : undefined,
    createdAt: row.createdAt,
  }
}

function mapMessageReceipt(row: typeof messageReceipts.$inferSelect): MessageReceipt {
  return {
    messageId: row.messageId,
    taskId: row.taskId ?? undefined,
    replyText: row.replyText,
    mrUrl: row.mrUrl ?? undefined,
    createdAt: row.createdAt,
  }
}

function mapSetting(row: typeof systemSettings.$inferSelect): Setting {
  return {
    key: row.key,
    value: row.valueJson as unknown,
    description: row.description ?? undefined,
    updatedAt: row.updatedAt,
  }
}

function mapRuleRecord(row: typeof rules.$inferSelect): RuleRecord {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    description: row.description ?? undefined,
    enabled: row.enabled,
    content: row.contentJson as Record<string, unknown>,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapBindingRecord(row: typeof projectRuleBindings.$inferSelect): ProjectRuleBindingRecord {
  return {
    id: row.id,
    projectPath: row.projectPath,
    ruleId: row.ruleId,
    enabled: row.enabled,
    priority: row.priority,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function mapTaskRuleSnapshot(row: typeof taskRuleSnapshots.$inferSelect): TaskRuleSnapshot {
  return {
    id: row.id,
    taskId: row.taskId,
    ruleId: row.ruleId,
    ruleVersion: row.ruleVersion,
    content: row.contentJson as Record<string, unknown>,
    createdAt: row.createdAt,
  }
}

export function createDrizzleRepositories(db: ReviewDb): ReviewRepositories {
  function buildTaskFilters(status?: TaskStatus, projectPath?: string) {
    return [
      status ? eq(tasks.status, status) : undefined,
      projectPath ? eq(tasks.projectPath, projectPath) : undefined,
    ].filter((filter): filter is NonNullable<typeof filter> => Boolean(filter))
  }

  async function deleteTaskRecords(taskId: string): Promise<void> {
    await db.delete(taskRuleSnapshots).where(eq(taskRuleSnapshots.taskId, taskId))
    await db.delete(auditEvents).where(eq(auditEvents.taskId, taskId))
    await db.delete(tasks).where(eq(tasks.id, taskId))
  }

  const auditRepo: AuditRepo = {
    async recordEvent(taskId, eventType, eventPayload) {
      const event: typeof auditEvents.$inferInsert = {
        id: crypto.randomUUID(),
        taskId,
        eventType,
        eventPayloadJson: eventPayload,
        createdAt: Date.now(),
      }

      await db.insert(auditEvents).values(event)
      return mapAuditEvent(event as typeof auditEvents.$inferSelect)
    },

    async listByTask(taskId) {
      const rows = await db
        .select()
        .from(auditEvents)
        .where(eq(auditEvents.taskId, taskId))
        .orderBy(asc(auditEvents.createdAt))

      return rows.map(mapAuditEvent)
    },
  }

  const messageReceiptRepo: MessageReceiptRepo = {
    async getByMessageId(messageId) {
      const [row] = await db
        .select()
        .from(messageReceipts)
        .where(eq(messageReceipts.messageId, messageId))
        .limit(1)

      return row ? mapMessageReceipt(row) : undefined
    },

    async saveReceipt(input) {
      const existing = await this.getByMessageId(input.messageId)
      if (existing) {
        return existing
      }

      const record: typeof messageReceipts.$inferInsert = {
        messageId: input.messageId,
        taskId: input.taskId,
        replyText: input.replyText,
        mrUrl: input.mrUrl,
        createdAt: Date.now(),
      }

      await db.insert(messageReceipts).values(record)
      return mapMessageReceipt(record as typeof messageReceipts.$inferSelect)
    },
  }

  const ruleRepo: RuleRepo = {
    async upsertRule(input: CreateRuleInput) {
      const now = Date.now()
      const record: typeof rules.$inferInsert = {
        id: input.id ?? crypto.randomUUID(),
        name: input.name,
        code: input.code,
        description: input.description,
        enabled: input.enabled ?? true,
        contentJson: input.content,
        version: input.version ?? 1,
        createdAt: now,
        updatedAt: now,
      }

      await db
        .insert(rules)
        .values(record)
        .onDuplicateKeyUpdate({
          set: {
            name: record.name,
            description: record.description ?? null,
            enabled: record.enabled,
            contentJson: record.contentJson,
            version: record.version,
            updatedAt: now,
          },
        })

      const [row] = await db.select().from(rules).where(eq(rules.code, input.code)).limit(1)
      return mapRuleRecord(row!)
    },

    async getRule(id) {
      const [row] = await db.select().from(rules).where(eq(rules.id, id)).limit(1)
      return row ? mapRuleRecord(row) : undefined
    },

    async listRules() {
      const rows = await db
        .select()
        .from(rules)
        .orderBy(asc(rules.createdAt))

      return rows.map(mapRuleRecord)
    },
  }

  const projectRuleBindingRepo: ProjectRuleBindingRepo = {
    async createBinding(input: CreateProjectRuleBindingInput) {
      const now = Date.now()
      const record: typeof projectRuleBindings.$inferInsert = {
        id: input.id ?? crypto.randomUUID(),
        projectPath: input.projectPath,
        ruleId: input.ruleId,
        enabled: input.enabled ?? true,
        priority: input.priority ?? 100,
        createdAt: now,
        updatedAt: now,
      }

      await db.insert(projectRuleBindings).values(record)
      return mapBindingRecord(record as typeof projectRuleBindings.$inferSelect)
    },

    async getBinding(projectPath, ruleId) {
      const [row] = await db
        .select()
        .from(projectRuleBindings)
        .where(and(
          eq(projectRuleBindings.projectPath, projectPath),
          eq(projectRuleBindings.ruleId, ruleId),
        ))
        .limit(1)

      return row ? mapBindingRecord(row) : undefined
    },

    async listByProject(projectPath) {
      const rows = await db
        .select()
        .from(projectRuleBindings)
        .where(eq(projectRuleBindings.projectPath, projectPath))
        .orderBy(asc(projectRuleBindings.priority), asc(projectRuleBindings.createdAt))

      return rows.map(mapBindingRecord)
    },

    async upsertBinding(input) {
      const now = Date.now()
      const existing = await this.getBinding(input.projectPath, input.ruleId)

      if (!existing) {
        return this.createBinding(input)
      }

      await db
        .update(projectRuleBindings)
        .set({
          enabled: input.enabled ?? existing.enabled,
          priority: input.priority ?? existing.priority,
          updatedAt: now,
        })
        .where(eq(projectRuleBindings.id, existing.id))

      const [row] = await db.select().from(projectRuleBindings).where(eq(projectRuleBindings.id, existing.id)).limit(1)
      return mapBindingRecord(row!)
    },
  }

  const taskRuleSnapshotRepo: TaskRuleSnapshotRepo = {
    async listByTask(taskId) {
      const rows = await db
        .select()
        .from(taskRuleSnapshots)
        .where(eq(taskRuleSnapshots.taskId, taskId))
        .orderBy(asc(taskRuleSnapshots.createdAt))

      return rows.map(mapTaskRuleSnapshot)
    },
  }

  const settingsRepo: SettingsRepo = {
    async listSettings() {
      const rows = await db
        .select()
        .from(systemSettings)
        .orderBy(asc(systemSettings.key))

      return rows.map(mapSetting)
    },

    async getSetting(key) {
      const [row] = await db
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, key))
        .limit(1)

      return row ? mapSetting(row) : undefined
    },

    async upsertSetting(key, value, description) {
      const now = Date.now()
      await db
        .insert(systemSettings)
        .values({ key, valueJson: value, description, updatedAt: now })
        .onDuplicateKeyUpdate({
          set: {
            valueJson: value,
            description,
            updatedAt: now,
          },
        })

      const [row] = await db
        .select()
        .from(systemSettings)
        .where(eq(systemSettings.key, key))
        .limit(1)

      return mapSetting(row!)
    },
  }

  const taskRepo: TaskRepo = {
    async createTask(input: CreateTaskInput) {
      const [existing] = await db.select().from(tasks).where(eq(tasks.key, input.key)).limit(1)
      if (existing) {
        return mapTask(existing)
      }

      const now = Date.now()
      const record: typeof tasks.$inferInsert = {
        id: crypto.randomUUID(),
        key: input.key,
        status: 'queued',
        taskType: input.taskType ?? 'review',
        reviewStatus: input.reviewStatus ?? 'pending',
        publishStatus: input.publishStatus ?? 'pending',
        mrUrl: input.mrUrl,
        projectPath: input.projectPath,
        mrIid: input.mrIid,
        headSha: input.headSha,
        sourceBranch: input.sourceBranch,
        targetBranch: input.targetBranch,
        baseSha: input.baseSha,
        mergeBaseSha: input.mergeBaseSha,
        failureCode: input.failureCode,
        failureMessage: input.failureMessage,
        resultJson: null,
        senderStaffId: input.senderContext?.staffId,
        senderDingtalkId: input.senderContext?.dingtalkId,
        senderNick: input.senderContext?.nick,
        conversationId: input.senderContext?.conversationId,
        sessionWebhook: input.senderContext?.sessionWebhook,
        sessionWebhookExpiredAt: input.senderContext?.sessionWebhookExpiredAt,
        createdAt: now,
        updatedAt: now,
      }

      await db.insert(tasks).values(record)

      if (input.projectPath) {
        const activeRules = await db
          .select({
            rule: rules,
            binding: projectRuleBindings,
          })
          .from(projectRuleBindings)
          .innerJoin(rules, eq(projectRuleBindings.ruleId, rules.id))
          .where(and(
            eq(projectRuleBindings.projectPath, input.projectPath),
            eq(projectRuleBindings.enabled, true),
            eq(rules.enabled, true),
          ))
          .orderBy(asc(projectRuleBindings.priority), asc(projectRuleBindings.createdAt))

        if (activeRules.length > 0) {
          await db.insert(taskRuleSnapshots).values(
            activeRules.map(({ rule }) => ({
              id: crypto.randomUUID(),
              taskId: record.id,
              ruleId: rule.id,
              ruleVersion: rule.version,
              contentJson: rule.contentJson,
              createdAt: now,
            })),
          )
        }
      }

      await auditRepo.recordEvent(record.id, 'task.created', {
        key: record.key,
        taskType: record.taskType,
        projectPath: record.projectPath,
        mrIid: record.mrIid,
        headSha: record.headSha,
      })

      return mapTask(record as typeof tasks.$inferSelect)
    },

    async findByKey(key) {
      const [row] = await db.select().from(tasks).where(eq(tasks.key, key)).limit(1)
      return row ? mapTask(row) : undefined
    },

    async updateStatus(id, status: TaskStatus, result) {
      const now = Date.now()
      const metadata = result && typeof result === 'object' ? result as Record<string, unknown> : undefined
      await db
        .update(tasks)
        .set({
          status,
          reviewStatus: typeof metadata?.['reviewStatus'] === 'string'
            ? metadata['reviewStatus'] as Task['reviewStatus']
            : undefined,
          publishStatus: typeof metadata?.['publishStatus'] === 'string'
            ? metadata['publishStatus'] as Task['publishStatus']
            : undefined,
          failureCode: typeof metadata?.['failureCode'] === 'string'
            ? metadata['failureCode']
            : status === 'failed'
              ? 'unknown'
              : null,
          failureMessage: typeof metadata?.['failureMessage'] === 'string'
            ? metadata['failureMessage']
            : undefined,
          resultJson: result ?? null,
          updatedAt: now,
        })
        .where(eq(tasks.id, id))

      await auditRepo.recordEvent(id, 'task.status_changed', { status })
    },

    async getTask(id) {
      const [row] = await db.select().from(tasks).where(eq(tasks.id, id)).limit(1)
      return row ? mapTask(row) : undefined
    },

    async listTasks(query = {}) {
      const { status, projectPath, limit = 20, offset = 0 } = query
      const filters = buildTaskFilters(status, projectPath)

      const baseQuery = db.select().from(tasks)
      const rowsQuery = filters.length > 0
        ? baseQuery.where(and(...filters))
        : baseQuery

      const rows = await rowsQuery
        .orderBy(desc(tasks.createdAt))
        .limit(limit)
        .offset(offset)

      return rows.map(mapTask)
    },

    async countTasks(query = {}) {
      const { status, projectPath } = query
      const filters = buildTaskFilters(status, projectPath)

      const countQuery = filters.length > 0
        ? db
            .select({ value: sql<number>`count(*)`.mapWith(Number) })
            .from(tasks)
            .where(and(...filters))
        : db.select({ value: sql<number>`count(*)`.mapWith(Number) }).from(tasks)

      const [row] = await countQuery
      return Number(row?.value ?? 0)
    },

    async listQueued(limit = 10) {
      const rows = await db
        .select()
        .from(tasks)
        .where(eq(tasks.status, 'queued'))
        .orderBy(asc(tasks.createdAt))
        .limit(limit)

      return rows.map(mapTask)
    },

    async deleteByKey(key) {
      const existing = await this.findByKey(key)
      if (!existing) return

      await deleteTaskRecords(existing.id)
    },

    async deleteTask(id) {
      await deleteTaskRecords(id)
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
