import { describe, it, expect, vi, beforeEach } from 'vitest'

const { fetchMock } = vi.hoisted(() => {
  const fetchMock = vi.fn<Parameters<typeof fetch>, ReturnType<typeof fetch>>()
  return { fetchMock }
})

import { createDingTalkNotifier, resetDingTalkAccessTokenCache } from '../src/notifications/notifier.js'
import { createSenderContext } from '../src/notifications/senderContext.js'

describe('notification helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    resetDingTalkAccessTokenCache()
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

    const notify = createDingTalkNotifier()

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
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falls back to dingtalk openapi when session webhook is expired', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        accessToken: 'token-123',
        expireIn: 7200,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        processQueryKey: 'query-123',
      }), { status: 200 }))

    const notify = createDingTalkNotifier({
      dingtalkAppKey: 'ding-app-key',
      dingtalkAppSecret: 'ding-app-secret',
    })

    await notify('✅ Review 完成 (task: task-123)\n摘要: ok\n评论发布: 已挂行 2 条 / 回退 1 条\n阻断问题: 0 个\n检查: lint:skip typecheck:skip unit:skip', {
      staffId: 'staff-01',
      dingtalkId: '$:LWCP_v1:$abc123',
      conversationId: 'conv-01',
      sessionWebhook: 'https://example.com/hook',
      sessionWebhookExpiredAt: Date.now() - 1_000,
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenNthCalledWith(1,
      'https://api.dingtalk.com/v1.0/oauth2/accessToken',
      expect.objectContaining({
        method: 'POST',
      }),
    )
    expect(fetchMock).toHaveBeenNthCalledWith(2,
      'https://api.dingtalk.com/v1.0/robot/groupMessages/send',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-acs-dingtalk-access-token': 'token-123',
        }),
        body: JSON.stringify({
          robotCode: 'ding-app-key',
          openConversationId: 'conv-01',
          msgKey: 'sampleMarkdown',
          msgParam: JSON.stringify({
            title: 'Review Bot',
            text: '# Review 完成\n\n**摘要**\n- ok\n\n**评论发布**\n- 已挂行 2 条\n- 已回退 1 条\n- 回退原因：跨文件、总结性或无法稳定定位的意见不会强制挂行\n\n**阻断问题（0）**\n- 无\n\n**检查结果**\n- lint: skip\n- typecheck: skip\n- unit: skip',
          }),
        }),
      }),
    )
  })

  it('falls back to dingtalk openapi when session webhook request times out', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        accessToken: 'token-123',
        expireIn: 7200,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        processQueryKey: 'query-123',
      }), { status: 200 }))

    const notify = createDingTalkNotifier({
      dingtalkAppKey: 'ding-app-key',
      dingtalkAppSecret: 'ding-app-secret',
    })

    await notify('✅ Review 完成 (task: task-123)\n摘要: ok\n评论发布: 已挂行 2 条 / 回退 1 条\n阻断问题: 0 个\n检查: lint:skip typecheck:skip unit:skip', {
      staffId: 'staff-01',
      dingtalkId: '$:LWCP_v1:$abc123',
      conversationId: 'conv-01',
      sessionWebhook: 'https://example.com/hook',
      sessionWebhookExpiredAt: Date.now() + 60_000,
    })

    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('falls back to dingtalk openapi when session webhook returns non-ok status', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        accessToken: 'token-123',
        expireIn: 7200,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        processQueryKey: 'query-123',
      }), { status: 200 }))

    const notify = createDingTalkNotifier({
      dingtalkAppKey: 'ding-app-key',
      dingtalkAppSecret: 'ding-app-secret',
    })

    await notify('❌ review 失败 (task: task-999): OpenRouter API error: HTTP 503', {
      staffId: 'staff-01',
      dingtalkId: '$:LWCP_v1:$abc123',
      conversationId: 'conv-01',
      sessionWebhook: 'https://example.com/hook',
      sessionWebhookExpiredAt: Date.now() + 60_000,
    })

    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('uses dingtalk default conversation id for openapi fallback when sender context is missing', async () => {
    process.env.DINGTALK_DEFAULT_CONVERSATION_ID = 'conv-default'
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        accessToken: 'token-123',
        expireIn: 7200,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        processQueryKey: 'query-123',
      }), { status: 200 }))

    const notify = createDingTalkNotifier({
      dingtalkAppKey: 'ding-app-key',
      dingtalkAppSecret: 'ding-app-secret',
    })

    await notify('❌ review 失败 (task: task-999): OpenRouter API error: HTTP 503')

    expect(fetchMock).toHaveBeenNthCalledWith(2,
      'https://api.dingtalk.com/v1.0/robot/groupMessages/send',
      expect.objectContaining({
        body: JSON.stringify({
          robotCode: 'ding-app-key',
          openConversationId: 'conv-default',
          msgKey: 'sampleMarkdown',
          msgParam: JSON.stringify({
            title: 'Review Bot',
            text: '# Review 失败\n\n**任务**\n- task-999\n\n**错误信息**\n- OpenRouter API error: HTTP 503',
          }),
        }),
      }),
    )
  })

  it('does not add fallback explanation when there are no fallback comments', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }))
    const notify = createDingTalkNotifier()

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
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({
        accessToken: 'token-123',
        expireIn: 7200,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        processQueryKey: 'query-123',
      }), { status: 200 }))

    const notify = createDingTalkNotifier({
      dingtalkAppKey: 'ding-app-key',
      dingtalkAppSecret: 'ding-app-secret',
    })

    await notify('❌ review 失败 (task: task-999): OpenRouter API error: HTTP 503', {
      staffId: 'staff-01',
      dingtalkId: '$:LWCP_v1:$abc123',
      conversationId: 'conv-01',
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('formats deep review completion messages for dingtalk delivery', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }))
    const notify = createDingTalkNotifier()

    await notify(
      '✅ Deep Review 完成 (task: task-deep)\n摘要: 发现一个高风险问题\n风险: high\n置信度: high\n问题: 2 条\n- [high] src/foo.ts:12 空值判断缺失\n- [medium] 缺少回归测试',
      {
        staffId: 'staff-01',
        conversationId: 'conv-01',
        sessionWebhook: 'https://example.com/hook',
        sessionWebhookExpiredAt: Date.now() + 60_000,
      },
    )

    expect(fetchMock).toHaveBeenCalledWith(
      'https://example.com/hook',
      expect.objectContaining({
        body: JSON.stringify({
          msgtype: 'markdown',
          markdown: {
            title: 'Review Bot',
            text: '# Deep Review 完成\n\n**摘要**\n- 发现一个高风险问题\n\n**风险**\n- high\n\n**置信度**\n- high\n\n**问题（2）**\n- [high] src/foo.ts:12 空值判断缺失\n- [medium] 缺少回归测试',
          },
          at: {
            atUserIds: ['staff-01'],
            isAtAll: false,
          },
        }),
      }),
    )
  })
})
