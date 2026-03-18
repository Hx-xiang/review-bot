import { describe, it, expect, vi, beforeEach } from 'vitest'

const { spawn, childOn, childUnref, fetchMock } = vi.hoisted(() => ({
  childOn: vi.fn(),
  childUnref: vi.fn(),
  spawn: vi.fn(() => ({
    on: childOn,
    unref: childUnref,
  })),
  fetchMock: vi.fn(),
}))

vi.mock('child_process', () => ({
  spawn,
}))

import { createOpenClawNotifier } from '../src/notifications/notifier.js'
import { createSenderContext } from '../src/notifications/senderContext.js'

describe('notification helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', fetchMock)
    delete process.env.DINGTALK_DEFAULT_CONVERSATION_ID
    delete process.env.DINGTALK_DEFAULT_SENDER_ID
  })

  it('builds sender context from compatible message payload fields', () => {
    expect(createSenderContext({
      senderId: 'staff-01',
      senderNick: 'Alice',
      conversationId: 'conv-01',
      sessionWebhook: 'https://example.com/hook',
      sessionWebhookExpiredAt: 123456,
    })).toEqual({
      staffId: 'staff-01',
      nick: 'Alice',
      conversationId: 'conv-01',
      sessionWebhook: 'https://example.com/hook',
      sessionWebhookExpiredAt: 123456,
    })
  })

  it('uses session webhook for dingtalk direct reply when available', async () => {
    fetchMock.mockResolvedValue({ ok: true })

    const notify = createOpenClawNotifier()

    await notify('Review finished', {
      staffId: 'staff-01',
      dingtalkId: '$:LWCP_v1:$abc123',
      conversationId: 'conv-01',
      sessionWebhook: 'https://example.com/hook',
      sessionWebhookExpiredAt: Date.now() + 60_000,
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.com/hook',
      expect.objectContaining({
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          msgtype: 'markdown',
          markdown: {
            title: 'Review Bot',
            text: 'Review finished',
          },
          at: {
            atUserIds: ['staff-01'],
            isAtAll: false,
          },
        }),
      }),
    )
    expect(spawn).not.toHaveBeenCalled()
  })

  it('falls back to openclaw notifications when session webhook is expired', async () => {
    const notify = createOpenClawNotifier()

    await notify('Review finished', {
      staffId: 'staff-01',
      dingtalkId: '$:LWCP_v1:$abc123',
      conversationId: 'conv-01',
      sessionWebhook: 'https://example.com/hook',
      sessionWebhookExpiredAt: Date.now() - 1_000,
    })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(spawn).toHaveBeenCalledWith('openclaw', [
      'message', 'send',
      '--channel', 'dingtalk-connector',
      '--target', 'group:conv-01',
      '--message', '@$:LWCP_v1:$abc123 Review finished',
    ], expect.objectContaining({
      stdio: 'ignore',
      detached: true,
    }))
  })

  it('falls back to openclaw notifications to the conversation and prefers dingtalk id for mentions', async () => {
    const notify = createOpenClawNotifier()

    await notify('Review finished', {
      staffId: 'staff-01',
      dingtalkId: '$:LWCP_v1:$abc123',
      conversationId: 'conv-01',
    })

    expect(spawn).toHaveBeenCalledWith('openclaw', [
      'message', 'send',
      '--channel', 'dingtalk-connector',
      '--target', 'group:conv-01',
      '--message', '@$:LWCP_v1:$abc123 Review finished',
    ], expect.objectContaining({
      stdio: 'ignore',
      detached: true,
    }))
    expect(childOn).toHaveBeenCalledWith('error', expect.any(Function))
    expect(childOn).toHaveBeenCalledWith('close', expect.any(Function))
    expect(childUnref).toHaveBeenCalled()
  })
})
