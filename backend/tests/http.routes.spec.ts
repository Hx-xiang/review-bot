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
    notify: vi.fn().mockResolvedValue(undefined),
    notifyStrict: vi.fn().mockResolvedValue(undefined),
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
      text: '已收到，正在处理，请稍候。',
      replyText: '已收到，正在处理，请稍候。',
      taskId: expect.any(String),
    }))
  })

  it('POST /message returns a friendly retry reply instead of 500 when task creation times out', async () => {
    mockParseCommand.mockReturnValue({
      action: 'review',
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/1',
    })

    const { app, services } = await buildApp()
    vi.spyOn(services.repositories.taskRepo, 'findByKey').mockResolvedValue(undefined)
    vi.spyOn(services.repositories.taskRepo, 'createTask').mockRejectedValue(new Error('connect ETIMEDOUT'))

    const res = await app.inject({
      method: 'POST',
      url: '/message',
      payload: { text: 'review https://gitlab.example.com/group/repo/-/merge_requests/1' },
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      text: 'review 提交失败，请稍后重试。',
      replyText: 'review 提交失败，请稍后重试。',
    })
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

  it('GET /tasks lists tasks for management queries', async () => {
    mockParseCommand.mockReturnValue({
      action: 'review',
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/10',
    })

    const { app, services } = await buildApp()
    const created = await app.inject({
      method: 'POST',
      url: '/message',
      payload: { text: 'review https://gitlab.example.com/group/repo/-/merge_requests/10' },
    })
    const { taskId } = created.json() as { taskId: string }
    await services.repositories.taskRepo.updateStatus(taskId, 'running')

    const res = await app.inject({
      method: 'GET',
      url: '/tasks?status=running&projectPath=group%2Frepo&limit=5',
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      items: [
        expect.objectContaining({
          id: taskId,
          status: 'running',
          projectPath: 'group/repo',
        }),
      ],
    })
  })

  it('GET /admin/api/summary includes partial task totals', async () => {
    const { app, services } = await buildApp()
    const task = await services.repositories.taskRepo.createTask({
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/12',
      key: 'deep:group/repo:12:head-123',
      taskType: 'deep_review',
      projectPath: 'group/repo',
      mrIid: 12,
      headSha: 'head-123',
      sourceBranch: 'feature/foo',
      targetBranch: 'main',
      baseSha: 'base-123',
      mergeBaseSha: 'merge-base-123',
    } as never)
    await services.repositories.taskRepo.updateStatus(task.id, 'partial', {
      reviewStatus: 'success',
      publishStatus: 'partial',
      failureCode: 'publish_partial',
      failureMessage: 'notify failed',
    })

    const res = await app.inject({
      method: 'GET',
      url: '/admin/api/summary',
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual(expect.objectContaining({
      totals: expect.objectContaining({
        partial: 1,
      }),
    }))
  })

  it('POST /admin/api/tasks rejects partial as a manual task status', async () => {
    const { app } = await buildApp()

    const res = await app.inject({
      method: 'POST',
      url: '/admin/api/tasks',
      payload: {
        mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/13',
        status: 'partial',
      },
    })

    expect(res.statusCode).toBe(400)
    expect(res.json()).toEqual({
      error: 'manual task status does not support partial',
    })
  })

  it('GET /tasks/:id/detail returns task detail with rule snapshots', async () => {
    const { app, services } = await buildApp()
    const rule = await services.repositories.ruleRepo.upsertRule({
      name: 'Default review policy',
      code: 'default-review-policy',
      content: { reviewers: ['backend'] },
    })
    await services.repositories.projectRuleBindingRepo.upsertBinding({
      projectPath: 'group/repo',
      ruleId: rule.id,
      priority: 10,
    })
    const task = await services.repositories.taskRepo.createTask({
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/11',
      key: 'group/repo:11:abc123',
      projectPath: 'group/repo',
      mrIid: 11,
      headSha: 'abc123',
    })

    const res = await app.inject({
      method: 'GET',
      url: `/tasks/${task.id}/detail`,
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      task: expect.objectContaining({ id: task.id }),
      ruleSnapshots: [
        expect.objectContaining({
          ruleId: rule.id,
          ruleVersion: 1,
        }),
      ],
    })
  })

  it('GET /tasks/:taskId/audit returns task timeline', async () => {
    const { app, services } = await buildApp()
    const task = await services.repositories.taskRepo.createTask({
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/12',
      key: 'group/repo:12:sha-1',
      projectPath: 'group/repo',
    })
    await services.repositories.taskRepo.updateStatus(task.id, 'success', { summary: 'ok' })

    const res = await app.inject({
      method: 'GET',
      url: `/tasks/${task.id}/audit`,
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      items: [
        expect.objectContaining({ eventType: 'task.created' }),
        expect.objectContaining({ eventType: 'task.status_changed' }),
      ],
    })
  })

  it('GET /rules returns rules with project bindings', async () => {
    const { app, services } = await buildApp()
    const rule = await services.repositories.ruleRepo.upsertRule({
      name: 'Security baseline',
      code: 'security-baseline',
      content: { tags: ['security'] },
    })
    await services.repositories.projectRuleBindingRepo.upsertBinding({
      projectPath: 'group/repo',
      ruleId: rule.id,
      enabled: true,
      priority: 20,
    })

    const res = await app.inject({
      method: 'GET',
      url: '/rules?projectPath=group%2Frepo',
    })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      items: [
        {
          rule: expect.objectContaining({ id: rule.id, code: 'security-baseline' }),
          binding: expect.objectContaining({ ruleId: rule.id, projectPath: 'group/repo' }),
        },
      ],
    })
  })

  it('PUT /rules/:id and project binding route upsert management configuration', async () => {
    const { app } = await buildApp()
    const ruleRes = await app.inject({
      method: 'PUT',
      url: '/rules/rule-001',
      payload: {
        name: 'Frontend defaults',
        code: 'frontend-defaults',
        description: 'Base frontend checks',
        enabled: true,
        version: 2,
        content: { reviewers: ['frontend'] },
      },
    })

    expect(ruleRes.statusCode).toBe(200)
    expect(ruleRes.json()).toEqual(expect.objectContaining({
      id: 'rule-001',
      code: 'frontend-defaults',
      version: 2,
    }))

    const bindingRes = await app.inject({
      method: 'PUT',
      url: '/projects/group%2Frepo/rules/rule-001/binding',
      payload: {
        enabled: false,
        priority: 90,
      },
    })

    expect(bindingRes.statusCode).toBe(200)
    expect(bindingRes.json()).toEqual(expect.objectContaining({
      projectPath: 'group/repo',
      ruleId: 'rule-001',
      enabled: false,
      priority: 90,
    }))

    const bindingsRes = await app.inject({
      method: 'GET',
      url: '/projects/group%2Frepo/rule-bindings',
    })

    expect(bindingsRes.statusCode).toBe(200)
    expect(bindingsRes.json()).toEqual({
      items: [
        expect.objectContaining({
          projectPath: 'group/repo',
          ruleId: 'rule-001',
        }),
      ],
    })
  })
})
