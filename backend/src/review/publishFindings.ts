import type { GitLabClient } from '../gitlab/client.js'
import type { OverviewFallbackReason, ReviewFinding, ReviewResult } from './types.js'

export interface PublishFindingsResult {
  postedLineComments: number
  fallbackFindings: ReviewFinding[]
  fallbackReasons: Record<string, number>
}

function incrementReason(counter: Record<string, number>, reason: OverviewFallbackReason): void {
  counter[reason] = (counter[reason] ?? 0) + 1
}

function toFallbackFinding(
  finding: Extract<ReviewFinding, { kind: 'line-comment' }>,
  reason: OverviewFallbackReason,
): Extract<ReviewFinding, { kind: 'overview-comment' }> {
  return {
    severity: finding.severity,
    kind: 'overview-comment',
    summary: finding.summary,
    body: finding.body,
    confidence: finding.confidence,
    fallbackReason: reason,
    file: finding.file,
  }
}

export async function publishFindings(params: {
  client: GitLabClient
  projectPath: string
  iid: number
  review: ReviewResult
}): Promise<PublishFindingsResult> {
  const { client, projectPath, iid, review } = params
  const prioritizedFindings = review.findings.filter(
    finding => finding.severity === 'blocking' || finding.severity === 'important',
  )

  let postedLineComments = 0
  const fallbackFindings: ReviewFinding[] = []
  const fallbackReasons: Record<string, number> = {}

  for (const finding of prioritizedFindings) {
    if (finding.kind === 'overview-comment') {
      fallbackFindings.push(finding)
      incrementReason(fallbackReasons, finding.fallbackReason)
      continue
    }

    try {
      await client.postMergeRequestDiffNote(projectPath, iid, {
        body: `**${finding.summary}**\n\n${finding.body}`,
        file: finding.file,
        newLine: finding.newLine,
        oldLine: finding.oldLine,
      })
      postedLineComments += 1
    } catch {
      const fallbackFinding = toFallbackFinding(finding, 'invalid-location')
      fallbackFindings.push(fallbackFinding)
      incrementReason(fallbackReasons, fallbackFinding.fallbackReason)
    }
  }

  return { postedLineComments, fallbackFindings, fallbackReasons }
}
