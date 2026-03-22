import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { runReviewMock } = vi.hoisted(() => ({
  runReviewMock: vi.fn(),
}))

vi.mock('../src/review/worker.js', () => ({
  runReview: runReviewMock,
}))

import { startWorkerRunner } from '../src/worker-runner.js'
import type { TaskRepo } from '../src/store/taskRepo.js'

function makeRepo() {
  return {
    listQueued: vi.fn().mockResolvedValue([
      {
        id: 'task-1',
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/12',
        senderContext: { conversationId: 'conv-1', staffId: 'staff-1' },
      },
    ]),
    updateStatus: vi.fn().mockResolvedValue(undefined),
  } as unknown as TaskRepo
}

describe('worker runner passes gitlab comment mode', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    runReviewMock.mockResolvedValue({
      summary: 'done',
      blocking_findings: [],
      suggestions: [],
      findings: [],
      checks: { lint: 'skip', typecheck: 'skip', unit: 'skip' },
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('forwards config.gitlabCommentMode into runReview', async () => {
    const repo = makeRepo()
    const client = {
      getMergeRequest: vi.fn(),
      getMergeRequestChanges: vi.fn(),
      postMergeRequestNote: vi.fn(),
    } as any
    const sendReply = vi.fn().mockResolvedValue(undefined)

    await startWorkerRunner({
      repo,
      client,
      config: {
        openrouterApiKey: 'test-key',
        openrouterModel: 'anthropic/claude-opus-4.6',
        gitlabCommentMode: 'on',
      } as any,
      sendReply,
    })

    await vi.advanceTimersByTimeAsync(30_000)

    expect(runReviewMock).toHaveBeenCalledWith(
      client,
      'group/repo',
      12,
      '',
      expect.objectContaining({ openrouterApiKey: 'test-key', model: 'anthropic/claude-opus-4.6' }),
      undefined,
      'on',
    )
  })

  it('publishes only precise line comments and summarizes overview fallbacks', async () => {
    const repo = makeRepo()
    const client = {
      getMergeRequest: vi.fn(),
      getMergeRequestChanges: vi.fn(),
      postMergeRequestNote: vi.fn().mockResolvedValue(undefined),
      postMergeRequestDiffNote: vi.fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce(undefined),
    } as any
    const sendReply = vi.fn().mockResolvedValue(undefined)
    runReviewMock.mockResolvedValue({
      summary: 'Two issues need follow-up.',
      blocking_findings: [
        { file: 'src/foo.ts', line: 10, message: 'Missing auth check', severity: 'error' },
      ],
      suggestions: [],
      findings: [
        {
          severity: 'blocking',
          kind: 'line-comment',
          summary: 'Missing auth check',
          body: 'The handler should reject unauthenticated access.',
          file: 'src/foo.ts',
          newLine: 10,
          confidence: 'high',
        },
        {
          severity: 'important',
          kind: 'line-comment',
          summary: 'Avoid duplicate query',
          body: 'This branch executes the same DB query twice.',
          file: 'src/foo.ts',
          newLine: 18,
          confidence: 'medium',
        },
        {
          severity: 'important',
          kind: 'overview-comment',
          summary: 'Cross-file transaction flow',
          body: 'The transaction lifecycle spans repository and service layers.',
          confidence: 'medium',
          fallbackReason: 'cross-file',
        },
        {
          severity: 'info',
          kind: 'line-comment',
          summary: 'Nit',
          body: 'Rename this helper for clarity.',
          file: 'src/foo.ts',
          newLine: 21,
          confidence: 'low',
        },
      ],
      checks: { lint: 'pass', typecheck: 'skip', unit: 'pass' },
    })

    await startWorkerRunner({
      repo,
      client,
      config: {
        openrouterApiKey: 'test-key',
        openrouterModel: 'anthropic/claude-opus-4.6',
        gitlabCommentMode: 'on',
      } as any,
      sendReply,
    })

    await vi.advanceTimersByTimeAsync(30_000)

    expect(client.postMergeRequestDiffNote).toHaveBeenCalledTimes(2)
    expect(client.postMergeRequestNote).toHaveBeenCalledWith(
      'group/repo',
      12,
      expect.stringContaining('已挂行 2 条 / 回退 1 条'),
    )
    expect(client.postMergeRequestNote).toHaveBeenCalledWith(
      'group/repo',
      12,
      expect.stringContaining('cross-file: 1'),
    )
    expect(client.postMergeRequestNote).toHaveBeenCalledWith(
      'group/repo',
      12,
      expect.not.stringContaining('Nit'),
    )
    expect(sendReply).toHaveBeenCalledWith(
      expect.stringContaining('评论发布: 已挂行 2 条 / 回退 1 条'),
      expect.any(Object),
    )
  })
})
