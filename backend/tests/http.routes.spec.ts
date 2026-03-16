import { describe, it, expect, vi, beforeEach } from 'vitest'
import Fastify, { type FastifyInstance } from 'fastify'
import Database from 'better-sqlite3'
import { createDb } from '../src/store/db.js'
import { createTaskRepo } from '../src/store/taskRepo.js'
import { handleMessage } from '../src/handler.js'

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

async function buildApp(): Promise<{ app: FastifyInstance; repo: ReturnType<typeof createTaskRepo> }> {
  const db = createDb(':memory:')
  const repo = createTaskRepo(db)
  const client = makeClient()
  const app = Fastify()

  app.post('/message', async (req) => {
    const { text, senderId, conversationId } = req.body as { text: string; senderId?: string; conversationId?: string }
    const result = await handleMessage(text, {
      repo,
      client: client as never,
      senderId,
      conversationId,
      sendReply: vi.fn().mockResolvedValue(undefined),
    })
    return { replyText: result.replyText, taskId: result.taskId }
  })

  app.get('/tasks/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = repo.getTask(id)
    if (!task) return reply.status(404).send({ error: 'task not found' })
    return task
  })

  return { app, repo }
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
