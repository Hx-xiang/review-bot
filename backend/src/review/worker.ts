import type { GitLabClient } from '../gitlab/client.js'
import { parseJSON5 } from 'confbox/json5'
import { runChecks, type CheckResult } from './runChecks.js'
import { buildPrompt } from './buildPrompt.js'
import type {
  AIReviewResponse,
  FindingConfidence,
  OverviewFallbackReason,
  ReviewFinding,
  ReviewResult,
} from './types.js'

const EMPTY_RESULT: ReviewResult = {
  summary: '',
  blocking_findings: [],
  suggestions: [],
  findings: [],
  checks: { lint: 'skip', typecheck: 'skip', unit: 'skip' },
}

const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 504])
const MAX_OPENROUTER_ATTEMPTS = 3
const MAX_JSON_REPAIR_ATTEMPTS = 2

type RawFinding = NonNullable<AIReviewResponse['findings']>[number]

function unwrapJsonCodeFence(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i)
  return fenced ? fenced[1].trim() : trimmed
}

function extractFirstJsonObject(raw: string): string | null {
  const start = raw.indexOf('{')
  if (start === -1) return null

  let depth = 0
  let inString = false
  let escapeNext = false

  for (let index = start; index < raw.length; index += 1) {
    const char = raw[index]
    if (!char) continue

    if (escapeNext) {
      escapeNext = false
      continue
    }

    if (char === '\\') {
      if (inString) {
        escapeNext = true
      }
      continue
    }

    if (char === '"') {
      inString = !inString
      continue
    }

    if (inString) continue

    if (char === '{') {
      depth += 1
      continue
    }

    if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return raw.slice(start, index + 1)
      }
    }
  }

  return null
}

function parseAIReviewResponse(raw: string): AIReviewResponse {
  const normalized = unwrapJsonCodeFence(raw)

  try {
    return JSON.parse(normalized) as AIReviewResponse
  } catch (jsonError) {
    const extracted = extractFirstJsonObject(normalized)
    if (extracted && extracted !== normalized) {
      try {
        return JSON.parse(extracted) as AIReviewResponse
      } catch {
        // Fall through to JSON5 parsing below.
      }
    }

    try {
      return parseJSON5<AIReviewResponse>(extracted ?? normalized)
    } catch {
      throw jsonError
    }
  }
}

async function requestOpenRouterJsonRepair(
  raw: string,
  config: { openrouterApiKey: string; model?: string },
  parseError?: string,
): Promise<string> {
  const model = config.model ?? 'anthropic/claude-opus-4.6'
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.openrouterApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages: [{
        role: 'user',
        content: [
          'Repair the following malformed AI review payload into valid JSON.',
          'Return JSON only. Do not add markdown fences or explanation.',
          'Keep the same top-level schema:',
          '{ "summary": string, "blocking_findings": array, "suggestions": array, "findings": array }',
          parseError ? `Previous parse error: ${parseError}` : '',
          '',
          raw,
        ].join('\n'),
      }],
      response_format: { type: 'json_object' },
    }),
  })

  if (!response.ok) {
    throw new Error(`OpenRouter repair API error: HTTP ${response.status}`)
  }

  const data = await response.json() as { choices: Array<{ message: { content: string } }> }
  return data.choices[0]?.message?.content ?? '{}'
}

function normalizeSeverity(rawSeverity: string | undefined): ReviewFinding['severity'] {
  return rawSeverity === 'blocking' || rawSeverity === 'important' || rawSeverity === 'info'
    ? rawSeverity
    : 'info'
}

function normalizeConfidence(rawConfidence: string | undefined): FindingConfidence {
  return rawConfidence === 'high' || rawConfidence === 'medium' || rawConfidence === 'low'
    ? rawConfidence
    : 'medium'
}

function normalizeFallbackReason(rawReason: string | undefined): OverviewFallbackReason {
  return rawReason === 'cross-file'
    || rawReason === 'summary-only'
    || rawReason === 'missing-line'
    || rawReason === 'invalid-location'
    ? rawReason
    : 'summary-only'
}

function normalizeLineComment(raw: RawFinding): Extract<ReviewFinding, { kind: 'line-comment' }> | null {
  if (!raw?.summary || !raw.body || !raw.file) return null
  if (typeof raw.newLine !== 'number' && typeof raw.oldLine !== 'number') return null

  return {
    severity: normalizeSeverity(raw.severity),
    kind: 'line-comment',
    summary: raw.summary,
    body: raw.body,
    file: raw.file,
    newLine: typeof raw.newLine === 'number' ? raw.newLine : undefined,
    oldLine: typeof raw.oldLine === 'number' ? raw.oldLine : undefined,
    confidence: normalizeConfidence(raw.confidence),
  }
}

function normalizeOverviewComment(
  raw: RawFinding,
  fallbackReason?: OverviewFallbackReason,
): Extract<ReviewFinding, { kind: 'overview-comment' }> | null {
  if (!raw?.summary || !raw.body) return null

  return {
    severity: normalizeSeverity(raw.severity),
    kind: 'overview-comment',
    summary: raw.summary,
    body: raw.body,
    confidence: normalizeConfidence(raw.confidence),
    fallbackReason: fallbackReason ?? normalizeFallbackReason(raw.fallbackReason),
    ...(raw.file ? { file: raw.file } : {}),
  }
}

function normalizeFinding(raw: RawFinding): ReviewFinding | null {
  if (!raw?.summary || !raw.body) return null

  if (raw.kind === 'overview-comment') {
    return normalizeOverviewComment(raw)
  }

  if (raw.kind === 'line-comment') {
    return normalizeLineComment(raw) ?? normalizeOverviewComment(
      raw,
      raw.file ? 'missing-line' : 'invalid-location',
    )
  }

  if (raw.file && (typeof raw.newLine === 'number' || typeof raw.oldLine === 'number')) {
    return normalizeLineComment({ ...raw, kind: 'line-comment' })
  }

  return normalizeOverviewComment(raw)
}

export async function runReview(
  client: GitLabClient,
  projectPath: string,
  iid: number,
  repoPath: string,
  config: { openrouterApiKey: string; model?: string },
  _checksOverride?: CheckResult,
  _gitlabCommentMode: 'on' | 'off' = 'off',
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
  let aiResult: AIReviewResponse | undefined
  let candidateRaw = raw

  for (let repairAttempt = 0; repairAttempt <= MAX_JSON_REPAIR_ATTEMPTS; repairAttempt += 1) {
    try {
      aiResult = parseAIReviewResponse(candidateRaw)
      break
    } catch (error) {
      if (repairAttempt >= MAX_JSON_REPAIR_ATTEMPTS) {
        throw error
      }

      console.warn('[runReview] primary JSON parse failed, requesting repair', {
        projectPath,
        iid,
        model,
        repairAttempt: repairAttempt + 1,
        error: error instanceof Error ? error.message : String(error),
      })

      candidateRaw = await requestOpenRouterJsonRepair(
        candidateRaw,
        config,
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  if (!aiResult) {
    throw new Error('AI review response parsing failed without producing a result')
  }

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
    findings: (aiResult.findings ?? [])
      .map((finding) => normalizeFinding(finding))
      .filter((finding): finding is ReviewFinding => finding !== null),
    checks: {
      lint: checks.lint,
      typecheck: checks.typecheck,
      unit: checks.unit,
    },
  }

  return reviewResult
}
