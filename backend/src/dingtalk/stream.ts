import {
  DWClient,
  EventAck,
  TOPIC_ROBOT,
  type DWClientDownStream,
  type EventAckData,
  type RobotMessage,
} from 'dingtalk-stream'
import type { AppConfig } from '../config.js'
import type { NotificationSender } from '../notifications/notifier.js'
import type { SenderContext } from '../store/taskRepo.js'
import type { MessageIntakeResult } from '../intake/messageService.js'
import type { NormalizedDingTalkMessage } from './types.js'

export interface DingTalkIntakeSubmitter {
  (input: {
    text: string
    messageId?: string
    senderContext?: SenderContext
  }): Promise<MessageIntakeResult>
}

export interface DingTalkStreamAdapterDeps {
  submit: DingTalkIntakeSubmitter
  notify: NotificationSender
}

const FALLBACK_ROBOT_TOPICS = [
  TOPIC_ROBOT,
  '/v1.0/im/bot/messages/receive',
] as const

function isRobotTextPayload(payload: unknown): payload is RobotMessage {
  if (!payload || typeof payload !== 'object') return false

  const candidate = payload as Partial<RobotMessage> & {
    text?: { content?: unknown }
  }

  return (
    typeof candidate.msgId === 'string' &&
    typeof candidate.msgtype === 'string' &&
    typeof candidate.conversationId === 'string' &&
    typeof candidate.senderStaffId === 'string' &&
    typeof candidate.senderId === 'string' &&
    typeof candidate.senderNick === 'string' &&
    typeof candidate.robotCode === 'string' &&
    typeof candidate.text?.content === 'string'
  )
}

export function normalizeDingTalkRobotMessage(message: RobotMessage): NormalizedDingTalkMessage | undefined {
  if (message.msgtype !== 'text') {
    return undefined
  }

  return {
    messageId: message.msgId,
    text: message.text.content,
    senderContext: {
      staffId: message.senderStaffId,
      dingtalkId: message.senderId,
      nick: message.senderNick,
      conversationId: message.conversationId,
      sessionWebhook: message.sessionWebhook,
      sessionWebhookExpiredAt: message.sessionWebhookExpiredTime,
    },
  }
}

export function createDingTalkStreamAdapter(deps: DingTalkStreamAdapterDeps) {
  return {
    async onEvent(message: DWClientDownStream): Promise<EventAckData> {
      const payload = JSON.parse(message.data) as unknown

      console.info('[dingtalk-stream] event received', {
        topic: message.headers.topic,
        streamMessageId: message.headers.messageId,
      })

      const robotPayload = isRobotTextPayload(payload) ? payload : undefined

      if (message.headers.topic !== TOPIC_ROBOT && !robotPayload) {
        return { status: EventAck.SUCCESS }
      }

      if (!robotPayload) {
        return { status: EventAck.SUCCESS }
      }

      if (message.headers.topic !== TOPIC_ROBOT) {
        console.info('[dingtalk-stream] accepting fallback robot topic', {
          topic: message.headers.topic,
          streamMessageId: message.headers.messageId,
        })
      }

      console.info('[dingtalk-stream] robot payload', {
        msgId: robotPayload.msgId,
        msgtype: robotPayload.msgtype,
        conversationId: robotPayload.conversationId,
        senderStaffId: robotPayload.senderStaffId,
        robotCode: robotPayload.robotCode,
      })
      const normalized = normalizeDingTalkRobotMessage(robotPayload)
      if (!normalized) {
        console.info('[dingtalk-stream] ignored non-text message', {
          msgId: robotPayload.msgId,
          msgtype: robotPayload.msgtype,
        })
        return { status: EventAck.SUCCESS }
      }

      const result = await deps.submit({
        text: normalized.text,
        messageId: normalized.messageId,
        senderContext: normalized.senderContext,
      })

      if (!result.duplicate) {
        console.info('[dingtalk-stream] notifying reply', {
          msgId: normalized.messageId,
          taskId: result.taskId,
          replyPreview: result.replyText.slice(0, 80),
        })
        await deps.notify(result.replyText, normalized.senderContext)
      } else {
        console.info('[dingtalk-stream] duplicate message ignored', {
          msgId: normalized.messageId,
          taskId: result.taskId,
        })
      }

      return { status: EventAck.SUCCESS }
    },
  }
}

export function registerDingTalkCallbackListeners(
  client: Pick<DWClient, 'registerCallbackListener'>,
  callback: (message: DWClientDownStream) => void,
): void {
  for (const topic of FALLBACK_ROBOT_TOPICS) {
    client.registerCallbackListener(topic, callback)
  }
}

export async function startDingTalkStream(params: {
  config: AppConfig
  submit: DingTalkIntakeSubmitter
  notify: NotificationSender
}): Promise<DWClient | undefined> {
  const { config, submit, notify } = params
  if (!config.directDingtalkStreamEnabled) {
    return undefined
  }

  if (!config.directDingtalkAppKey || !config.directDingtalkAppSecret) {
    throw new Error('DIRECT_DINGTALK_APP_KEY / DIRECT_DINGTALK_APP_SECRET are required when direct stream is enabled')
  }

  const client = new DWClient({
    clientId: config.directDingtalkAppKey,
    clientSecret: config.directDingtalkAppSecret,
  })
  console.info('[dingtalk-stream] starting client', {
    clientId: config.directDingtalkAppKey,
    enabled: config.directDingtalkStreamEnabled,
    callbackTopics: [...FALLBACK_ROBOT_TOPICS],
  })
  const adapter = createDingTalkStreamAdapter({ submit, notify })

  registerDingTalkCallbackListeners(client, (message) => {
    void adapter.onEvent(message).catch((error) => {
      console.error('[dingtalk-stream] failed to handle event', {
        error: error instanceof Error ? error.message : String(error),
        topic: message.headers.topic,
        messageId: message.headers.messageId,
      })
    })
  })

  await client.connect()
  console.info('[dingtalk-stream] connected')
  return client
}
