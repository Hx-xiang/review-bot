import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SenderContext, Task, TaskRepo } from '../src/store/taskRepo.js'

vi.mock('../src/dingtalk/parseCommand.js', () => ({
  parseCommand: vi.fn(),
}))

import { parseCommand } from '../src/dingtalk/parseCommand.js'
import { handleMessage } from '../src/handler.js'

const mockParseCommand = vi.mocked(parseCommand)
const config = {
  gitlabBaseUrl: 'https://git-web.shulex-tech.com',
} as any
const repositories = {
  settingsRepo: {
    getSetting: vi.fn().mockResolvedValue(undefined),
  },
} as any

function makeRepo(overrides: Partial<{
  findByKey: (key: string) => Promise<Task | undefined>
  createTask: (input: { mrUrl: string; key: string; projectPath?: string; mrIid?: number; headSha?: string; senderContext?: SenderContext }) => Promise<Task>
  getTask: (id: string) => Promise<Task | undefined>
  updateStatus: () => Promise<void>
  listTasks: () => Promise<Task[]>
  countTasks: () => Promise<number>
  listQueued: () => Promise<Task[]>
  deleteByKey: (key: string) => Promise<void>
  deleteTask: (id: string) => Promise<void>
}> = {}) {
  return {
    findByKey: vi.fn().mockResolvedValue(undefined),
    createTask: vi.fn(),
    getTask: vi.fn(),
    updateStatus: vi.fn().mockResolvedValue(undefined),
    listTasks: vi.fn().mockResolvedValue([]),
    countTasks: vi.fn().mockResolvedValue(0),
    listQueued: vi.fn().mockResolvedValue([]),
    deleteByKey: vi.fn().mockResolvedValue(undefined),
    deleteTask: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } satisfies TaskRepo as TaskRepo
}

function makeClient(overrides: Partial<{
  getMergeRequest: (projectPath: string, iid: number) => Promise<any>
}> = {}) {
  return {
    getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123def456' }),
    getMergeRequestChanges: vi.fn(),
    postMergeRequestNote: vi.fn(),
    ...overrides,
  } as any
}

const sendReply = vi.fn().mockResolvedValue(undefined)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('handleMessage MVP behavior', () => {
  it('logs detailed context when gitlab merge request lookup fails unexpectedly', async () => {
    const mrUrl = 'https://git-web.shulex-tech.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await handleMessage(mrUrl, {
      repo: makeRepo(),
      repositories,
      client: makeClient({
        getMergeRequest: vi.fn().mockRejectedValue(new Error('dial tcp: connect ECONNREFUSED')),
      }),
      config,
      sendReply,
    })

    expect(result.replyText).toBe('review 提交失败，请稍后重试。')
    expect(consoleError).toHaveBeenCalledWith(
      '[intake] gitlab merge request lookup failed',
      expect.objectContaining({
        stage: 'gitlab.getMergeRequest',
        mrUrl,
        projectPath: 'mygroup/myrepo',
        mrIid: 42,
        error: 'dial tcp: connect ECONNREFUSED',
      }),
    )
  })

  it('logs detailed context when task persistence fails unexpectedly', async () => {
    const mrUrl = 'https://git-web.shulex-tech.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await handleMessage(mrUrl, {
      repo: makeRepo({
        createTask: vi.fn().mockRejectedValue(new Error('connect ETIMEDOUT')),
      }),
      repositories,
      client: makeClient({
        getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
      }),
      config,
      sendReply,
    })

    expect(result.replyText).toBe('review 提交失败，请稍后重试。')
    expect(consoleError).toHaveBeenCalledWith(
      '[intake] review submission failed',
      expect.objectContaining({
        stage: 'taskRepo.createTask',
        mrUrl,
        projectPath: 'mygroup/myrepo',
        mrIid: 42,
        headSha: 'abc123',
        error: 'taskRepo.createTask failed',
        cause: 'connect ETIMEDOUT',
      }),
    )
  })

  it('returns immediate ack with mr url when a review task is accepted', async () => {
    const mrUrl = 'https://git-web.shulex-tech.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const repo = makeRepo({
      createTask: vi.fn().mockResolvedValue({
        id: 'task-123',
        key: 'mygroup/myrepo:42:abc123',
        status: 'queued',
        mrUrl,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    })

    const result = await handleMessage(mrUrl, {
      repo,
      repositories,
      client: makeClient({ getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }) }),
      config,
      sendReply,
    })

    expect(result.replyText).toBe('已收到，正在处理，请稍候。')
    expect(result.taskId).toBe('task-123')
  })

  it('returns permission-specific message when gitlab access is forbidden', async () => {
    const mrUrl = 'https://git-web.shulex-tech.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const result = await handleMessage(mrUrl, {
      repo: makeRepo(),
      repositories,
      client: makeClient({
        getMergeRequest: vi.fn().mockRejectedValue(new Error('GitLab permission denied: HTTP 403')),
      }),
      config,
      sendReply,
    })

    expect(result.replyText).toContain('我暂时没有权限读取这个 MR 所在仓库')
    expect(result.replyText).not.toContain('OpenClaw')
    expect(result.replyText).not.toContain('worker')
    expect(result.replyText).not.toContain('webhook')
  })

  it('returns not-found style message when gitlab cannot find the mr', async () => {
    const mrUrl = 'https://git-web.shulex-tech.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const result = await handleMessage(mrUrl, {
      repo: makeRepo(),
      repositories,
      client: makeClient({
        getMergeRequest: vi.fn().mockRejectedValue(new Error('GitLab resource not found')),
      }),
      config,
      sendReply,
    })

    expect(result.replyText).toContain('我没能读取到这个 MR')
  })

  it('returns generic friendly failure for unexpected gitlab errors', async () => {
    const mrUrl = 'https://git-web.shulex-tech.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const result = await handleMessage(mrUrl, {
      repo: makeRepo(),
      repositories,
      client: makeClient({
        getMergeRequest: vi.fn().mockRejectedValue(new Error('dial tcp 127.0.0.1:17001: connect ECONNREFUSED')),
      }),
      config,
      sendReply,
    })

    expect(result.replyText).toBe('review 提交失败，请稍后重试。')
    expect(result.replyText).not.toContain('127.0.0.1')
    expect(result.replyText).not.toContain('17001')
  })

  it('returns generic friendly failure when task persistence fails unexpectedly', async () => {
    const mrUrl = 'https://git-web.shulex-tech.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const result = await handleMessage(mrUrl, {
      repo: makeRepo({
        createTask: vi.fn().mockRejectedValue(new Error('connect ETIMEDOUT')),
      }),
      repositories,
      client: makeClient({
        getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
      }),
      config,
      sendReply,
    })

    expect(result.replyText).toBe('review 提交失败，请稍后重试。')
    expect(result.replyText).not.toContain('ETIMEDOUT')
  })

  it('returns invalid-link guidance when parseCommand rejects a non-mr url', async () => {
    mockParseCommand.mockImplementation(() => {
      throw new Error('invalid mr url')
    })

    const result = await handleMessage('https://git-web.shulex-tech.com/group/repo/-/issues/1', {
      repo: makeRepo(),
      repositories,
      client: makeClient(),
      config,
      sendReply,
    })

    expect(result.replyText).toContain('不是有效的 GitLab Merge Request 链接')
  })
})
