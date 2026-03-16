import { spawnSync } from 'child_process'
import type { SenderContext } from '../store/taskRepo.js'

export type NotificationSender = (message: string, senderContext?: SenderContext) => Promise<void>

function resolveTarget(senderContext?: SenderContext): string {
  return senderContext?.conversationId
    ?? process.env.DINGTALK_DEFAULT_CONVERSATION_ID
    ?? senderContext?.staffId
    ?? senderContext?.dingtalkId
    ?? process.env.DINGTALK_DEFAULT_SENDER_ID
    ?? 'me'
}

function formatMessage(message: string, senderContext?: SenderContext): string {
  const shouldMention = Boolean(
    (senderContext?.conversationId || process.env.DINGTALK_DEFAULT_CONVERSATION_ID) &&
    senderContext?.staffId,
  )

  return shouldMention ? `@${senderContext!.staffId} ${message}` : message
}

export function createOpenClawNotifier(): NotificationSender {
  return async (message, senderContext) => {
    try {
      const result = spawnSync('openclaw', [
        'message', 'send',
        '--channel', 'dingtalk-connector',
        '--target', resolveTarget(senderContext),
        '--message', formatMessage(message, senderContext),
      ], {
        timeout: 15_000,
        encoding: 'utf8',
        env: { ...process.env },
      })

      if (result.error) throw result.error
      console.log('[notify]', result.stdout?.trim())
    } catch (error) {
      console.error('[notify] failed:', error)
    }
  }
}
