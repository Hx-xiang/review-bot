import type { SenderContext } from '../store/taskRepo.js'

export interface MessageRequestBody {
  text: string
  senderId?: string
  senderStaffId?: string
  senderDingtalkId?: string
  senderNick?: string
  conversationId?: string
  sessionWebhook?: string
  sessionWebhookExpiredAt?: number
}

export function createSenderContext(input: Omit<MessageRequestBody, 'text'>): SenderContext | undefined {
  const context: SenderContext = {
    staffId: input.senderStaffId ?? input.senderId,
    dingtalkId: input.senderDingtalkId,
    nick: input.senderNick,
    conversationId: input.conversationId,
    sessionWebhook: input.sessionWebhook,
    sessionWebhookExpiredAt: input.sessionWebhookExpiredAt,
  }

  return Object.values(context).some((value) => value !== undefined) ? context : undefined
}
