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
      '❌ review 失败: openrouter timeout',
      expect.any(Object),
    )

    consoleError.mockRestore()
  })
})
