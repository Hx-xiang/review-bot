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

async function buildApp(): Promise<{ app: FastifyInstance; services: AppServices }> {
  const repositories = createMemoryRepositories()
  const client = makeClient()
  const services: AppServices = {
    config: {
      gitlabBaseUrl: 'https://gitlab.example.com',
      gitlabToken: 'token',
      dingtalkAppKey: 'app-key',
      dingtalkAppSecret: 'app-secret',
      dingtalkWebhookToken: '',
      gitlabCommentMode: 'off',
      port: 3000,
      openrouterApiKey: 'test-key',
      databaseUrl: 'mysql://user:pass@127.0.0.1:3306/review_bot',
    },
    repositories,
    client: client as never,
    notify: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
  }

  const app = await createServer(services)
  return { app, services }
}

describe('http routes characterization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('POST /message returns task id and reply text for review command', async () => {
    mockParseCommand.mockReturnValue({
      action: 'review',
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/1',
    })

    const { app } = await buildApp()
    const res = await app.inject({
      method: 'POST',
      url: '/message',
      payload: { text: 'review https://gitlab.example.com/group/repo/-/merge_requests/1' },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual(expect.objectContaining({
      replyText: expect.stringContaining('✅ 已收到，正在 review'),
      taskId: expect.any(String),
    }))
  })

  it('POST /message persists extracted sender context on the created task', async () => {
    mockParseCommand.mockReturnValue({
      action: 'review',
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/9',
    })

    const { app } = await buildApp()
    const createRes = await app.inject({
      method: 'POST',
      url: '/message',
      payload: {
        text: 'review https://gitlab.example.com/group/repo/-/merge_requests/9',
        senderId: 'staff-001',
        senderNick: 'Alice',
        conversationId: 'conversation-xyz',
      },
    })

    const { taskId } = createRes.json() as { taskId: string }
    const taskRes = await app.inject({
      method: 'GET',
      url: `/tasks/${taskId}`,
    })

    expect(taskRes.statusCode).toBe(200)
    expect(taskRes.json()).toEqual(expect.objectContaining({
      id: taskId,
      senderContext: expect.objectContaining({
        staffId: 'staff-001',
        nick: 'Alice',
        conversationId: 'conversation-xyz',
      }),
    }))
  })

  it('GET /tasks/:id returns 404 for missing task', async () => {
    const { app } = await buildApp()
    const res = await app.inject({
      method: 'GET',
      url: '/tasks/not-found',
    })

    expect(res.statusCode).toBe(404)
    expect(res.json()).toEqual({ error: 'task not found' })
  })

  it('GET /tasks/:id returns stored task', async () => {
    mockParseCommand.mockReturnValue({
      action: 'review',
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/2',
    })

    const { app } = await buildApp()
    const createRes = await app.inject({
      method: 'POST',
      url: '/message',
      payload: { text: 'review https://gitlab.example.com/group/repo/-/merge_requests/2' },
    })

    const { taskId } = createRes.json() as { taskId: string }
    const res = await app.inject({
      method: 'GET',
      url: `/tasks/${taskId}`,
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual(expect.objectContaining({
      id: taskId,
      status: 'queued',
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/2',
    }))
  })
})
