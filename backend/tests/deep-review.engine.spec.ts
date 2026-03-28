import { describe, expect, it, vi } from 'vitest'
import { runDeepReviewTask } from '../src/deep-review/engine.js'

describe('runDeepReviewTask', () => {
  it('runs workspace, context, adapter, publisher, and persists success', async () => {
    const repo = {
      updateStatus: vi.fn().mockResolvedValue(undefined),
    }
    const workspaceHandle = {
      path: '/tmp/deep-review-1/repo',
      cleanup: vi.fn().mockResolvedValue(undefined),
    }
    const workspace = {
      prepare: vi.fn().mockResolvedValue(workspaceHandle),
    }
    const contextBuilder = vi.fn().mockResolvedValue({ workspacePath: workspaceHandle.path })
    const adapter = {
      run: vi.fn().mockResolvedValue({
        summary: '发现问题',
        riskLevel: 'medium',
        overallConfidence: 'high',
        findings: [],
      }),
    }
    const publisher = {
      publish: vi.fn().mockResolvedValue({
        ok: true,
        status: 'success',
        errors: [],
      }),
    }

    const task = {
      id: 'task-1',
      taskType: 'deep_review',
      status: 'queued',
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/1',
      projectPath: 'group/repo',
      mrIid: 1,
      headSha: 'head123',
      sourceBranch: 'feature/foo',
      targetBranch: 'main',
      baseSha: 'base123',
      mergeBaseSha: 'merge123',
      senderContext: { conversationId: 'conv-1' },
    }

    await runDeepReviewTask({
      task: task as never,
      repo: repo as never,
      workspace,
      buildContext: contextBuilder,
      adapter: adapter as never,
      publisher: publisher as never,
      resolveRepoUrl: vi.fn().mockReturnValue('git@example.com:group/repo.git'),
    })

    expect(workspace.prepare).toHaveBeenCalledWith({
      taskId: 'task-1',
      repoUrl: 'git@example.com:group/repo.git',
      sourceBranch: 'feature/foo',
      targetBranch: 'main',
      headSha: 'head123',
    })
    expect(contextBuilder).toHaveBeenCalled()
    expect(adapter.run).toHaveBeenCalledWith({ workspacePath: workspaceHandle.path })
    expect(publisher.publish).toHaveBeenCalled()
    expect(repo.updateStatus).toHaveBeenNthCalledWith(
      1,
      'task-1',
      'running',
      {
        reviewStatus: 'running',
        publishStatus: 'pending',
      },
    )
    expect(repo.updateStatus).toHaveBeenNthCalledWith(
      2,
      'task-1',
      'running',
      {
        reviewStatus: 'success',
        publishStatus: 'running',
      },
    )
    expect(repo.updateStatus).toHaveBeenNthCalledWith(
      3,
      'task-1',
      'success',
      expect.objectContaining({
        summary: '发现问题',
        publishStatus: 'success',
      }),
    )
    expect(workspaceHandle.cleanup).toHaveBeenCalled()
  })

  it('marks the task failed and still cleans up the workspace when adapter fails', async () => {
    const repo = {
      updateStatus: vi.fn().mockResolvedValue(undefined),
    }
    const workspaceHandle = {
      path: '/tmp/deep-review-1/repo',
      cleanup: vi.fn().mockResolvedValue(undefined),
    }
    const workspace = {
      prepare: vi.fn().mockResolvedValue(workspaceHandle),
    }
    const error = new Error('invalid json')

    await expect(runDeepReviewTask({
      task: {
        id: 'task-2',
        taskType: 'deep_review',
        status: 'queued',
        mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/2',
        projectPath: 'group/repo',
        mrIid: 2,
        headSha: 'head456',
        sourceBranch: 'feature/bar',
        targetBranch: 'main',
        baseSha: 'base456',
        mergeBaseSha: 'merge456',
      } as never,
      repo: repo as never,
      workspace,
      buildContext: vi.fn().mockResolvedValue({ workspacePath: workspaceHandle.path }),
      adapter: {
        run: vi.fn().mockRejectedValue(error),
      } as never,
      publisher: {
        publish: vi.fn(),
      } as never,
      resolveRepoUrl: vi.fn().mockReturnValue('git@example.com:group/repo.git'),
    })).rejects.toThrow('invalid json')

    expect(repo.updateStatus).toHaveBeenNthCalledWith(
      1,
      'task-2',
      'running',
      {
        reviewStatus: 'running',
        publishStatus: 'pending',
      },
    )
    expect(repo.updateStatus).toHaveBeenNthCalledWith(
      2,
      'task-2',
      'failed',
      expect.objectContaining({
        error: 'invalid json',
        publishStatus: 'skipped',
      }),
    )
    expect(workspaceHandle.cleanup).toHaveBeenCalled()
  })

  it('marks the whole task failed when publish only partially succeeds', async () => {
    const repo = {
      updateStatus: vi.fn().mockResolvedValue(undefined),
    }
    const workspaceHandle = {
      path: '/tmp/deep-review-3/repo',
      cleanup: vi.fn().mockResolvedValue(undefined),
    }

    await runDeepReviewTask({
      task: {
        id: 'task-3',
        taskType: 'deep_review',
        status: 'queued',
        mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/3',
        projectPath: 'group/repo',
        mrIid: 3,
        headSha: 'head789',
        sourceBranch: 'feature/baz',
        targetBranch: 'main',
        baseSha: 'base789',
        mergeBaseSha: 'merge789',
      } as never,
      repo: repo as never,
      workspace: {
        prepare: vi.fn().mockResolvedValue(workspaceHandle),
      },
      buildContext: vi.fn().mockResolvedValue({ workspacePath: workspaceHandle.path }),
      adapter: {
        run: vi.fn().mockResolvedValue({
          summary: 'review 成功',
          riskLevel: 'medium',
          overallConfidence: 'high',
          findings: [],
        }),
      } as never,
      publisher: {
        publish: vi.fn().mockResolvedValue({
          ok: false,
          status: 'partial',
          errors: ['dingtalk:send failed'],
        }),
      } as never,
      resolveRepoUrl: vi.fn().mockReturnValue('git@example.com:group/repo.git'),
    })

    expect(repo.updateStatus).toHaveBeenNthCalledWith(
      1,
      'task-3',
      'running',
      {
        reviewStatus: 'running',
        publishStatus: 'pending',
      },
    )
    expect(repo.updateStatus).toHaveBeenNthCalledWith(
      2,
      'task-3',
      'running',
      {
        reviewStatus: 'success',
        publishStatus: 'running',
      },
    )
    expect(repo.updateStatus).toHaveBeenNthCalledWith(
      3,
      'task-3',
      'partial',
      expect.objectContaining({
        publishStatus: 'partial',
        failureCode: 'publish_partial',
        failureMessage: expect.stringContaining('dingtalk:send failed'),
      }),
    )
    expect(workspaceHandle.cleanup).toHaveBeenCalled()
  })

  it('records snapshot initialization failures with deep review failure metadata', async () => {
    const repo = {
      updateStatus: vi.fn().mockResolvedValue(undefined),
    }

    await expect(runDeepReviewTask({
      task: {
        id: 'task-4',
        taskType: 'deep_review',
        status: 'queued',
        mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/4',
        projectPath: 'group/repo',
        mrIid: 4,
        headSha: 'head000',
        sourceBranch: 'feature/missing',
        targetBranch: 'main',
      } as never,
      repo: repo as never,
      workspace: {
        prepare: vi.fn(),
      },
      buildContext: vi.fn(),
      adapter: {
        run: vi.fn(),
      } as never,
      publisher: {
        publish: vi.fn(),
      } as never,
      resolveRepoUrl: vi.fn(),
    })).rejects.toThrow('snapshot is incomplete')

    expect(repo.updateStatus).toHaveBeenCalledWith(
      'task-4',
      'failed',
      expect.objectContaining({
        reviewStatus: 'failed',
        publishStatus: 'skipped',
        failureCode: 'snapshot_missing',
      }),
    )
  })
})
