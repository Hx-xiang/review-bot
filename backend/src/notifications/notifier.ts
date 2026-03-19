import { spawn } from 'child_process'
import type { SenderContext } from '../store/taskRepo.js'
import { formatReviewMessage } from './formatReviewMessage.js'

export type NotificationSender = (message: string, senderContext?: SenderContext) => Promise<void>

function extractTaskId(message: string): string | undefined {
  const match = message.match(/task:\s*([a-z0-9-]+)/i)
  return match?.[1]
}

function hasUsableSessionWebhook(senderContext?: SenderContext): senderContext is SenderContext & { sessionWebhook: string } {
  if (!senderContext?.sessionWebhook) return false
  if (!senderContext.sessionWebhookExpiredAt) return true
  return senderContext.sessionWebhookExpiredAt > Date.now()
}

async function sendViaSessionWebhook(message: string, senderContext: SenderContext & { sessionWebhook: string }): Promise<void> {
  const response = await fetch(senderContext.sessionWebhook, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      msgtype: 'markdown',
      markdown: {
        title: 'Review Bot',
        text: message,
      },
      at: senderContext.staffId ? {
        atUserIds: [senderContext.staffId],
        isAtAll: false,
      } : {
        isAtAll: false,
      },
    }),
  })

  if (!response.ok) {
    throw new Error(`session webhook send failed: ${response.status}`)
  }
}

function resolveTarget(senderContext?: SenderContext): string {
  const conversationId = senderContext?.conversationId ?? process.env.DINGTALK_DEFAULT_CONVERSATION_ID
  if (conversationId) {
    return conversationId.startsWith('group:') ? conversationId : `group:${conversationId}`
  }

  return senderContext?.staffId
    ?? senderContext?.dingtalkId
    ?? process.env.DINGTALK_DEFAULT_SENDER_ID
    ?? 'me'
}

function formatMessage(message: string, senderContext?: SenderContext): string {
  const mentionId = senderContext?.dingtalkId ?? senderContext?.staffId
  const shouldMention = Boolean(
    (senderContext?.conversationId || process.env.DINGTALK_DEFAULT_CONVERSATION_ID) &&
    mentionId,
  )

  return shouldMention ? `@${mentionId} ${message}` : message
}

export function createOpenClawNotifier(): NotificationSender {
  return async (message, senderContext) => {
    const target = resolveTarget(senderContext)
    const visibleMessage = formatReviewMessage(message)
    const formattedMessage = formatMessage(visibleMessage, senderContext)

    try {
      const taskId = extractTaskId(message)
      const mode = hasUsableSessionWebhook(senderContext) ? 'webhook' : 'fallback'

      console.info('[notify] sending', {
        target,
        mode,
        taskId,
        hasConversationId: Boolean(senderContext?.conversationId),
        hasStaffId: Boolean(senderContext?.staffId),
        hasSessionWebhook: hasUsableSessionWebhook(senderContext),
        preview: formattedMessage.slice(0, 120),
      })

      if (hasUsableSessionWebhook(senderContext)) {
        await sendViaSessionWebhook(visibleMessage, senderContext)
        console.info('[notify] sent via session webhook', {
          hasStaffId: Boolean(senderContext.staffId),
          conversationId: senderContext.conversationId,
        })
        return
      }

      const child = spawn('openclaw', [
        'message', 'send',
        '--channel', 'dingtalk-connector',
        '--target', target,
        '--message', formattedMessage,
      ], {
        stdio: 'ignore',
        detached: true,
        env: { ...process.env },
      })

      console.info('[notify] spawned', { pid: child.pid, target })

      child.on('error', (error) => {
        console.error('[notify] failed:', error)
      })
      child.on('close', (code, signal) => {
        console.info('[notify] child closed', { pid: child.pid, code, signal, target })
      })
      child.unref()
    } catch (error) {
      console.error('[notify] failed:', error)
    }
  }
}
