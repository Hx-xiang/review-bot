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
})
