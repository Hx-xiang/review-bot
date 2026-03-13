import { parseCommand } from './dingtalk/parseCommand.js'
import type { createTaskRepo } from './store/taskRepo.js'

export interface HandlerContext {
  repo: ReturnType<typeof createTaskRepo>
  sendReply: (text: string) => Promise<void>
}

export interface HandleResult {
  replyText: string
  taskId?: string
}

const HELP_TEXT = '支持的命令：review <MR_URL> | status <task_id>'

/**
 * Extract idempotency key from MR URL.
 * Uses projectPath + iid (headSha is filled in by the worker).
 * Example: https://gitlab.example.com/group/repo/-/merge_requests/42 → "group/repo:42"
 */
function extractKey(mrUrl: string): string {
  // Match /<namespace>/<project>/-/merge_requests/<iid>
  const match = mrUrl.match(/\/([^/]+\/[^/]+)\/-\/merge_requests\/(\d+)/)
  if (match) {
    return `${match[1]}:${match[2]}`
  }
  // Fallback: use the full URL
  return mrUrl
}

export async function handleMessage(
  text: string,
  ctx: HandlerContext,
): Promise<HandleResult> {
  const { repo } = ctx

  let cmd
  try {
    cmd = parseCommand(text)
  } catch {
    return { replyText: HELP_TEXT }
  }

  if (cmd.action === 'review') {
    const key = extractKey(cmd.mrUrl)
    const existing = repo.findByKey(key)

    if (existing && (existing.status === 'queued' || existing.status === 'running')) {
      return {
        replyText: `⏳ 已有任务进行中，task id: ${existing.id}`,
        taskId: existing.id,
      }
    }

    const task = repo.createTask(cmd.mrUrl, key)
    return {
      replyText: `✅ 已收到，正在 review...\ntask id: ${task.id}`,
      taskId: task.id,
    }
  }

  if (cmd.action === 'status') {
    const task = repo.getTask(cmd.taskId)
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
