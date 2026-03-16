export type ParsedCommand =
  | { action: 'review'; mrUrl: string }
  | { action: 'status'; taskId: string }

export function parseCommand(text: string): ParsedCommand {
  const trimmed = text.trim()
  if (trimmed === '') {
    throw new Error('empty input: command text must not be empty')
  }

  // Strip leading @mention (e.g. "@bot", "@anything")
  const withoutMention = trimmed.replace(/^@\S+\s+/, '')

  const parts = withoutMention.trim().split(/\s+/)
  const action = parts[0]

  if (action === 'review') {
    const mrUrl = parts[1]
    if (!mrUrl || !/^https?:\/\//.test(mrUrl)) {
      throw new Error('invalid review command: missing or invalid mrUrl')
    }
    return { action: 'review', mrUrl }
  }

  if (action === 'status') {
    const taskId = parts[1]
    if (!taskId) {
      throw new Error('invalid status command: missing taskId')
    }
    return { action: 'status', taskId }
  }

  throw new Error(`unsupported command: "${action}"`)
}
