export type ReviewCheckStatus = 'pass' | 'fail' | 'skip'

export interface BlockingFinding {
  file: string
  line?: number
  message: string
  severity: 'error' | 'warning'
}

export interface ReviewSuggestion {
  file: string
  message: string
}

export type FindingConfidence = 'high' | 'medium' | 'low'

export type OverviewFallbackReason =
  | 'cross-file'
  | 'summary-only'
  | 'missing-line'
  | 'invalid-location'

export type ReviewFinding =
  | {
      severity: 'blocking' | 'important' | 'info'
      kind: 'line-comment'
      summary: string
      body: string
      file: string
      newLine?: number
      oldLine?: number
      confidence: FindingConfidence
    }
  | {
      severity: 'blocking' | 'important' | 'info'
      kind: 'overview-comment'
      summary: string
      body: string
      confidence: FindingConfidence
      fallbackReason: OverviewFallbackReason
      file?: string
    }

export interface ReviewCommentSummary {
  postedLineComments: number
  fallbackCount: number
  fallbackReasons?: Record<string, number>
}

export interface ReviewResult {
  summary: string
  blocking_findings: BlockingFinding[]
  suggestions: ReviewSuggestion[]
  findings: ReviewFinding[]
  checks: { lint: ReviewCheckStatus; typecheck: ReviewCheckStatus; unit: ReviewCheckStatus }
  commentSummary?: ReviewCommentSummary
}

export interface AIReviewResponse {
  summary?: string
  blocking_findings?: Array<{ file: string; line?: number; message: string; severity: string }>
  suggestions?: Array<{ file: string; message: string }>
  findings?: Array<{
    severity?: string
    kind?: string
    summary?: string
    body?: string
    file?: string
    newLine?: number
    oldLine?: number
    confidence?: string
    fallbackReason?: string
  }>
}
