import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { createServer } from '../src/server.js'
import { createMemoryRepositories } from '../src/store/memory.js'
import type { AppServices } from '../src/bootstrap.js'

const { runReviewMock } = vi.hoisted(() => ({
  runReviewMock: vi.fn(),
}))

vi.mock('../src/dingtalk/parseCommand.js', () => ({
  parseCommand: vi.fn(() => ({
    action: 'review',
    mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
  })),
}))

vi.mock('../src/review/worker.js', () => ({
  runReview: runReviewMock,
}))

import { startWorkerRunner } from '../src/worker-runner.js'
import { createDingTalkNotifier } from '../src/notifications/notifier.js'
import { parseCommand } from '../src/dingtalk/parseCommand.js'
import type { TaskRepo } from '../src/store/taskRepo.js'

function makeClient() {
  return {
    getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    getMergeRequestChanges: vi.fn(),
    postMergeRequestNote: vi.fn(),
    postMergeRequestDiffNote: vi.fn(),
  }
}

async function buildApp(notify = vi.fn().mockResolvedValue(undefined)): Promise<{ app: FastifyInstance }> {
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
  return { app }
}

describe('observability logs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('logs message intake with task and sender context fields', async () => {
    vi.mocked(parseCommand).mockReturnValue({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })
    const consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {})
    const { app } = await buildApp()

    const res = await app.inject({
      method: 'POST',
      url: '/message',
      payload: {
        text: 'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
        senderStaffId: 'manager9847',
        senderDingtalkId: '$:LWCP_v1:$abc123',
        conversationId: 'conv-001',
        sessionWebhook: 'https://example.com/hook',
        sessionWebhookExpiredAt: 1899999999999,
      },
    })

    expect(res.statusCode).toBe(200)
    expect(consoleInfo).toHaveBeenCalledWith(
      '[message] accepted review task',
      expect.objectContaining({
        taskId: expect.any(String),
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
        conversationId: 'conv-001',
        staffId: 'manager9847',
        dingtalkId: '$:LWCP_v1:$abc123',
        hasSessionWebhook: true,
        sessionWebhookExpiredAt: 1899999999999,
      }),
    )

    consoleInfo.mockRestore()
  })

  it('logs worker start with task context before running review', async () => {
    vi.useFakeTimers()

    const repo = {
      listQueued: vi.fn().mockResolvedValue([
        {
          id: 'task-1',
          mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/12',
          senderContext: { conversationId: 'conv-1', staffId: 'staff-1' },
        },
      ]),
      updateStatus: vi.fn().mockResolvedValue(undefined),
    } as unknown as TaskRepo
    const consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {})
    runReviewMock.mockResolvedValue({
      summary: 'looks good',
      blocking_findings: [],
      findings: [],
      checks: { lint: 'pass', typecheck: 'pass', unit: 'pass' },
    })

    await startWorkerRunner({
      repo,
      client: {
        postMergeRequestNote: vi.fn().mockResolvedValue(undefined),
        postMergeRequestDiffNote: vi.fn().mockResolvedValue(undefined),
      } as any,
      config: {
        openrouterApiKey: 'test-key',
        openrouterModel: 'anthropic/claude-opus-4.6',
        gitlabCommentMode: 'on',
      } as any,
      sendReply: vi.fn().mockResolvedValue(undefined),
    })

    await vi.advanceTimersByTimeAsync(30_000)

    expect(consoleInfo).toHaveBeenCalledWith(
      '[worker-runner] starting review',
      expect.objectContaining({
        taskId: 'task-1',
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/12',
        projectPath: 'group/repo',
        iid: 12,
        hasSenderContext: true,
      }),
    )

    consoleInfo.mockRestore()
  })

  it('logs notify mode together with task id when sending completion messages', async () => {
    const consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {})
    const notify = createDingTalkNotifier()

    await notify('✅ Review 完成 (task: task-123)\n摘要: ok', {
      staffId: 'staff-01',
      dingtalkId: '$:LWCP_v1:$abc123',
      conversationId: 'conv-01',
    })

    expect(consoleInfo).toHaveBeenCalledWith(
      '[notify] sending',
      expect.objectContaining({
        target: 'group:conv-01',
        mode: 'openapi',
        taskId: 'task-123',
        preview: expect.not.stringContaining('task: task-123'),
      }),
    )

    consoleInfo.mockRestore()
  })
})
