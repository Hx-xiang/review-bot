import type { NotificationSender } from '../notifications/notifier.js'
import type { ConfigurableGitLabClient } from '../gitlab/client.js'
import type { DeepReviewPublisher, DeepReviewResult } from './types.js'

function formatFindingLocation(result: DeepReviewResult['findings'][number]): string {
  if (result.filePath && result.line) {
    return `${result.filePath}:${result.line}`
  }
  if (result.filePath) {
    return result.filePath
  }
  return 'overview'
}

function formatGitLabOverview(result: DeepReviewResult): string {
  const lines = [
    '## Deep Review',
    '',
    `- 风险等级: ${result.riskLevel}`,
    `- 置信度: ${result.overallConfidence}`,
    '',
    '### 摘要',
    result.summary,
    '',
    `### Findings (${result.findings.length})`,
  ]

  if (result.findings.length === 0) {
    lines.push('- 无高置信度问题')
  } else {
    lines.push(...result.findings.map((finding) => {
      const location = formatFindingLocation(finding)
      return `- [${finding.severity}] ${location} ${finding.title}\n  - 分类: ${finding.category}\n  - 证据: ${finding.evidence}\n  - 建议: ${finding.suggestion}`
    }))
  }

  if (result.followUp) {
    lines.push('', '### Follow Up', result.followUp)
  }

  return lines.join('\n')
}

function formatNotifySummary(result: DeepReviewResult, taskId: string): string {
  const lines = [
    `✅ Deep Review 完成 (task: ${taskId})`,
    `摘要: ${result.summary}`,
    `风险: ${result.riskLevel}`,
    `置信度: ${result.overallConfidence}`,
    `问题: ${result.findings.length} 条`,
  ]

  for (const finding of result.findings.slice(0, 3)) {
    const location = formatFindingLocation(finding)
    lines.push(`- [${finding.severity}] ${location} ${finding.title}`)
  }

  return lines.join('\n')
}

export function createDeepReviewPublisher(deps: {
  gitlab: Pick<ConfigurableGitLabClient, 'postMergeRequestNote'>
  notify: NotificationSender
}): DeepReviewPublisher {
  return {
    async publish({ task, reviewResult }) {
      const errors: string[] = []

      try {
        await deps.gitlab.postMergeRequestNote(
          task.projectPath,
          task.mrIid,
          formatGitLabOverview(reviewResult),
        )
      } catch (error) {
        errors.push(`gitlab:${error instanceof Error ? error.message : String(error)}`)
      }

      try {
        await deps.notify(formatNotifySummary(reviewResult, task.id), task.senderContext)
      } catch (error) {
        errors.push(`notify:${error instanceof Error ? error.message : String(error)}`)
      }

      if (errors.length === 0) {
        return { ok: true, status: 'success' as const, errors }
      }

      return {
        ok: false,
        status: errors.length === 2 ? 'failed' as const : 'partial' as const,
        errors,
      }
    },
  }
}
