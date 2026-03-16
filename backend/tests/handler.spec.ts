import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { SenderContext, Task, TaskRepo } from '../src/store/taskRepo.js'

// Module-level mocks
vi.mock('../src/dingtalk/parseCommand.js', () => ({
  parseCommand: vi.fn(),
}))

import { parseCommand } from '../src/dingtalk/parseCommand.js'
import { handleMessage } from '../src/handler.js'

const mockParseCommand = vi.mocked(parseCommand)

function makeRepo(overrides: Partial<{
  findByKey: (key: string) => Promise<Task | undefined>
  createTask: (input: { mrUrl: string; key: string; projectPath?: string; mrIid?: number; headSha?: string; senderContext?: SenderContext }) => Promise<Task>
  getTask: (id: string) => Promise<Task | undefined>
  updateStatus: () => Promise<void>
  listTasks: () => Promise<Task[]>
  listQueued: () => Promise<Task[]>
  deleteByKey: (key: string) => Promise<void>
}> = {}) {
  return {
    findByKey: vi.fn().mockResolvedValue(undefined),
    createTask: vi.fn(),
    getTask: vi.fn(),
    updateStatus: vi.fn().mockResolvedValue(undefined),
    listTasks: vi.fn().mockResolvedValue([]),
    listQueued: vi.fn().mockResolvedValue([]),
    deleteByKey: vi.fn().mockResolvedValue(undefined),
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
  it('review command → creates task with headSha in key → returns ✅ reply', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const client = makeClient({
      getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    })

    const task: Task = {
      id: 'task-123',
      key: 'mygroup/myrepo:42:abc123',
      status: 'queued',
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
      client,
      sendReply,
    })

    expect(client.getMergeRequest).toHaveBeenCalledWith('mygroup/myrepo', 42)
    expect(repo.createTask).toHaveBeenCalledWith({
      mrUrl,
      key: 'mygroup/myrepo:42:abc123',
      projectPath: 'mygroup/myrepo',
      mrIid: 42,
      headSha: 'abc123',
      senderContext: undefined,
    })
    expect(result.replyText).toContain('✅ 已收到，正在 review')
    expect(result.replyText).toContain('task-123')
    expect(result.taskId).toBe('task-123')
  })

  it('duplicate review command (same headSha) → findByKey returns queued task → returns ⏳ reply', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const client = makeClient({
      getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    })

    const existingTask: Task = {
      id: 'task-existing',
      key: 'mygroup/myrepo:42:abc123',
      status: 'queued',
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
      client,
      sendReply,
    })

    expect(repo.createTask).not.toHaveBeenCalled()
    expect(result.replyText).toContain('⏳ 正在审查中')
    expect(result.replyText).toContain('task-existing')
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
      client,
      sendReply,
    })

    expect(repo.createTask).toHaveBeenCalledWith({
      mrUrl,
      key: 'mygroup/myrepo:42:new456',
      projectPath: 'mygroup/myrepo',
      mrIid: 42,
      headSha: 'new456',
      senderContext: undefined,
    })
    expect(result.replyText).toContain('✅ 已收到，正在 review')
    expect(result.taskId).toBe('task-new')
  })

  it('review command → existing success task → returns cached result', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const client = makeClient({
      getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    })

    const existingTask: Task = {
      id: 'task-success',
      key: 'mygroup/myrepo:42:abc123',
      status: 'success',
      mrUrl,
      result: {
        summary: 'Code looks good',
        blocking: 2,
        checks: [{ issue: 'test1' }, { issue: 'test2' }],
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    const repo = makeRepo({
      findByKey: vi.fn().mockResolvedValue(existingTask),
    })

    const result = await handleMessage('review https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42', {
      repo,
      client,
      sendReply,
    })

    expect(repo.createTask).not.toHaveBeenCalled()
    expect(result.replyText).toContain('✅ 审查已完成（缓存结果）')
    expect(result.replyText).toContain('Code looks good')
    expect(result.replyText).toContain('🔴 Blocking: 2')
    expect(result.replyText).toContain('✅ Checks: 2')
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
      mrUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }

    const newTask: Task = {
      id: 'task-retry',
      key: 'mygroup/myrepo:42:abc123',
      status: 'queued',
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
      client,
      sendReply,
    })

    expect(repo.deleteByKey).toHaveBeenCalledWith('mygroup/myrepo:42:abc123')
    expect(repo.createTask).toHaveBeenCalledWith({
      mrUrl,
      key: 'mygroup/myrepo:42:abc123',
      projectPath: 'mygroup/myrepo',
      mrIid: 42,
      headSha: 'abc123',
      senderContext: undefined,
    })
    expect(result.replyText).toContain('❌ 上次审查失败，正在重新提交')
    expect(result.taskId).toBe('task-retry')
  })

  it('status command → getTask → returns task status text', async () => {
    mockParseCommand.mockReturnValue({ action: 'status', taskId: 'task-abc' })

    const client = makeClient()
    const task: Task = {
      id: 'task-abc',
      key: 'mygroup/myrepo:7:sha789',
      status: 'success',
      mrUrl: 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/7',
      createdAt: 1000,
      updatedAt: 2000,
    }
    const repo = makeRepo({
      getTask: vi.fn().mockResolvedValue(task),
    })

    const result = await handleMessage('status task-abc', {
      repo,
      client,
      sendReply,
    })

    expect(repo.getTask).toHaveBeenCalledWith('task-abc')
    expect(result.replyText).toContain('task-abc')
    expect(result.replyText).toContain('success')
  })

  it('unknown command → returns help text', async () => {
    mockParseCommand.mockImplementation(() => {
      throw new Error('unsupported command: "foo"')
    })

    const client = makeClient()
    const repo = makeRepo()
    const result = await handleMessage('foo bar', { repo, client, sendReply })

    expect(result.replyText).toContain('支持的命令')
  })
})
