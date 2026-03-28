import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SenderContext, Task, TaskRepo } from '../src/store/taskRepo.js'

vi.mock('../src/dingtalk/parseCommand.js', () => ({
  parseCommand: vi.fn(),
}))

import { parseCommand } from '../src/dingtalk/parseCommand.js'
import { handleMessage } from '../src/handler.js'

const mockParseCommand = vi.mocked(parseCommand)
const config = {
  gitlabBaseUrl: 'https://gitlab.example.com',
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

describe('handleMessage', () => {
  it('review command → creates task with headSha in key → returns ack reply', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const client = makeClient({
      getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    })

    const task: Task = {
      id: 'task-123',
      key: 'mygroup/myrepo:42:abc123',
      status: 'queued',
      taskType: 'review',
      mrUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    const repo = makeRepo({
      findByKey: vi.fn().mockResolvedValue(undefined),
      createTask: vi.fn().mockResolvedValue(task),
    })

    const result = await handleMessage('review https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42', {
      repo,
      repositories,
      client,
      config,
      sendReply,
    })

    expect(client.getMergeRequest).toHaveBeenCalledWith('mygroup/myrepo', 42)
    expect(repo.createTask).toHaveBeenCalledWith(expect.objectContaining({
      mrUrl,
      key: 'mygroup/myrepo:42:abc123',
      projectPath: 'mygroup/myrepo',
      mrIid: 42,
      headSha: 'abc123',
      taskType: 'review',
      senderContext: undefined,
    }))
    expect(result.replyText).toBe('已收到，正在处理，请稍候。')
    expect(result.mrUrl).toBe(mrUrl)
    expect(result.taskId).toBe('task-123')
  })

  it('duplicate review command (same headSha) → returns same ack without creating a new task', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const client = makeClient({
      getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    })

    const existingTask: Task = {
      id: 'task-existing',
      key: 'mygroup/myrepo:42:abc123',
      status: 'queued',
      taskType: 'review',
      mrUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    const repo = makeRepo({
      findByKey: vi.fn().mockResolvedValue(existingTask),
      createTask: vi.fn(),
    })

    const result = await handleMessage('review https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42', {
      repo,
      repositories,
      client,
      config,
      sendReply,
    })

    expect(repo.createTask).not.toHaveBeenCalled()
    expect(result.replyText).toBe('已收到，正在处理，请稍候。')
    expect(result.mrUrl).toBe(mrUrl)
  })

  it('review command with new headSha → different key → creates new task', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const client = makeClient({
      getMergeRequest: vi.fn().mockResolvedValue({ sha: 'new456' }),
    })

    const task: Task = {
      id: 'task-new',
      key: 'mygroup/myrepo:42:new456',
      status: 'queued',
      taskType: 'review',
      mrUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    const repo = makeRepo({
      findByKey: vi.fn().mockResolvedValue(undefined),
      createTask: vi.fn().mockResolvedValue(task),
    })

    const result = await handleMessage('review https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42', {
      repo,
      repositories,
      client,
      config,
      sendReply,
    })

    expect(repo.createTask).toHaveBeenCalledWith(expect.objectContaining({
      mrUrl,
      key: 'mygroup/myrepo:42:new456',
      projectPath: 'mygroup/myrepo',
      mrIid: 42,
      headSha: 'new456',
      taskType: 'review',
      senderContext: undefined,
    }))
    expect(result.replyText).toBe('已收到，正在处理，请稍候。')
    expect(result.mrUrl).toBe(mrUrl)
    expect(result.taskId).toBe('task-new')
  })

  it('review command → existing success task → recreates task and returns ack', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const client = makeClient({
      getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    })

    const existingTask: Task = {
      id: 'task-success',
      key: 'mygroup/myrepo:42:abc123',
      status: 'success',
      taskType: 'review',
      mrUrl,
      result: {
        summary: 'Code looks good',
        blocking: 2,
        checks: [{ issue: 'test1' }, { issue: 'test2' }],
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    const newTask: Task = {
      id: 'task-after-success',
      key: 'mygroup/myrepo:42:abc123',
      status: 'queued',
      taskType: 'review',
      mrUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    const repo = makeRepo({
      findByKey: vi.fn().mockResolvedValue(existingTask),
      deleteByKey: vi.fn().mockResolvedValue(undefined),
      createTask: vi.fn().mockResolvedValue(newTask),
    })

    const result = await handleMessage('review https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42', {
      repo,
      repositories,
      client,
      config,
      sendReply,
    })

    expect(repo.deleteByKey).toHaveBeenCalledWith('mygroup/myrepo:42:abc123')
    expect(repo.createTask).toHaveBeenCalled()
    expect(result.replyText).toBe('已收到，正在处理，请稍候。')
    expect(result.mrUrl).toBe(mrUrl)
    expect(result.taskId).toBe('task-after-success')
  })

  it('review command → existing failed task → deletes and retries', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const client = makeClient({
      getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    })

    const existingTask: Task = {
      id: 'task-failed',
      key: 'mygroup/myrepo:42:abc123',
      status: 'failed',
      taskType: 'review',
      mrUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }

    const newTask: Task = {
      id: 'task-retry',
      key: 'mygroup/myrepo:42:abc123',
      status: 'queued',
      taskType: 'review',
      mrUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }

    const repo = makeRepo({
      findByKey: vi.fn().mockResolvedValue(existingTask),
      deleteByKey: vi.fn().mockResolvedValue(undefined),
      createTask: vi.fn().mockResolvedValue(newTask),
    })

    const result = await handleMessage('review https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42', {
      repo,
      repositories,
      client,
      config,
      sendReply,
    })

    expect(repo.deleteByKey).toHaveBeenCalledWith('mygroup/myrepo:42:abc123')
    expect(repo.createTask).toHaveBeenCalledWith(expect.objectContaining({
      mrUrl,
      key: 'mygroup/myrepo:42:abc123',
      projectPath: 'mygroup/myrepo',
      mrIid: 42,
      headSha: 'abc123',
      taskType: 'review',
      senderContext: undefined,
    }))
    expect(result.replyText).toBe('已收到，正在处理，请稍候。')
    expect(result.mrUrl).toBe(mrUrl)
    expect(result.taskId).toBe('task-retry')
  })

  it('unknown command → returns url guidance text', async () => {
    mockParseCommand.mockImplementation(() => {
      throw new Error('unsupported command: "foo"')
    })

    const client = makeClient()
    const repo = makeRepo()
    const result = await handleMessage('foo bar', { repo, repositories, client, config, sendReply })

    expect(result.replyText).toContain('我没有识别到可 review 的 GitLab MR 链接')
  })

  it('unexpected review submission failure → returns retry-later message without internal details', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const result = await handleMessage(mrUrl, {
      repo: makeRepo(),
      repositories,
      client: makeClient({
        getMergeRequest: vi.fn().mockRejectedValue(new Error('OpenClaw worker webhook failed on port 17001')),
      }),
      config,
      sendReply,
    })

    expect(result.replyText).toBe('review 提交失败，请稍后重试。')
    expect(result.replyText).not.toContain('OpenClaw')
    expect(result.replyText).not.toContain('worker')
    expect(result.replyText).not.toContain('webhook')
    expect(result.replyText).not.toContain('17001')
  })
})
