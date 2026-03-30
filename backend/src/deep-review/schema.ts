import { DeepReviewError, type DeepReviewCategory, type DeepReviewResult, type DeepReviewSeverity } from './types.js'

const SEVERITIES = new Set<DeepReviewSeverity>(['low', 'medium', 'high'])
const SEVERITY_ALIASES: Record<string, DeepReviewSeverity> = {
  low: 'low',
  minor: 'low',
  info: 'low',
  informational: 'low',
  none: 'low',
  medium: 'medium',
  moderate: 'medium',
  med: 'medium',
  high: 'high',
  severe: 'high',
  critical: 'high',
  blocker: 'high',
}
const CATEGORIES = new Set<DeepReviewCategory>([
  'correctness',
  'regression',
  'security',
  'data_consistency',
  'missing_test',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assertString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DeepReviewError('claude_schema_invalid', `${field} must be a non-empty string`)
  }

  return value
}

function assertSeverity(value: unknown, field: string): DeepReviewSeverity {
  if (typeof value !== 'string') {
    throw new DeepReviewError('claude_schema_invalid', `${field} must be low|medium|high`)
  }

  const normalized = value.trim().toLowerCase().replace(/[\s_-]+risk$/, '')
  const severity = SEVERITY_ALIASES[normalized]

  if (!severity || !SEVERITIES.has(severity)) {
    throw new DeepReviewError('claude_schema_invalid', `${field} must be low|medium|high, got: ${value}`)
  }

  return severity
}

function assertFindings(value: unknown): DeepReviewResult['findings'] {
  if (!Array.isArray(value)) {
    throw new DeepReviewError('claude_schema_invalid', 'findings must be an array')
  }

  if (value.length > 5) {
    throw new DeepReviewError('claude_schema_invalid', 'findings must contain at most 5 items')
  }

  return value.map((item, index) => {
    if (!isRecord(item)) {
      throw new DeepReviewError('claude_schema_invalid', `findings[${index}] must be an object`)
    }

    const category = item['category']
    if (typeof category !== 'string' || !CATEGORIES.has(category as DeepReviewCategory)) {
      throw new DeepReviewError('claude_schema_invalid', `findings[${index}].category is invalid`)
    }

    const line = item['line']
    if (line !== undefined && (!Number.isInteger(line) || Number(line) <= 0)) {
      throw new DeepReviewError('claude_schema_invalid', `findings[${index}].line must be a positive integer`)
    }

    return {
      severity: assertSeverity(item['severity'], `findings[${index}].severity`),
      category: category as DeepReviewCategory,
      title: assertString(item['title'], `findings[${index}].title`),
      filePath: typeof item['filePath'] === 'string' ? item['filePath'] : undefined,
      line: typeof line === 'number' ? line : undefined,
      evidence: assertString(item['evidence'], `findings[${index}].evidence`),
      suggestion: assertString(item['suggestion'], `findings[${index}].suggestion`),
    }
  })
}

export function validateDeepReviewResult(value: unknown): DeepReviewResult {
  if (!isRecord(value)) {
    throw new DeepReviewError('claude_schema_invalid', 'result must be an object')
  }

  return {
    summary: assertString(value['summary'], 'summary'),
    riskLevel: assertSeverity(value['riskLevel'], 'riskLevel'),
    overallConfidence: assertSeverity(value['overallConfidence'], 'overallConfidence'),
    findings: assertFindings(value['findings']),
    followUp: typeof value['followUp'] === 'string' ? value['followUp'] : undefined,
  }
}
