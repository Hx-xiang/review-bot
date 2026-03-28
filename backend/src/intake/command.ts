export type ParsedReviewCommand =
  | {
      action: 'review'
      mrUrl: string
    }
  | {
      action: 'deep_review'
      mrUrl: string
    }

const URL_RE = /https?:\/\/[^\s，。！？、,]+/g
const MR_PATH_RE = /^(\/([^/]+\/[^/]+)\/-\/merge_requests\/(\d+))(?:\/.*)?$/
const REVIEW_PREFIX_RE = /^review\s+/i
const DEEP_REVIEW_PREFIX_RE = /^deep\s+review\s+/i

function normalizeHost(input: string): string | null {
  if (!input) return null

  try {
    const value = input.includes('://') ? input : `https://${input}`
    return new URL(value).hostname
  } catch {
    return null
  }
}

export function parseReviewCommand(text: string, allowedHosts: string[] = []): ParsedReviewCommand {
  const trimmed = text.trim()
  if (!trimmed) {
    throw new Error('empty input: command text must not be empty')
  }

  const action = DEEP_REVIEW_PREFIX_RE.test(trimmed)
    ? 'deep_review'
    : REVIEW_PREFIX_RE.test(trimmed)
      ? 'review'
      : null

  if (!action) {
    throw new Error('unsupported command')
  }

  const urls = trimmed.match(URL_RE) ?? []
  if (urls.length === 0) {
    throw new Error('no url found')
  }
  if (urls.length > 1) {
    throw new Error('multiple urls found')
  }

  const mrUrl = urls[0]!
  const parsed = new URL(mrUrl)
  const normalizedHost = normalizeHost(parsed.origin)

  if (allowedHosts.length > 0 && (!normalizedHost || !allowedHosts.includes(normalizedHost))) {
    throw new Error('unsupported host')
  }

  const match = parsed.pathname.match(MR_PATH_RE)
  if (!match) {
    throw new Error('invalid mr url')
  }

  const canonicalPath = match[1]!
  return {
    action,
    mrUrl: `${parsed.protocol}//${parsed.host}${canonicalPath}`,
  }
}
