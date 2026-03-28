import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMessageIntakeService } from '../src/intake/messageService.js'
import { createMemoryRepositories } from '../src/store/memory.js'
import type { AppConfig } from '../src/config.js'
import type { ParsedCommand } from '../src/dingtalk/parseCommand.js'

const config: AppConfig = {
  gitlabBaseUrl: 'https://git-web.shulex-tech.com',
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
}

function makeClient() {
  return {
    getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    getMergeRequestChanges: vi.fn(),
    postMergeRequestNote: vi.fn(),
  }
}

describe('message intake service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns a fixed ack and records the inbound message id when review is accepted', async () => {
    const repositories = createMemoryRepositories()
    const client = makeClient()
    const service = createMessageIntakeService({
      repositories,
      client: client as never,
      config,
      parse: vi.fn().mockReturnValue({
        action: 'review',
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      } satisfies ParsedCommand),
    })

    const result = await service.submit({
      text: 'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      messageId: 'msg-001',
    })

    expect(result).toEqual({
      duplicate: false,
      replyText: '已收到，正在处理，请稍候。',
      taskId: expect.any(String),
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })
    await expect(repositories.messageReceiptRepo.getByMessageId('msg-001')).resolves.toEqual(
      expect.objectContaining({
        messageId: 'msg-001',
        taskId: result.taskId,
        replyText: '已收到，正在处理，请稍候。',
      }),
    )
  })

  it('deduplicates the same inbound message id without creating a second task', async () => {
    const repositories = createMemoryRepositories()
    const client = makeClient()
    const parse = vi.fn().mockReturnValue({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    } satisfies ParsedCommand)

    const service = createMessageIntakeService({
      repositories,
      client: client as never,
      config,
      parse,
    })

    const first = await service.submit({
      text: 'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      messageId: 'msg-dup',
    })
    const second = await service.submit({
      text: 'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      messageId: 'msg-dup',
    })

    expect(second).toEqual({
      duplicate: true,
      replyText: first.replyText,
      taskId: first.taskId,
      mrUrl: first.mrUrl,
    })
    expect(parse).toHaveBeenCalledTimes(1)
    await expect(repositories.taskRepo.listTasks()).resolves.toHaveLength(1)
  })

  it('returns help text and records the reply for invalid commands', async () => {
    const repositories = createMemoryRepositories()
    const service = createMessageIntakeService({
      repositories,
      client: makeClient() as never,
      config,
      parse: vi.fn().mockImplementation(() => {
        throw new Error('unsupported command')
      }),
    })

    const result = await service.submit({
      text: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      messageId: 'msg-help',
    })

    expect(result).toEqual({
      duplicate: false,
      replyText: '我没有识别到可 review 的 GitLab MR 链接。\n目前仅支持配置中心里登记的 GitLab 域名。',
    })
    await expect(repositories.messageReceiptRepo.getByMessageId('msg-help')).resolves.toEqual(
      expect.objectContaining({
        replyText: '我没有识别到可 review 的 GitLab MR 链接。\n目前仅支持配置中心里登记的 GitLab 域名。',
      }),
    )
  })

  it('creates deep review tasks with snapshot metadata', async () => {
    const repositories = createMemoryRepositories()
    const client = {
      getMergeRequest: vi.fn().mockResolvedValue({
        sha: 'head-123',
        source_branch: 'feature/foo',
        target_branch: 'main',
      }),
      getMergeRequestChangesWithDiffRefs: vi.fn().mockResolvedValue({
        diff_refs: {
          base_sha: 'base-123',
          start_sha: 'merge-base-123',
        },
      }),
      postMergeRequestNote: vi.fn(),
    }

    const service = createMessageIntakeService({
      repositories,
      client: client as never,
      config,
      parse: vi.fn().mockReturnValue({
        action: 'deep_review',
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      } as never),
    })

    const result = await service.submit({
      text: 'deep review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })

    expect(result).toEqual({
      duplicate: false,
      replyText: '已收到，正在处理，请稍候。',
      taskId: expect.any(String),
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })

    const task = await repositories.taskRepo.getTask(result.taskId!)
    expect(task).toEqual(expect.objectContaining({
      taskType: 'deep_review',
      sourceBranch: 'feature/foo',
      targetBranch: 'main',
      headSha: 'head-123',
      baseSha: 'base-123',
      mergeBaseSha: 'merge-base-123',
    }))
  })

  it('does not deduplicate deep review against a normal review task with the same sha', async () => {
    const repositories = createMemoryRepositories()
    const reviewTask = await repositories.taskRepo.createTask({
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      key: 'review:group/repo:1:head-123',
      taskType: 'review',
      projectPath: 'group/repo',
      mrIid: 1,
      headSha: 'head-123',
    })

    const client = {
      getMergeRequest: vi.fn().mockResolvedValue({
        sha: 'head-123',
        source_branch: 'feature/foo',
        target_branch: 'main',
      }),
      getMergeRequestChangesWithDiffRefs: vi.fn().mockResolvedValue({
        diff_refs: {
          base_sha: 'base-123',
          start_sha: 'merge-base-123',
        },
      }),
    }

    const service = createMessageIntakeService({
      repositories,
      client: client as never,
      config,
      parse: vi.fn().mockReturnValue({
        action: 'deep_review',
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      } as never),
    })

    const result = await service.submit({
      text: 'deep review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })

    expect(result.taskId).toBeDefined()
    expect(result.taskId).not.toBe(reviewTask.id)
    const tasks = await repositories.taskRepo.listTasks()
    expect(tasks.map((task) => task.taskType).sort()).toEqual(['deep_review', 'review'])
  })

  it('recreates partial deep review tasks instead of reusing the existing key', async () => {
    const repositories = createMemoryRepositories()
    const previousTask = await repositories.taskRepo.createTask({
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      key: 'deep:group/repo:1:head-123',
      taskType: 'deep_review',
      projectPath: 'group/repo',
      mrIid: 1,
      headSha: 'head-123',
      sourceBranch: 'feature/foo',
      targetBranch: 'main',
      baseSha: 'base-123',
      mergeBaseSha: 'merge-base-123',
    } as never)
    await repositories.taskRepo.updateStatus(previousTask.id, 'partial', {
      reviewStatus: 'success',
      publishStatus: 'partial',
      failureCode: 'publish_partial',
      failureMessage: 'notify failed',
    })

    const client = {
      getMergeRequest: vi.fn().mockResolvedValue({
        sha: 'head-123',
        source_branch: 'feature/foo',
        target_branch: 'main',
      }),
      getMergeRequestChangesWithDiffRefs: vi.fn().mockResolvedValue({
        diff_refs: {
          base_sha: 'base-123',
          start_sha: 'merge-base-123',
        },
      }),
    }

    const service = createMessageIntakeService({
      repositories,
      client: client as never,
      config,
      parse: vi.fn().mockReturnValue({
        action: 'deep_review',
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      } as never),
    })

    const result = await service.submit({
      text: 'deep review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })

    expect(result.taskId).toBeDefined()
    expect(result.taskId).not.toBe(previousTask.id)
    await expect(repositories.taskRepo.getTask(previousTask.id)).resolves.toBeUndefined()
  })
})
