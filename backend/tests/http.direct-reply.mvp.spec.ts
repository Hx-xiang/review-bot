import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createServer } from '../src/server.js'
import { createMemoryRepositories } from '../src/store/memory.js'
import type { AppServices } from '../src/bootstrap.js'

vi.mock('../src/dingtalk/parseCommand.js', () => ({
  parseCommand: vi.fn(),
}))

import { parseCommand } from '../src/dingtalk/parseCommand.js'

const mockParseCommand = vi.mocked(parseCommand)

function makeClient() {
  return {
    getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    getMergeRequestChanges: vi.fn(),
    postMergeRequestNote: vi.fn(),
  }
}

async function buildApp(notify = vi.fn().mockResolvedValue(undefined)): Promise<{ app: FastifyInstance; notify: ReturnType<typeof vi.fn> }> {
  const repositories = createMemoryRepositories()
  const client = makeClient()
  const services: AppServices = {
    config: {
      gitlabBaseUrl: 'https://gitlab.example.com',
      gitlabToken: 'token',
      directDingtalkAppKey: undefined,
      directDingtalkAppSecret: undefined,
      directDingtalkStreamEnabled: false,
      dingtalkWebhookToken: '',
      gitlabCommentMode: 'off',
      port: 17001,
      openrouterApiKey: 'test-key',
      openrouterModel: 'anthropic/claude-opus-4.6',
      databaseUrl: 'mysql://user:pass@127.0.0.1:3306/review_bot',
    },
    repositories,
    client: client as never,
    notify,
    notifyStrict: notify,
    close: vi.fn().mockResolvedValue(undefined),
  }

  const app = await createServer(services)
  return { app, notify }
}

describe('direct reply mvp', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('POST /message returns fixed ack and does not send start notification when conversation context exists', async () => {
    mockParseCommand.mockReturnValue({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })

    const notify = vi.fn().mockResolvedValue(undefined)
    const { app } = await buildApp(notify)
    const res = await app.inject({
      method: 'POST',
      url: '/message',
      payload: {
        text: '@bot 帮我看看 https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
        senderId: 'staff-001',
        conversationId: 'conv-001',
      },
    })

    await new Promise((resolve) => setImmediate(resolve))

    expect(notify).not.toHaveBeenCalledWith(
      expect.stringContaining('已收到，正在处理，请稍候。'),
      expect.anything(),
    )
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      text: '已收到，正在 review，请稍候。',
      replyText: '已收到，正在 review，请稍候。',
      taskId: expect.any(String),
    })
  })

  it('POST /message accepts session webhook fields without sending a start notification', async () => {
    mockParseCommand.mockReturnValue({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })

    const notify = vi.fn().mockResolvedValue(undefined)
    const { app } = await buildApp(notify)
    const res = await app.inject({
      method: 'POST',
      url: '/message',
      payload: {
        text: '@bot 帮我看看 https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
        senderStaffId: 'manager9847',
        senderDingtalkId: '$:LWCP_v1:$abc123',
        senderNick: '何翔',
        conversationId: 'conv-001',
        sessionWebhook: 'https://example.com/session-webhook',
        sessionWebhookExpiredAt: 1899999999999,
      },
    })

    await new Promise((resolve) => setImmediate(resolve))

    expect(notify).not.toHaveBeenCalled()
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      text: '已收到，正在 review，请稍候。',
      replyText: '已收到，正在 review，请稍候。',
      taskId: expect.any(String),
    })
  })
})
