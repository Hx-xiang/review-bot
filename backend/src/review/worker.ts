import type { GitLabClient } from '../gitlab/client.js'
import { runChecks, type CheckResult } from './runChecks.js'
import { buildPrompt } from './buildPrompt.js'

export interface ReviewResult {
  summary: string
  blocking_findings: Array<{ file: string; line?: number; message: string; severity: 'error' | 'warning' }>
  suggestions: Array<{ file: string; message: string }>
  checks: { lint: string; typecheck: string; unit: string }
}

interface AIReviewResponse {
  summary?: string
  blocking_findings?: Array<{ file: string; line?: number; message: string; severity: string }>
  suggestions?: Array<{ file: string; message: string }>
}

const EMPTY_RESULT: ReviewResult = {
  summary: '',
  blocking_findings: [],
  suggestions: [],
  checks: { lint: 'skip', typecheck: 'skip', unit: 'skip' },
}

const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 504])
const MAX_OPENROUTER_ATTEMPTS = 3

function formatReviewComment(result: ReviewResult): string {
  const blockingList = result.blocking_findings.length > 0
    ? result.blocking_findings.map(f => `- [${f.severity}] ${f.file}: ${f.message}`).join('\n')
    : '无'
  const suggestionList = result.suggestions.length > 0
    ? result.suggestions.map(s => `- ${s.file}: ${s.message}`).join('\n')
    : '无'
  return `## 🤖 AI Code Review

**概要：** ${result.summary}

**Blocking 问题（${result.blocking_findings.length}个）：**
${blockingList}

**建议（${result.suggestions.length}个）：**
${suggestionList}

**检查结果：** lint: ${result.checks.lint} | typecheck: ${result.checks.typecheck} | unit: ${result.checks.unit}`
}

function unwrapJsonCodeFence(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i)
  return fenced ? fenced[1].trim() : trimmed
}

export async function runReview(
  client: GitLabClient,
  projectPath: string,
  iid: number,
  repoPath: string,
  config: { openrouterApiKey: string; model?: string },
  _checksOverride?: CheckResult,
  gitlabCommentMode: 'on' | 'off' = 'off',
): Promise<ReviewResult> {
  const [mr, changes] = await Promise.all([
    client.getMergeRequest(projectPath, iid),
    client.getMergeRequestChanges(projectPath, iid),
  ])

  if (changes.length === 0) {
    return { ...EMPTY_RESULT }
  }

  // Run checks
  let checks: CheckResult
  if (_checksOverride !== undefined) {
    checks = _checksOverride
  } else if (repoPath) {
    checks = await runChecks(repoPath)
  } else {
    checks = { lint: 'skip', typecheck: 'skip', unit: 'skip', output: '' }
  }

  // Derive blocking findings from failed checks
  const checkFindings: ReviewResult['blocking_findings'] = []
  if (checks.lint === 'fail') {
    checkFindings.push({
      file: '.',
      message: `Lint check failed: ${checks.output || 'lint errors found'}`,
      severity: 'error',
    })
  }
  if (checks.typecheck === 'fail') {
    checkFindings.push({
      file: '.',
      message: `Type check failed: ${checks.output || 'type errors found'}`,
      severity: 'error',
    })
  }

  // Call OpenRouter AI
  const prompt = buildPrompt(mr, changes)
  const model = config.model ?? 'anthropic/claude-opus-4.6'
  const openrouterStartedAt = Date.now()

  let res: Response | undefined
  for (let attempt = 1; attempt <= MAX_OPENROUTER_ATTEMPTS; attempt += 1) {
    try {
      res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${config.openrouterApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
        }),
      })
    } catch (err) {
      const cause = err instanceof Error && 'cause' in err
        ? (err as Error & { cause?: unknown }).cause
        : undefined

      console.error('[runReview] OpenRouter request failed', {
        projectPath,
        iid,
        model,
        attempt,
        durationMs: Date.now() - openrouterStartedAt,
        error: err instanceof Error ? err.message : String(err),
        cause,
      })

      const isNetworkError = err instanceof TypeError && err.message === 'fetch failed'
      if (isNetworkError && attempt < MAX_OPENROUTER_ATTEMPTS) {
        continue
      }

      throw err
    }

    console.info('[runReview] OpenRouter response received', {
      projectPath,
      iid,
      model,
      attempt,
      durationMs: Date.now() - openrouterStartedAt,
      status: res.status,
      ok: res.ok,
    })

    if (res.ok) {
      break
    }

    if (RETRYABLE_HTTP_STATUS.has(res.status) && attempt < MAX_OPENROUTER_ATTEMPTS) {
      console.warn('[runReview] retrying OpenRouter HTTP error', {
        projectPath,
        iid,
        model,
        attempt,
        status: res.status,
      })
      continue
    }

    throw new Error(`OpenRouter API error: HTTP ${res.status}`)
  }

  if (!res) {
    throw new Error('OpenRouter request did not return a response')
  }

  const data = await res.json() as { choices: Array<{ message: { content: string } }> }
  const raw = data.choices[0]?.message?.content ?? '{}'
  const normalized = unwrapJsonCodeFence(raw)
  const aiResult: AIReviewResponse = JSON.parse(normalized)

  const reviewResult: ReviewResult = {
    summary: aiResult.summary ?? '',
    blocking_findings: [
      ...checkFindings,
      ...(aiResult.blocking_findings ?? []).map((f) => {
        const severity: 'error' | 'warning' = f.severity === 'error' || f.severity === 'warning'
          ? f.severity
          : 'warning'

        return {
          file: f.file,
          line: f.line,
          message: f.message,
          severity,
        }
      }),
    ],
    suggestions: aiResult.suggestions ?? [],
    checks: {
      lint: checks.lint,
      typecheck: checks.typecheck,
      unit: checks.unit,
    },
  }

  if (gitlabCommentMode === 'on') {
    await client.postMergeRequestNote(projectPath, iid, formatReviewComment(reviewResult))
  }

  return reviewResult
}
