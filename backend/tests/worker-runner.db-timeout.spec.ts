import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { runReviewMock } = vi.hoisted(() => ({
  runReviewMock: vi.fn(),
}))

vi.mock('../src/review/worker.js', () => ({
  runReview: runReviewMock,
}))

import { startWorkerRunner } from '../src/worker-runner.js'
import type { TaskRepo } from '../src/store/taskRepo.js'

describe('worker runner db timeout resilience', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('does not crash the interval when listQueued rejects', async () => {
    const repo = {
      listQueued: vi.fn().mockRejectedValue(new Error('connect ETIMEDOUT')),
      updateStatus: vi.fn(),
    } as unknown as TaskRepo

    const client = {} as any
    const sendReply = vi.fn().mockResolvedValue(undefined)
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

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
    await vi.advanceTimersByTimeAsync(30_000)

    expect(repo.listQueued).toHaveBeenCalledTimes(2)
    expect(consoleError).toHaveBeenCalledWith(
      '[worker-runner] tick failed',
      expect.objectContaining({ error: 'connect ETIMEDOUT' }),
    )
    expect(sendReply).not.toHaveBeenCalled()
    expect(runReviewMock).not.toHaveBeenCalled()

    consoleError.mockRestore()
  })
})
