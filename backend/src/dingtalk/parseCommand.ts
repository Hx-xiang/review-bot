export type ParsedCommand =
  | { action: 'review'; mrUrl: string }

const SUPPORTED_HOST = 'git-web.shulex-tech.com'
const URL_RE = /https?:\/\/[^\s，。！？、,]+/g
const MR_PATH_RE = /^(\/([^/]+\/[^/]+)\/-\/merge_requests\/(\d+))(?:\/.*)?$/

export function parseCommand(text: string): ParsedCommand {
  const trimmed = text.trim()
  if (trimmed === '') {
    throw new Error('empty input: command text must not be empty')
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

  if (parsed.hostname !== SUPPORTED_HOST) {
    throw new Error('unsupported host')
  }

  const match = parsed.pathname.match(MR_PATH_RE)
  if (!match) {
    throw new Error('invalid mr url')
  }

  const canonicalPath = match[1]!
  return { action: 'review', mrUrl: `https://${SUPPORTED_HOST}${canonicalPath}` }
}
