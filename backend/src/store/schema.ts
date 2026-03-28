import {
  bigint,
  boolean,
  int,
  json,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/mysql-core'

export const tasks = mysqlTable('tasks', {
  id: varchar('id', { length: 191 }).primaryKey(),
  key: varchar('task_key', { length: 255 }).notNull().unique(),
  status: varchar('status', { length: 32 }).notNull(),
  taskType: varchar('task_type', { length: 32 }).notNull().default('review'),
  reviewStatus: varchar('review_status', { length: 32 }).notNull().default('pending'),
  publishStatus: varchar('publish_status', { length: 32 }).notNull().default('pending'),
  mrUrl: text('mr_url').notNull(),
  projectPath: varchar('project_path', { length: 255 }),
  mrIid: int('mr_iid'),
  headSha: varchar('head_sha', { length: 191 }),
  sourceBranch: varchar('source_branch', { length: 191 }),
  targetBranch: varchar('target_branch', { length: 191 }),
  baseSha: varchar('base_sha', { length: 191 }),
  mergeBaseSha: varchar('merge_base_sha', { length: 191 }),
  failureCode: varchar('failure_code', { length: 128 }),
  failureMessage: text('failure_message'),
  resultJson: json('result_json'),
  senderStaffId: varchar('sender_staff_id', { length: 191 }),
  senderDingtalkId: varchar('sender_dingtalk_id', { length: 191 }),
  senderNick: varchar('sender_nick', { length: 191 }),
  conversationId: varchar('conversation_id', { length: 191 }),
  sessionWebhook: text('session_webhook'),
  sessionWebhookExpiredAt: bigint('session_webhook_expired_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
})

export const auditEvents = mysqlTable('audit_events', {
  id: varchar('id', { length: 191 }).primaryKey(),
  taskId: varchar('task_id', { length: 191 }).notNull(),
  eventType: varchar('event_type', { length: 64 }).notNull(),
  eventPayloadJson: json('event_payload_json'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
})

export const messageReceipts = mysqlTable('message_receipts', {
  messageId: varchar('message_id', { length: 191 }).primaryKey(),
  taskId: varchar('task_id', { length: 191 }),
  replyText: text('reply_text').notNull(),
  mrUrl: text('mr_url'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
})


export const systemSettings = mysqlTable('system_settings', {
  key: varchar('setting_key', { length: 191 }).primaryKey(),
  valueJson: json('value_json').notNull(),
  description: text('description'),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
})

export const rules = mysqlTable('rules', {
  id: varchar('id', { length: 191 }).primaryKey(),
  name: varchar('name', { length: 191 }).notNull(),
  code: varchar('code', { length: 191 }).notNull().unique(),
  description: text('description'),
  enabled: boolean('enabled').notNull().default(true),
  contentJson: json('content_json').notNull(),
  version: int('version').notNull().default(1),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
})

export const projectRuleBindings = mysqlTable('project_rule_bindings', {
  id: varchar('id', { length: 191 }).primaryKey(),
  projectPath: varchar('project_path', { length: 255 }).notNull(),
  ruleId: varchar('rule_id', { length: 191 }).notNull(),
  enabled: boolean('enabled').notNull().default(true),
  priority: int('priority').notNull().default(100),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  updatedAt: bigint('updated_at', { mode: 'number' }).notNull(),
})

export const taskRuleSnapshots = mysqlTable('task_rule_snapshots', {
  id: varchar('id', { length: 191 }).primaryKey(),
  taskId: varchar('task_id', { length: 191 }).notNull(),
  ruleId: varchar('rule_id', { length: 191 }).notNull(),
  ruleVersion: int('rule_version').notNull(),
  contentJson: json('content_json').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
})
