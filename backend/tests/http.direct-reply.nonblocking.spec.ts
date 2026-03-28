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

async function buildApp(notify: (message: string, senderContext?: unknown) => Promise<void>): Promise<FastifyInstance> {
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
    notify: vi.fn(notify),
    notifyStrict: vi.fn(notify),
    close: vi.fn().mockResolvedValue(undefined),
  }

  return createServer(services)
}

describe('direct reply non-blocking', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('POST /message does not wait for notifier completion when conversation context exists', async () => {
    mockParseCommand.mockReturnValue({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })

    let resolveNotify: (() => void) | undefined
    const app = await buildApp(() => new Promise<void>((resolve) => {
      resolveNotify = resolve
    }))

    const responsePromise = app.inject({
      method: 'POST',
      url: '/message',
      payload: {
        text: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
        senderId: 'staff-001',
        conversationId: 'conv-001',
      },
    })

    const response = await Promise.race([
      responsePromise,
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 200)),
    ])

    expect(response).not.toBe('timeout')
    if (response !== 'timeout') {
      expect(response.statusCode).toBe(200)
      expect(response.json()).toEqual({
        text: '已收到，正在 review，请稍候。',
        replyText: '已收到，正在 review，请稍候。',
        taskId: expect.any(String),
      })
    }

    resolveNotify?.()
  })
})
