import type { SenderContext, TaskStatus } from '../../store/types.js'

const TASK_STATUSES = new Set<TaskStatus>(['queued', 'running', 'success', 'partial', 'failed', 'stale'])
const MANUAL_TASK_STATUSES = new Set<TaskStatus>(['queued', 'running', 'success', 'failed', 'stale'])

export interface AdminTaskListQueryDto {
  status?: TaskStatus
  projectPath?: string
  page: number
  pageSize: number
}

export interface CreateManualTaskDto {
  mrUrl: string
  projectPath?: string
  mrIid?: number
  headSha?: string
  status?: TaskStatus
  senderContext?: SenderContext
}

export interface SettingUpsertDto {
  key: string
  value: unknown
  description?: string
}

export function parseAdminTaskListQuery(query: Record<string, unknown>): AdminTaskListQueryDto {
  const status = typeof query.status === 'string' ? query.status : undefined
  if (status && !TASK_STATUSES.has(status as TaskStatus)) {
    throw new Error(`invalid task status: ${status}`)
  }

  const projectPath = typeof query.projectPath === 'string' && query.projectPath.length > 0
    ? query.projectPath
    : undefined

  const page = parsePositiveInt(query.page, 1)
  const pageSize = parsePositiveInt(query.pageSize, 20, 1, 100)

  return {
    status: status as TaskStatus | undefined,
    projectPath,
    page,
    pageSize,
  }
}

export function parseCreateManualTaskDto(body: Record<string, unknown>): CreateManualTaskDto {
  if (typeof body.mrUrl !== 'string' || body.mrUrl.trim().length === 0) {
    throw new Error('mrUrl is required')
  }

  const mrUrl = body.mrUrl.trim()
  const projectPath = typeof body.projectPath === 'string' && body.projectPath.length > 0 ? body.projectPath : undefined
  const mrIid = toOptionalNumber(body.mrIid)
  const headSha = typeof body.headSha === 'string' && body.headSha.length > 0 ? body.headSha : undefined

  const status = typeof body.status === 'string' ? body.status : undefined
  if (status && !TASK_STATUSES.has(status as TaskStatus)) {
    throw new Error(`invalid task status: ${status}`)
  }
  if (status && !MANUAL_TASK_STATUSES.has(status as TaskStatus)) {
    throw new Error(`manual task status does not support ${status}`)
  }

  const senderContext = buildSenderContext(body)

  return {
    mrUrl,
    projectPath,
    mrIid,
    headSha,
    status: status as TaskStatus | undefined,
    senderContext,
  }
}

export function parseUpsertSettingDto(params: Record<string, unknown>, body: Record<string, unknown>): SettingUpsertDto {
  if (typeof params.key !== 'string' || params.key.trim().length === 0) {
    throw new Error('setting key is required')
  }

  if (!('value' in body)) {
    throw new Error('value is required')
  }

  const description = typeof body.description === 'string' ? body.description : undefined

  return {
    key: params.key.trim(),
    value: body.value,
    description,
  }
}

function parsePositiveInt(value: unknown, defaultValue: number, min = 1, max = 100): number {
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number.parseInt(value, 10)
    if (Number.isInteger(parsed) && parsed >= min && parsed <= max) {
      return parsed
    }
    throw new Error(`value must be an integer between ${min} and ${max}`)
  }

  if (typeof value === 'number') {
    if (Number.isInteger(value) && value >= min && value <= max) {
      return value
    }
    throw new Error(`value must be an integer between ${min} and ${max}`)
  }

  return defaultValue
}

function toOptionalNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') return undefined
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) {
    throw new Error('expected a numeric value')
  }
  return parsed
}

function buildSenderContext(input: Record<string, unknown>): SenderContext | undefined {
  const context: SenderContext = {
    staffId: typeof input.senderStaffId === 'string' && input.senderStaffId.length > 0 ? input.senderStaffId : undefined,
    dingtalkId: typeof input.senderDingtalkId === 'string' && input.senderDingtalkId.length > 0 ? input.senderDingtalkId : undefined,
    nick: typeof input.senderNick === 'string' && input.senderNick.length > 0 ? input.senderNick : undefined,
    conversationId: typeof input.conversationId === 'string' && input.conversationId.length > 0 ? input.conversationId : undefined,
    sessionWebhook: typeof input.sessionWebhook === 'string' && input.sessionWebhook.length > 0 ? input.sessionWebhook : undefined,
    sessionWebhookExpiredAt: toOptionalNumber(input.sessionWebhookExpiredAt),
  }

  return Object.values(context).some((value) => value !== undefined) ? context : undefined
}
