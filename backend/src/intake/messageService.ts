import type { AppConfig } from '../config.js'
import type { ParsedCommand } from '../dingtalk/parseCommand.js'
import type { ConfigurableGitLabClient } from '../gitlab/client.js'
import type { SenderContext, ReviewRepositories, TaskRepo } from '../store/taskRepo.js'

export interface MessageIntakeInput {
  text: string
  messageId?: string
  senderContext?: SenderContext
}

export interface MessageIntakeResult {
  duplicate: boolean
  replyText: string
  taskId?: string
  mrUrl?: string
}

export interface MessageIntakeServiceDeps {
  repositories: ReviewRepositories
  client: ConfigurableGitLabClient
  config: AppConfig
  parse: (text: string, allowedHosts: string[]) => ParsedCommand
}

const HELP_TEXT = '我没有识别到可 review 的 GitLab MR 链接。\n目前仅支持配置中心里登记的 GitLab 域名。'
const REVIEW_ACCEPTED_ACK = '已收到，正在处理，请稍候。'
const REVIEW_RETRY_LATER = 'review 提交失败，请稍后重试。'

const HOST_CACHE_TTL_MS = 5 * 60 * 1000
let allowedHostsCache: { hosts: string[]; expiresAt: number } = { hosts: [], expiresAt: 0 }

function addHost(target: Set<string>, value?: string) {
  if (!value) return
  try {
    const parsed = new URL(value.includes('://') ? value : `https://${value}`)
    target.add(parsed.hostname)
  } catch {
    // ignore
  }
}

async function resolveAllowedHosts(repositories: ReviewRepositories, config: AppConfig): Promise<string[]> {
  if (allowedHostsCache.hosts.length > 0 && allowedHostsCache.expiresAt > Date.now()) {
    return allowedHostsCache.hosts
  }

  const hosts = new Set<string>()
  addHost(hosts, config.gitlabBaseUrl)

  try {
    const setting = await repositories.settingsRepo.getSetting?.('gitlab_base_url')
    if (setting && typeof setting.value === 'string') {
      setting.value.split(/[,\n]/).map((part) => part.trim()).filter(Boolean).forEach((part) => addHost(hosts, part))
    }
  } catch {
    // ignore
  }

  const resolved = [...hosts]
  allowedHostsCache = { hosts: resolved, expiresAt: Date.now() + HOST_CACHE_TTL_MS }
  return resolved
}

function mapParseErrorToReply(error: Error): string {
  const message = error.message
  if (message.includes('multiple urls')) {
    return '我一次只支持处理一个 MR。\n请每次只发送一个 GitLab Merge Request 链接。'
  }
  if (message.includes('unsupported host')) {
    return '这个链接目前不在支持范围内。\n当前仅支持配置中心里登记的 GitLab 域名。'
  }
  if (message.includes('invalid mr url')) {
    return '这个链接看起来不是有效的 GitLab Merge Request 链接。\n请直接发送 MR 链接，例如：https://git.example.com/<group>/<repo>/-/merge_requests/123'
  }
  return HELP_TEXT
}

function mapGitLabErrorToReply(error: Error): string {
  const message = error.message
  if (message.includes('permission denied') || message.includes('HTTP 401') || message.includes('HTTP 403')) {
    return '我暂时没有权限读取这个 MR 所在仓库。\n请确认当前 bot 账号是否已加入对应项目，并具备读取 Merge Request 的权限。'
  }
  if (message.includes('resource not found') || message.includes('HTTP 404')) {
    return '我没能读取到这个 MR。\n可能是链接有误，或者该 MR 当前不可访问，请你确认链接是否正确。'
  }
  return REVIEW_RETRY_LATER
}

function extractKey(mrUrl: string, headSha: string): string {
  const match = mrUrl.match(/\/([^/]+\/[^/]+)\/-\/merge_requests\/(\d+)/)
  if (!match) {
    throw new Error(`Cannot parse MR URL: ${mrUrl}`)
  }
  return `${match[1]}:${match[2]}:${headSha}`
}

function parseMrUrl(mrUrl: string): { projectPath: string; iid: number } {
  const match = mrUrl.match(/\/([^/]+\/[^/]+)\/-\/merge_requests\/(\d+)/)
  if (!match) {
    throw new Error(`Cannot parse MR URL: ${mrUrl}`)
  }

  return {
    projectPath: match[1],
    iid: parseInt(match[2], 10),
  }
}

async function submitReviewTask(
  cmd: Extract<ParsedCommand, { action: 'review' }>,
  repo: TaskRepo,
  repositories: ReviewRepositories,
  client: ConfigurableGitLabClient,
  senderContext?: SenderContext,
): Promise<Omit<MessageIntakeResult, 'duplicate'>> {
  let projectPath: string
  let iid: number
  try {
    const parsed = parseMrUrl(cmd.mrUrl)
    projectPath = parsed.projectPath
    iid = parsed.iid
  } catch (error) {
    return { replyText: `❌ 无法解析 MR URL: ${(error as Error).message}` }
  }

  let headSha: string
  try {
    const mr = await client.getMergeRequest(projectPath, iid)
    headSha = mr.sha
  } catch (error) {
    return { replyText: mapGitLabErrorToReply(error as Error) }
  }

  const key = extractKey(cmd.mrUrl, headSha)
  const existing = await repo.findByKey(key)
  if (existing) {
    if (existing.status === 'queued' || existing.status === 'running') {
      return {
        replyText: REVIEW_ACCEPTED_ACK,
        taskId: existing.id,
        mrUrl: cmd.mrUrl,
      }
    }

    if (existing.status === 'failed') {
      await repo.deleteByKey(key)
    }

    if (existing.status === 'success') {
      await repo.deleteByKey(key)
    }
  }

  const task = await repo.createTask({
    mrUrl: cmd.mrUrl,
    key,
    projectPath,
    mrIid: iid,
    headSha,
    senderContext,
  })

  return {
    replyText: REVIEW_ACCEPTED_ACK,
    taskId: task.id,
    mrUrl: cmd.mrUrl,
  }
}

export function createMessageIntakeService(deps: MessageIntakeServiceDeps) {
  const { repositories, client, config, parse } = deps

  return {
    async submit(input: MessageIntakeInput): Promise<MessageIntakeResult> {
      if (input.messageId) {
        const existingReceipt = await repositories.messageReceiptRepo.getByMessageId(input.messageId)
        if (existingReceipt) {
          return {
            duplicate: true,
            replyText: existingReceipt.replyText,
            taskId: existingReceipt.taskId,
            mrUrl: existingReceipt.mrUrl,
          }
        }
      }

      let result: Omit<MessageIntakeResult, 'duplicate'>
      let allowedHosts: string[]
      try {
        allowedHosts = await resolveAllowedHosts(repositories, config)
      } catch (error) {
        console.error('[intake] failed to resolve allowed hosts', {
          error: error instanceof Error ? error.message : String(error),
        })
        result = { replyText: REVIEW_RETRY_LATER }
        if (input.messageId) {
          await repositories.messageReceiptRepo.saveReceipt({
            messageId: input.messageId,
            taskId: result.taskId,
            replyText: result.replyText,
            mrUrl: result.mrUrl,
          })
        }
        return {
          duplicate: false,
          ...result,
        }
      }

      let cmd: ParsedCommand
      try {
        cmd = parse(input.text, allowedHosts)
      } catch (error) {
        result = { replyText: mapParseErrorToReply(error as Error) }
        if (input.messageId) {
          await repositories.messageReceiptRepo.saveReceipt({
            messageId: input.messageId,
            taskId: result.taskId,
            replyText: result.replyText,
            mrUrl: result.mrUrl,
          })
        }
        return {
          duplicate: false,
          ...result,
        }
      }

      try {
        result = await submitReviewTask(cmd, repositories.taskRepo, repositories, client, input.senderContext)
      } catch (error) {
        console.error('[intake] review submission failed', {
          error: error instanceof Error ? error.message : String(error),
        })
        result = { replyText: REVIEW_RETRY_LATER }
      }

      if (input.messageId) {
        await repositories.messageReceiptRepo.saveReceipt({
          messageId: input.messageId,
          taskId: result.taskId,
          replyText: result.replyText,
          mrUrl: result.mrUrl,
        })
      }

      return {
        duplicate: false,
        ...result,
      }
    },
  }
}
