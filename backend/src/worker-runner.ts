import type { GitLabClient } from './gitlab/client.js'
import type { AppConfig } from './config.js'
import type { SenderContext, TaskRepo } from './store/taskRepo.js'
import { runReview } from './review/worker.js'

const INTERVAL_MS = 30_000

export async function startWorkerRunner(deps: {
  repo: TaskRepo
  client: GitLabClient
  config: AppConfig
  sendReply: (text: string, senderContext?: SenderContext) => Promise<void>
}): Promise<void> {
  const { repo, client, config, sendReply } = deps

  const tick = async () => {
    const queued = await repo.listQueued()
    if (!queued.length) return

    const task = queued[0]
    if (!task) return

    await repo.updateStatus(task.id, 'running')

    try {
      // Parse projectPath and iid from mrUrl
      const match = task.mrUrl.match(/\/([^/]+\/[^/]+)\/-\/merge_requests\/(\d+)/)
      if (!match) {
        throw new Error(`Cannot parse MR URL: ${task.mrUrl}`)
      }
      const projectPath = match[1]
      const iid = parseInt(match[2], 10)

      const result = await runReview(
        client,
        projectPath,
        iid,
        '',
        { openrouterApiKey: (config as unknown as Record<string, string>)['openrouterApiKey'] ?? '' },
        undefined,
        config.gitlabCommentMode,
      )

      await repo.updateStatus(task.id, 'success', result as unknown as object)

      const blockingCount = result.blocking_findings.length
      const checksLine = `lint:${result.checks.lint} typecheck:${result.checks.typecheck} unit:${result.checks.unit}`
      const replyText = [
        `✅ Review 完成 (task: ${task.id})`,
        `摘要: ${result.summary}`,
        `阻断问题: ${blockingCount} 个`,
        `检查: ${checksLine}`,
      ].join('\n')

      await sendReply(replyText, task.senderContext)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      await repo.updateStatus(task.id, 'failed')
      await sendReply(`❌ review 失败: ${message}`, task.senderContext)
    }
  }

  setInterval(() => { void tick() }, INTERVAL_MS)
}
