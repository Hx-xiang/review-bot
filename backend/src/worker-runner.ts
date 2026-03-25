import type { GitLabClient } from './gitlab/client.js'
import type { AppConfig } from './config.js'
import type { SenderContext, Task, TaskRepo } from './store/taskRepo.js'
import { runReview } from './review/worker.js'
import { publishFindings } from './review/publishFindings.js'
import type { ReviewFinding, ReviewResult } from './review/types.js'

const INTERVAL_MS = 30_000
const locallyActiveTaskIds = new Set<string>()

function formatChecksInline(result: ReviewResult): string {
  return `lint:${result.checks.lint} typecheck:${result.checks.typecheck} unit:${result.checks.unit}`
}

function formatFindingLine(finding: ReviewFinding): string {
  const location = finding.file
    ? finding.kind === 'line-comment'
      ? `${finding.file}:${finding.newLine ?? finding.oldLine ?? '?'}`
      : finding.file
    : 'overview'
  const fallbackReason = finding.kind === 'overview-comment'
    ? ` [fallback:${finding.fallbackReason}]`
    : ''
  return `- [${finding.severity}] ${location}${fallbackReason} ${finding.summary}: ${finding.body}`
}

function formatFallbackReasons(fallbackReasons: Record<string, number>): string[] {
  return Object.entries(fallbackReasons)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([reason, count]) => `- ${reason}: ${count}`)
}

function buildOverviewNote(
  result: ReviewResult,
  postedLineComments: number,
  fallbackFindings: ReviewFinding[],
  fallbackReasons: Record<string, number>,
): string {
  const blockingCount = result.blocking_findings.length
  const lines = [
    '## 🤖 AI Code Review',
    '',
    `**摘要**`,
    result.summary || '无',
    '',
    `**评论发布**`,
    `- 已挂行 ${postedLineComments} 条 / 回退 ${fallbackFindings.length} 条 / 阻断问题 ${blockingCount} 个 / 检查结果 ${formatChecksInline(result)}`,
  ]

  if (fallbackFindings.length > 0) {
    lines.push('', '**回退原因统计**', ...formatFallbackReasons(fallbackReasons))
    lines.push('', `**回退到 Overview 的 Findings（${fallbackFindings.length}）**`, ...fallbackFindings.map(formatFindingLine))
  }

  return lines.join('\n')
}

export async function startWorkerRunner(deps: {
  repo: TaskRepo
  client: GitLabClient
  config: AppConfig
  sendReply: (text: string, senderContext?: SenderContext) => Promise<void>
}): Promise<void> {
  const { repo, client, config, sendReply } = deps

  const tick = async () => {
    try {
      const queued = await repo.listQueued()
      if (!queued.length) return

      const task = queued[0]
      if (!task) return

      await runTask(task)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      const stack = err instanceof Error ? err.stack : undefined
      console.error('[worker-runner] tick failed', { error: message, stack })
    }
  }

  const runTask = async (task: Task) => {
    if (locallyActiveTaskIds.has(task.id)) {
      return
    }

    locallyActiveTaskIds.add(task.id)
    try {
      await repo.updateStatus(task.id, 'running')

      try {
        // Parse projectPath and iid from mrUrl
        const match = task.mrUrl.match(/\/([^/]+\/[^/]+)\/-\/merge_requests\/(\d+)/)
        if (!match) {
          throw new Error(`Cannot parse MR URL: ${task.mrUrl}`)
        }
        const projectPath = match[1]
        const iid = parseInt(match[2], 10)

        console.info('[worker-runner] starting review', {
          taskId: task.id,
          mrUrl: task.mrUrl,
          projectPath,
          iid,
          hasSenderContext: Boolean(task.senderContext),
        })

        const result = await runReview(
          client,
          projectPath,
          iid,
          '',
          {
            openrouterApiKey: config.openrouterApiKey ?? '',
            model: config.openrouterModel,
          },
          undefined,
          config.gitlabCommentMode,
        )

        let postedLineComments = 0
        let fallbackFindings: ReviewFinding[] = []
        let fallbackReasons: Record<string, number> = {}

        if (config.gitlabCommentMode === 'on') {
          const publishResult = await publishFindings({
            client,
            projectPath,
            iid,
            review: result,
          })
          postedLineComments = publishResult.postedLineComments
          fallbackFindings = publishResult.fallbackFindings
          fallbackReasons = publishResult.fallbackReasons

          await client.postMergeRequestNote(
            projectPath,
            iid,
            buildOverviewNote(result, postedLineComments, fallbackFindings, fallbackReasons),
          )
        }

        const finalResult = {
          ...result,
          commentSummary: {
            postedLineComments,
            fallbackCount: fallbackFindings.length,
            fallbackReasons,
          },
        }

        await repo.updateStatus(task.id, 'success', finalResult as unknown as object)

        const blockingCount = result.blocking_findings.length
        const checksLine = formatChecksInline(result)
        const blockingDetails = result.blocking_findings.length > 0
          ? `\n阻断问题明细:\n${result.blocking_findings.map((finding) => {
            const location = finding.line ? `${finding.file}:${finding.line}` : finding.file
            return `- [${finding.severity}] ${location} ${finding.message}`
          }).join('\n')}`
          : ''
        const replyText = [
          `✅ Review 完成 (task: ${task.id})`,
          `摘要: ${result.summary}`,
          `评论发布: 已挂行 ${postedLineComments} 条 / 回退 ${fallbackFindings.length} 条`,
          `阻断问题: ${blockingCount} 个`,
          `${blockingDetails}`.trim(),
          `检查: ${checksLine}`,
        ].filter(Boolean).join('\n')

        await sendReply(replyText, task.senderContext)
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        const stack = err instanceof Error ? err.stack : undefined

        console.error('[worker-runner] review failed', {
          taskId: task.id,
          mrUrl: task.mrUrl,
          error: message,
          stack,
        })

        await repo.updateStatus(task.id, 'failed', {
          error: message,
          stack,
        })
        await sendReply(`❌ review 失败 (task: ${task.id}): ${message}`, task.senderContext)
      }
    } finally {
      locallyActiveTaskIds.delete(task.id)
    }
  }

  setInterval(() => { void tick() }, INTERVAL_MS)
}

export async function runQueuedTaskById(deps: {
  repo: TaskRepo
  client: GitLabClient
  config: AppConfig
  sendReply: (text: string, senderContext?: SenderContext) => Promise<void>
}, taskId: string): Promise<boolean> {
  if (locallyActiveTaskIds.has(taskId)) {
    return false
  }

  const task = await deps.repo.getTask(taskId)
  if (!task || task.status !== 'queued') {
    return false
  }

  locallyActiveTaskIds.add(task.id)
  try {
    await deps.repo.updateStatus(task.id, 'running')

    try {
      const match = task.mrUrl.match(/\/([^/]+\/[^/]+)\/-\/merge_requests\/(\d+)/)
      if (!match) {
        throw new Error(`Cannot parse MR URL: ${task.mrUrl}`)
      }
      const projectPath = match[1]
      const iid = parseInt(match[2], 10)

      console.info('[worker-runner] starting review', {
        taskId: task.id,
        mrUrl: task.mrUrl,
        projectPath,
        iid,
        hasSenderContext: Boolean(task.senderContext),
        trigger: 'immediate',
      })

      const result = await runReview(
        deps.client,
        projectPath,
        iid,
        '',
        {
          openrouterApiKey: deps.config.openrouterApiKey ?? '',
          model: deps.config.openrouterModel,
        },
        undefined,
        deps.config.gitlabCommentMode,
      )

      let postedLineComments = 0
      let fallbackFindings: ReviewFinding[] = []
      let fallbackReasons: Record<string, number> = {}

      if (deps.config.gitlabCommentMode === 'on') {
        const publishResult = await publishFindings({
          client: deps.client,
          projectPath,
          iid,
          review: result,
        })
        postedLineComments = publishResult.postedLineComments
        fallbackFindings = publishResult.fallbackFindings
        fallbackReasons = publishResult.fallbackReasons

        await deps.client.postMergeRequestNote(
          projectPath,
          iid,
          buildOverviewNote(result, postedLineComments, fallbackFindings, fallbackReasons),
        )
      }

      const finalResult = {
        ...result,
        commentSummary: {
          postedLineComments,
          fallbackCount: fallbackFindings.length,
          fallbackReasons,
        },
      }

      await deps.repo.updateStatus(task.id, 'success', finalResult as unknown as object)

      const blockingCount = result.blocking_findings.length
      const checksLine = formatChecksInline(result)
      const blockingDetails = result.blocking_findings.length > 0
        ? `\n阻断问题明细:\n${result.blocking_findings.map((finding) => {
          const location = finding.line ? `${finding.file}:${finding.line}` : finding.file
          return `- [${finding.severity}] ${location} ${finding.message}`
        }).join('\n')}`
        : ''
      const replyText = [
        `✅ Review 完成 (task: ${task.id})`,
        `摘要: ${result.summary}`,
        `评论发布: 已挂行 ${postedLineComments} 条 / 回退 ${fallbackFindings.length} 条`,
        `阻断问题: ${blockingCount} 个`,
        `${blockingDetails}`.trim(),
        `检查: ${checksLine}`,
      ].filter(Boolean).join('\n')

      await deps.sendReply(replyText, task.senderContext)
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      const stack = err instanceof Error ? err.stack : undefined

      console.error('[worker-runner] review failed', {
        taskId: task.id,
        mrUrl: task.mrUrl,
        error: message,
        stack,
      })

      await deps.repo.updateStatus(task.id, 'failed', {
        error: message,
        stack,
      })
      await deps.sendReply(`❌ review 失败 (task: ${task.id}): ${message}`, task.senderContext)
      return true
    }
  } finally {
    locallyActiveTaskIds.delete(task.id)
  }
}
