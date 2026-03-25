import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EventAck, TOPIC_ROBOT, type DWClient, type DWClientDownStream, type RobotTextMessage } from 'dingtalk-stream'
import { createDingTalkStreamAdapter, registerDingTalkCallbackListeners } from '../src/dingtalk/stream.js'

function makeRobotTextMessage(overrides: Partial<RobotTextMessage> = {}): RobotTextMessage {
  return {
    conversationId: 'cid-001',
    chatbotCorpId: 'corp-001',
    chatbotUserId: '$:robot',
    msgId: 'msg-001',
    senderNick: '何翔',
    isAdmin: true,
    senderStaffId: 'staff-001',
    sessionWebhookExpiredTime: Date.now() + 60_000,
    createAt: Date.now(),
    senderCorpId: 'corp-001',
    conversationType: '2',
    senderId: '$:sender-001',
    sessionWebhook: 'https://oapi.dingtalk.com/robot/send?session=abc',
    robotCode: 'dingxxx',
    msgtype: 'text',
    text: {
      content: 'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    },
    ...overrides,
  }
}

function makeDownstream(message: RobotTextMessage): DWClientDownStream {
  return {
    specVersion: '1.0',
    type: 'CALLBACK',
    headers: {
      appId: 'app-001',
      connectionId: 'conn-001',
      contentType: 'application/json',
      messageId: `stream-${message.msgId}`,
      time: String(Date.now()),
      topic: TOPIC_ROBOT,
    },
    data: JSON.stringify(message),
  }
}

function makeDownstreamWithTopic(message: RobotTextMessage, topic: string): DWClientDownStream {
  return {
    ...makeDownstream(message),
    headers: {
      ...makeDownstream(message).headers,
      topic,
    },
  }
}

describe('dingtalk stream adapter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('normalizes robot text message and forwards it to intake service', async () => {
    const submit = vi.fn().mockResolvedValue({
      duplicate: false,
      replyText: '已收到，正在处理，请稍候。',
      taskId: 'task-001',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })
    const notify = vi.fn().mockResolvedValue(undefined)
    const adapter = createDingTalkStreamAdapter({ submit, notify })

    const ack = await adapter.onEvent(makeDownstream(makeRobotTextMessage()))

    expect(ack).toEqual({ status: EventAck.SUCCESS })
    expect(submit).toHaveBeenCalledWith({
      text: 'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      messageId: 'msg-001',
      senderContext: expect.objectContaining({
        staffId: 'staff-001',
        nick: '何翔',
        conversationId: 'cid-001',
        sessionWebhook: 'https://oapi.dingtalk.com/robot/send?session=abc',
      }),
    })
    expect(notify).toHaveBeenCalledWith(
      '已收到，正在处理，请稍候。',
      expect.objectContaining({
        conversationId: 'cid-001',
        sessionWebhook: 'https://oapi.dingtalk.com/robot/send?session=abc',
      }),
    )
  })

  it('does not notify again for duplicate message ids', async () => {
    const submit = vi.fn().mockResolvedValue({
      duplicate: true,
      replyText: '已收到，正在处理，请稍候。',
      taskId: 'task-001',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })
    const notify = vi.fn().mockResolvedValue(undefined)
    const adapter = createDingTalkStreamAdapter({ submit, notify })

    const ack = await adapter.onEvent(makeDownstream(makeRobotTextMessage()))

    expect(ack).toEqual({ status: EventAck.SUCCESS })
    expect(submit).toHaveBeenCalledTimes(1)
    expect(notify).not.toHaveBeenCalled()
  })

  it('ignores non-text robot messages', async () => {
    const submit = vi.fn()
    const notify = vi.fn()
    const adapter = createDingTalkStreamAdapter({ submit, notify })
    const downstream = makeDownstream(makeRobotTextMessage({
      msgtype: 'image',
    } as unknown as Partial<RobotTextMessage>))

    const ack = await adapter.onEvent(downstream)

    expect(ack).toEqual({ status: EventAck.SUCCESS })
    expect(submit).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })

  it('still processes robot-like text payloads when topic differs from TOPIC_ROBOT', async () => {
    const submit = vi.fn().mockResolvedValue({
      duplicate: false,
      replyText: '已收到，正在处理，请稍候。',
      taskId: 'task-001',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })
    const notify = vi.fn().mockResolvedValue(undefined)
    const adapter = createDingTalkStreamAdapter({ submit, notify })

    const ack = await adapter.onEvent(
      makeDownstreamWithTopic(
        makeRobotTextMessage(),
        '/v1.0/im/bot/messages/receive',
      ),
    )

    expect(ack).toEqual({ status: EventAck.SUCCESS })
    expect(submit).toHaveBeenCalledWith(expect.objectContaining({
      text: 'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      messageId: 'msg-001',
    }))
    expect(notify).toHaveBeenCalledTimes(1)
  })

  it('registers multiple candidate robot callback topics', () => {
    const registeredTopics: string[] = []
    const client: Pick<DWClient, 'registerCallbackListener'> = {
      registerCallbackListener(topic: string, _callback: (message: DWClientDownStream) => void) {
        registeredTopics.push(topic)
        return this as unknown as DWClient
      },
    }

    registerDingTalkCallbackListeners(client, vi.fn())

    expect(registeredTopics).toEqual([
      TOPIC_ROBOT,
      '/v1.0/im/bot/messages/receive',
    ])
  })
})
