import { parseCommand } from './dingtalk/parseCommand.js'
import type { SenderContext, TaskRepo } from './store/taskRepo.js'
import type { GitLabClient } from './gitlab/client.js'

export interface HandlerContext {
  repo: TaskRepo
  client: GitLabClient
  sendReply: (text: string) => Promise<void>
  senderContext?: SenderContext
}

export interface HandleResult {
  replyText: string
  taskId?: string
  mrUrl?: string
}

const HELP_TEXT = '我没有识别到可 review 的 GitLab MR 链接。\n目前仅支持 https://git-web.shulex-tech.com 下的 Merge Request 链接。'
const REVIEW_ACCEPTED_ACK = '已收到，正在处理，请稍候。'
const REVIEW_RETRY_LATER = 'review 提交失败，请稍后重试。'

function mapParseErrorToReply(error: Error): string {
  const message = error.message
  if (message.includes('multiple urls')) {
    return '我一次只支持处理一个 MR。\n请每次只发送一个 GitLab Merge Request 链接。'
  }
  if (message.includes('unsupported host')) {
    return '这个链接目前不在支持范围内。\n当前仅支持 https://git-web.shulex-tech.com 下的 Merge Request 链接。'
  }
  if (message.includes('invalid mr url')) {
    return '这个链接看起来不是有效的 GitLab Merge Request 链接。\n请直接发送 MR 链接，例如：https://git-web.shulex-tech.com/<group>/<repo>/-/merge_requests/123'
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

export async function handleMessage(
  text: string,
  ctx: HandlerContext,
): Promise<HandleResult> {
  const { repo, client, senderContext } = ctx

  let cmd
  try {
    cmd = parseCommand(text)
  } catch (error) {
    return { replyText: mapParseErrorToReply(error as Error) }
  }

  if (cmd.action === 'review') {
    let projectPath: string
    let iid: number
    try {
      const parsed = parseMrUrl(cmd.mrUrl)
      projectPath = parsed.projectPath
      iid = parsed.iid
    } catch (err) {
      return { replyText: `❌ 无法解析 MR URL: ${(err as Error).message}` }
    }

    let headSha: string
    try {
      const mr = await client.getMergeRequest(projectPath, iid)
      headSha = mr.sha
    } catch (err) {
      return { replyText: mapGitLabErrorToReply(err as Error) }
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

  return { replyText: HELP_TEXT }
}
