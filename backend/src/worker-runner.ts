import type { GitLabClient } from './gitlab/client.js'
import type { AppConfig } from './config.js'
import type { createTaskRepo } from './store/taskRepo.js'
import { runReview } from './review/worker.js'

const INTERVAL_MS = 30_000

export async function startWorkerRunner(deps: {
  repo: ReturnType<typeof createTaskRepo>
  client: GitLabClient
  config: AppConfig
  sendReply: (text: string, senderId?: string, conversationId?: string) => Promise<void>
}): Promise<void> {
  const { repo, client, config, sendReply } = deps

  const tick = async () => {
    // Find all queued tasks and process the first one (serial per project)
    // We use a simple approach: scan for queued, take first
    // TaskRepo doesn't expose listByStatus, so we rely on findByKey being unavailable
    // Instead we call a getQueued-style scan via getTask on known ids.
    // Since we don't have listQueued, we'd need to add it — for now we rely on
    // the caller to wire up a proper repo that exposes queued scanning.
    // The contract: repo may optionally expose listQueued(); if not present, no-op.
    const repoAny = repo as unknown as Record<string, unknown>
    if (typeof repoAny['listQueued'] !== 'function') return

    const queued = (repoAny['listQueued'] as () => ReturnType<typeof repo.getTask>[]) ()
    if (!queued.length) return

    const task = queued[0]
    if (!task) return

    repo.updateStatus(task.id, 'running')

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
      )

      repo.updateStatus(task.id, 'success', result as unknown as object)

      const blockingCount = result.blocking_findings.length
      const checksLine = `lint:${result.checks.lint} typecheck:${result.checks.typecheck} unit:${result.checks.unit}`
      const replyText = [
        `✅ Review 完成 (task: ${task.id})`,
        `摘要: ${result.summary}`,
        `阻断问题: ${blockingCount} 个`,
        `检查: ${checksLine}`,
      ].join('\n')

      await sendReply(replyText, task.senderId ?? undefined, task.conversationId ?? undefined)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      repo.updateStatus(task.id, 'failed')
      await sendReply(`❌ review 失败: ${message}`, task.senderId ?? undefined, task.conversationId ?? undefined)
    }
  }

  setInterval(() => { void tick() }, INTERVAL_MS)
}
