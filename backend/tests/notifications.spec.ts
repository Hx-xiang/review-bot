import { describe, it, expect, vi, beforeEach } from 'vitest'

const { spawn, childOn, childUnref, fetchMock } = vi.hoisted(() => {
  const childOn = vi.fn<[string, (...args: unknown[]) => void], void>()
  const childUnref = vi.fn<[], void>()
  const spawn = vi.fn(() => ({
    on: childOn,
    unref: childUnref,
  }))
  const fetchMock = vi.fn<Parameters<typeof fetch>, ReturnType<typeof fetch>>()
  return { spawn, childOn, childUnref, fetchMock }
})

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
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }))

    const notify = createOpenClawNotifier()

    await notify('✅ Review 完成 (task: task-123)\n摘要: ok\n评论发布: 已挂行 2 条 / 回退 1 条\n阻断问题: 0 个\n检查: lint:skip typecheck:skip unit:skip', {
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
            text: '# Review 完成\n\n**摘要**\n- ok\n\n**评论发布**\n- 已挂行 2 条\n- 已回退 1 条\n- 回退原因：跨文件、总结性或无法稳定定位的意见不会强制挂行\n\n**阻断问题（0）**\n- 无\n\n**检查结果**\n- lint: skip\n- typecheck: skip\n- unit: skip',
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

    await notify('✅ Review 完成 (task: task-123)\n摘要: ok\n评论发布: 已挂行 2 条 / 回退 1 条\n阻断问题: 0 个\n检查: lint:skip typecheck:skip unit:skip', {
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
      '--message', '@$:LWCP_v1:$abc123 # Review 完成\n\n**摘要**\n- ok\n\n**评论发布**\n- 已挂行 2 条\n- 已回退 1 条\n- 回退原因：跨文件、总结性或无法稳定定位的意见不会强制挂行\n\n**阻断问题（0）**\n- 无\n\n**检查结果**\n- lint: skip\n- typecheck: skip\n- unit: skip',
    ], expect.objectContaining({
      stdio: 'ignore',
      detached: true,
    }))
  })

  it('falls back to openclaw notifications to the conversation and prefers dingtalk id for mentions', async () => {
    const notify = createOpenClawNotifier()

    await notify('✅ Review 完成 (task: task-123)\n摘要: ok\n评论发布: 已挂行 2 条 / 回退 1 条\n阻断问题: 0 个\n检查: lint:skip typecheck:skip unit:skip', {
      staffId: 'staff-01',
      dingtalkId: '$:LWCP_v1:$abc123',
      conversationId: 'conv-01',
    })

    expect(spawn).toHaveBeenCalledWith('openclaw', [
      'message', 'send',
      '--channel', 'dingtalk-connector',
      '--target', 'group:conv-01',
      '--message', '@$:LWCP_v1:$abc123 # Review 完成\n\n**摘要**\n- ok\n\n**评论发布**\n- 已挂行 2 条\n- 已回退 1 条\n- 回退原因：跨文件、总结性或无法稳定定位的意见不会强制挂行\n\n**阻断问题（0）**\n- 无\n\n**检查结果**\n- lint: skip\n- typecheck: skip\n- unit: skip',
    ], expect.objectContaining({
      stdio: 'ignore',
      detached: true,
    }))
    expect(childOn).toHaveBeenCalledWith('error', expect.any(Function))
    expect(childOn).toHaveBeenCalledWith('close', expect.any(Function))
    expect(childUnref).toHaveBeenCalled()
  })

  it('does not add fallback explanation when there are no fallback comments', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }))
    const notify = createOpenClawNotifier()

    await notify('✅ Review 完成 (task: task-123)\n摘要: ok\n评论发布: 已挂行 2 条 / 回退 0 条\n阻断问题: 0 个\n检查: lint:skip typecheck:skip unit:skip', {
      staffId: 'staff-01',
      conversationId: 'conv-01',
      sessionWebhook: 'https://example.com/hook',
      sessionWebhookExpiredAt: Date.now() + 60_000,
    })

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.com/hook',
      expect.objectContaining({
        body: JSON.stringify({
          msgtype: 'markdown',
          markdown: {
            title: 'Review Bot',
            text: '# Review 完成\n\n**摘要**\n- ok\n\n**评论发布**\n- 已挂行 2 条\n- 已回退 0 条\n\n**阻断问题（0）**\n- 无\n\n**检查结果**\n- lint: skip\n- typecheck: skip\n- unit: skip',
          },
          at: {
            atUserIds: ['staff-01'],
            isAtAll: false,
          },
        }),
      }),
    )
  })

  it('keeps failure notifications diagnosable and can include task id', async () => {
    const notify = createOpenClawNotifier()

    await notify('❌ review 失败 (task: task-999): OpenRouter API error: HTTP 503', {
      staffId: 'staff-01',
      dingtalkId: '$:LWCP_v1:$abc123',
      conversationId: 'conv-01',
    })

    expect(spawn).toHaveBeenCalledWith('openclaw', [
      'message', 'send',
      '--channel', 'dingtalk-connector',
      '--target', 'group:conv-01',
      '--message', '@$:LWCP_v1:$abc123 # Review 失败\n\n**任务**\n- task-999\n\n**错误信息**\n- OpenRouter API error: HTTP 503',
    ], expect.any(Object))
  })
})
