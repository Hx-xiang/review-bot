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
}

const HELP_TEXT = '支持的命令：review <MR_URL> | status <task_id>'

/**
 * Extract idempotency key from MR URL + headSha.
 * Uses projectPath + iid + headSha for cache key.
 * Example: https://gitlab.example.com/group/repo/-/merge_requests/42 + abc123 → "group/repo:42:abc123"
 */
function extractKey(mrUrl: string, headSha: string): string {
  // Match /<namespace>/<project>/-/merge_requests/<iid>
  const match = mrUrl.match(/\/([^/]+\/[^/]+)\/-\/merge_requests\/(\d+)/)
  if (!match) {
    throw new Error(`Cannot parse MR URL: ${mrUrl}`)
  }
  return `${match[1]}:${match[2]}:${headSha}`
}

/**
 * Parse project path and iid from MR URL
 */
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
  } catch {
    return { replyText: HELP_TEXT }
  }

  if (cmd.action === 'review') {
    // Parse MR URL to get project path and iid
    let projectPath: string
    let iid: number
    try {
      const parsed = parseMrUrl(cmd.mrUrl)
      projectPath = parsed.projectPath
      iid = parsed.iid
    } catch (err) {
      return { replyText: `❌ 无法解析 MR URL: ${(err as Error).message}` }
    }

    // Fetch MR to get current headSha
    let headSha: string
    try {
      const mr = await client.getMergeRequest(projectPath, iid)
      headSha = mr.sha
    } catch (err) {
      return { replyText: `❌ 获取 MR 信息失败: ${(err as Error).message}` }
    }

    // Build idempotency key with headSha
    const key = extractKey(cmd.mrUrl, headSha)
    const existing = await repo.findByKey(key)

    // If already exists, return cached result based on status
    if (existing) {
      if (existing.status === 'success') {
        const result = existing.result as { summary?: string; blocking?: number; checks?: unknown[] } | undefined
        const summary = result?.summary || '无摘要'
        const blockingCount = result?.blocking || 0
        const checksCount = result?.checks?.length || 0
        return {
          replyText: `✅ 审查已完成（缓存结果）\n\n${summary}\n\n🔴 Blocking: ${blockingCount} | ✅ Checks: ${checksCount}\n\ntask id: ${existing.id}`,
          taskId: existing.id,
        }
      }

      if (existing.status === 'queued' || existing.status === 'running') {
        return {
          replyText: `⏳ 正在审查中，task id: ${existing.id}`,
          taskId: existing.id,
        }
      }

      if (existing.status === 'failed') {
        // Failed task - delete and retry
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
          replyText: `❌ 上次审查失败，正在重新提交...\ntask id: ${task.id}`,
          taskId: task.id,
        }
      }
    }

    // No existing task - create new one
    const task = await repo.createTask({
      mrUrl: cmd.mrUrl,
      key,
      projectPath,
      mrIid: iid,
      headSha,
      senderContext,
    })
    return {
      replyText: `✅ 已收到，正在 review...\ntask id: ${task.id}`,
      taskId: task.id,
    }
  }

  if (cmd.action === 'status') {
    const task = await repo.getTask(cmd.taskId)
    if (!task) {
      return { replyText: `未找到任务 ${cmd.taskId}` }
    }
    return {
      replyText: `任务 ${task.id}\n状态: ${task.status}\nMR: ${task.mrUrl}`,
      taskId: task.id,
    }
  }

  return { replyText: HELP_TEXT }
}
