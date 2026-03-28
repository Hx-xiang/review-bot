import type { AppConfig } from '../config.js'
import type { SenderContext } from '../store/taskRepo.js'
import { formatReviewMessage } from './formatReviewMessage.js'

export type NotificationSender = (message: string, senderContext?: SenderContext) => Promise<void>
type DingTalkApiConfig = Pick<AppConfig, 'dingtalkAppKey' | 'dingtalkAppSecret'>

let accessTokenCache: {
  appKey: string
  appSecret: string
  accessToken: string
  expiresAt: number
} | undefined

export function resetDingTalkAccessTokenCache(): void {
  accessTokenCache = undefined
}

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

async function fetchDingTalkAccessToken(config: DingTalkApiConfig): Promise<string> {
  const appKey = config.dingtalkAppKey
  const appSecret = config.dingtalkAppSecret
  if (!appKey || !appSecret) {
    throw new Error('DINGTALK_APP_KEY / DINGTALK_APP_SECRET are required for DingTalk OpenAPI fallback')
  }

  const now = Date.now()
  if (
    accessTokenCache &&
    accessTokenCache.appKey === appKey &&
    accessTokenCache.appSecret === appSecret &&
    accessTokenCache.expiresAt > now + 60_000
  ) {
    return accessTokenCache.accessToken
  }

  const response = await fetch('https://api.dingtalk.com/v1.0/oauth2/accessToken', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      appKey,
      appSecret,
    }),
  })

  const responseText = await response.text()
  if (!response.ok) {
    throw new Error(`access token fetch failed: ${response.status} ${responseText.slice(0, 200)}`)
  }

  const payload = JSON.parse(responseText) as {
    accessToken?: string
    expireIn?: number
  }
  if (!payload.accessToken) {
    throw new Error(`access token missing in response: ${responseText.slice(0, 200)}`)
  }

  accessTokenCache = {
    appKey,
    appSecret,
    accessToken: payload.accessToken,
    expiresAt: now + (payload.expireIn ?? 7200) * 1000,
  }

  return payload.accessToken
}

function resolveOpenConversationId(senderContext?: SenderContext): string | undefined {
  return senderContext?.conversationId ?? process.env.DINGTALK_DEFAULT_CONVERSATION_ID
}

async function sendViaDingTalkOpenApi(
  message: string,
  senderContext: SenderContext | undefined,
  config: DingTalkApiConfig,
): Promise<void> {
  const accessToken = await fetchDingTalkAccessToken(config)
  const openConversationId = resolveOpenConversationId(senderContext)
  if (!openConversationId) {
    throw new Error('conversationId is required for DingTalk group OpenAPI fallback')
  }
  if (!config.dingtalkAppKey) {
    throw new Error('DINGTALK_APP_KEY is required for DingTalk group OpenAPI fallback')
  }

  const response = await fetch('https://api.dingtalk.com/v1.0/robot/groupMessages/send', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-acs-dingtalk-access-token': accessToken,
    },
    body: JSON.stringify({
      robotCode: config.dingtalkAppKey,
      openConversationId,
      msgKey: 'sampleMarkdown',
      msgParam: JSON.stringify({
        title: 'Review Bot',
        text: message,
      }),
    }),
  })

  const responseText = await response.text()
  if (!response.ok) {
    throw new Error(`group message send failed: ${response.status} ${responseText.slice(0, 200)}`)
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

export function createDingTalkNotifier(
  config: DingTalkApiConfig = {},
  options: { rethrowErrors?: boolean } = {},
): NotificationSender {
  return async (message, senderContext) => {
    const target = resolveTarget(senderContext)
    const visibleMessage = formatReviewMessage(message)
    const formattedMessage = formatMessage(visibleMessage, senderContext)

    try {
      const taskId = extractTaskId(message)
      const mode = hasUsableSessionWebhook(senderContext) ? 'webhook' : 'openapi'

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
        try {
          await sendViaSessionWebhook(visibleMessage, senderContext)
          console.info('[notify] sent via session webhook', {
            hasStaffId: Boolean(senderContext.staffId),
            conversationId: senderContext.conversationId,
          })
          return
        } catch (error) {
          console.warn('[notify] session webhook failed, falling back', {
            target,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }

      await sendViaDingTalkOpenApi(visibleMessage, senderContext, config)
      console.info('[notify] sent via dingtalk openapi', {
        conversationId: resolveOpenConversationId(senderContext),
        hasAppKey: Boolean(config.dingtalkAppKey),
      })
    } catch (error) {
      console.error('[notify] failed:', error)
      if (options.rethrowErrors) {
        throw error
      }
    }
  }
}

export const createOpenClawNotifier = createDingTalkNotifier
