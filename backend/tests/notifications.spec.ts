import { describe, it, expect, vi, beforeEach } from 'vitest'

const { spawnSync } = vi.hoisted(() => ({
  spawnSync: vi.fn(),
}))

vi.mock('child_process', () => ({
  spawnSync,
}))

import { createOpenClawNotifier } from '../src/notifications/notifier.js'
import { createSenderContext } from '../src/notifications/senderContext.js'

describe('notification helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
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

  it('sends openclaw notifications to the conversation and mentions the staff id', async () => {
    spawnSync.mockReturnValue({ stdout: 'sent', error: undefined })
    const notify = createOpenClawNotifier()

    await notify('Review finished', {
      staffId: 'staff-01',
      conversationId: 'conv-01',
    })

    expect(spawnSync).toHaveBeenCalledWith('openclaw', [
      'message', 'send',
      '--channel', 'dingtalk-connector',
      '--target', 'conv-01',
      '--message', '@staff-01 Review finished',
    ], expect.objectContaining({
      timeout: 15000,
      encoding: 'utf8',
    }))
  })
})
