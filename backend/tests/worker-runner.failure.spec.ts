import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { runReviewMock } = vi.hoisted(() => ({
  runReviewMock: vi.fn(),
}))

const { runDeepReviewTaskMock } = vi.hoisted(() => ({
  runDeepReviewTaskMock: vi.fn(),
}))

vi.mock('../src/review/worker.js', () => ({
  runReview: runReviewMock,
}))

vi.mock('../src/deep-review/engine.js', () => ({
  runDeepReviewTask: runDeepReviewTaskMock,
}))

import { runQueuedTaskById, startWorkerRunner } from '../src/worker-runner.js'
import type { TaskRepo } from '../src/store/taskRepo.js'

function makeRepo() {
  return {
    listQueued: vi.fn().mockResolvedValue([
      {
        id: 'task-1',
        taskType: 'review',
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/12',
        senderContext: { conversationId: 'conv-1', staffId: 'staff-1' },
      },
    ]),
    updateStatus: vi.fn().mockResolvedValue(undefined),
  } as unknown as TaskRepo
}

describe('worker runner failure observability', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('persists failure details and logs the error when runReview throws', async () => {
    const repo = makeRepo()
    const client = {} as any
    const sendReply = vi.fn().mockResolvedValue(undefined)
    const error = new Error('openrouter timeout')
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    runReviewMock.mockRejectedValue(error)

    await startWorkerRunner({
      repo,
      client,
      config: {
        openrouterApiKey: 'test-key',
        gitlabCommentMode: 'on',
      } as any,
      sendReply,
    })

    await vi.advanceTimersByTimeAsync(30_000)

    expect((repo.updateStatus as any).mock.calls).toContainEqual([
      'task-1',
      'failed',
      expect.objectContaining({
        error: 'openrouter timeout',
        stack: expect.any(String),
      }),
    ])
    expect(consoleError).toHaveBeenCalled()
    expect(sendReply).toHaveBeenCalledWith(
      '❌ review 失败 (task: task-1): openrouter timeout',
      expect.any(Object),
    )

    consoleError.mockRestore()
  })

  it('can execute a queued task immediately by task id', async () => {
    const repo = {
      getTask: vi.fn().mockResolvedValue({
        id: 'task-now',
        status: 'queued',
        taskType: 'review',
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/34',
        senderContext: { conversationId: 'conv-1', staffId: 'staff-1' },
      }),
      updateStatus: vi.fn().mockResolvedValue(undefined),
    } as unknown as TaskRepo
    const client = {} as any
    const sendReply = vi.fn().mockResolvedValue(undefined)
    runReviewMock.mockResolvedValue({
      summary: 'Immediate run succeeded.',
      blocking_findings: [],
      suggestions: [],
      findings: [],
      checks: { lint: 'pass', typecheck: 'pass', unit: 'pass' },
    })

    const handled = await runQueuedTaskById({
      repo,
      client,
      config: {
        openrouterApiKey: 'test-key',
        gitlabCommentMode: 'off',
      } as any,
      sendReply,
    }, 'task-now')

    expect(handled).toBe(true)
    expect(repo.updateStatus).toHaveBeenNthCalledWith(1, 'task-now', 'running')
    expect(repo.updateStatus).toHaveBeenNthCalledWith(
      2,
      'task-now',
      'success',
      expect.objectContaining({
        summary: 'Immediate run succeeded.',
      }),
    )
    expect(sendReply).toHaveBeenCalledWith(
      expect.stringContaining('✅ Review 完成 (task: task-now)'),
      expect.any(Object),
    )
  })

  it('falls back invalid diff findings into the overview summary instead of failing the task', async () => {
    const repo = makeRepo()
    const client = {
      postMergeRequestDiffNote: vi.fn()
        .mockRejectedValueOnce(new Error('Diff note requires a valid diff location: new line 42 not found in src/foo.ts')),
      postMergeRequestNote: vi.fn().mockResolvedValue(undefined),
    } as any
    const sendReply = vi.fn().mockResolvedValue(undefined)
    runReviewMock.mockResolvedValue({
      summary: 'One blocking issue remains.',
      blocking_findings: [
        { file: 'src/foo.ts', line: 42, message: 'Missing permission check', severity: 'error' },
      ],
      suggestions: [],
      findings: [
        {
          severity: 'blocking',
          kind: 'line-comment',
          summary: 'Missing permission check',
          body: 'Guard this endpoint before executing the mutation.',
          file: 'src/foo.ts',
          newLine: 42,
          confidence: 'high',
        },
        {
          severity: 'important',
          kind: 'overview-comment',
          summary: 'Cross-file permission propagation',
          body: 'The permission model must also be verified in the downstream service.',
          confidence: 'medium',
          fallbackReason: 'cross-file',
        },
      ],
      checks: { lint: 'skip', typecheck: 'skip', unit: 'skip' },
    })

    await startWorkerRunner({
      repo,
      client,
      config: {
        openrouterApiKey: 'test-key',
        gitlabCommentMode: 'on',
      } as any,
      sendReply,
    })

    await vi.advanceTimersByTimeAsync(30_000)

    expect((repo.updateStatus as any).mock.calls).toContainEqual([
      'task-1',
      'success',
      expect.objectContaining({
        commentSummary: expect.objectContaining({
          postedLineComments: 0,
          fallbackCount: 2,
          fallbackReasons: expect.objectContaining({
            'cross-file': 1,
            'invalid-location': 1,
          }),
        }),
      }),
    ])
    expect(client.postMergeRequestNote).toHaveBeenCalledWith(
      'group/repo',
      12,
      expect.stringContaining('已挂行 0 条 / 回退 2 条'),
    )
    expect(client.postMergeRequestNote).toHaveBeenCalledWith(
      'group/repo',
      12,
      expect.stringContaining('cross-file: 1'),
    )
    expect(client.postMergeRequestNote).toHaveBeenCalledWith(
      'group/repo',
      12,
      expect.stringContaining('invalid-location: 1'),
    )
    expect(client.postMergeRequestNote).toHaveBeenCalledWith(
      'group/repo',
      12,
      expect.stringContaining('Missing permission check'),
    )
    expect(sendReply).toHaveBeenCalledWith(
      expect.stringContaining('评论发布: 已挂行 0 条 / 回退 2 条'),
      expect.any(Object),
    )
  })

  it('routes deep review tasks to the deep review engine', async () => {
    const repo = {
      getTask: vi.fn().mockResolvedValue({
        id: 'deep-task',
        status: 'queued',
        taskType: 'deep_review',
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/35',
        projectPath: 'group/repo',
        mrIid: 35,
        headSha: 'head123',
        sourceBranch: 'feature/foo',
        targetBranch: 'main',
        baseSha: 'base123',
        mergeBaseSha: 'merge123',
        senderContext: { conversationId: 'conv-1', staffId: 'staff-1' },
      }),
      updateStatus: vi.fn().mockResolvedValue(undefined),
    } as unknown as TaskRepo

    const sendReply = vi.fn().mockResolvedValue(undefined)
    runDeepReviewTaskMock.mockResolvedValue(undefined)

    const handled = await runQueuedTaskById({
      repo,
      client: {} as any,
      config: {
        openrouterApiKey: 'test-key',
        gitlabCommentMode: 'off',
        deepReviewWorkspaceRoot: '/tmp/openclaw-review-deep-workspaces',
        deepReviewWorkspaceTimeoutMs: 60_000,
      } as any,
      sendReply,
    }, 'deep-task')

    expect(handled).toBe(true)
    expect(runDeepReviewTaskMock).toHaveBeenCalledWith(expect.objectContaining({
      task: expect.objectContaining({
        id: 'deep-task',
        taskType: 'deep_review',
      }),
    }))
    expect(repo.updateStatus).not.toHaveBeenCalled()
    expect(runReviewMock).not.toHaveBeenCalled()
  })
})
