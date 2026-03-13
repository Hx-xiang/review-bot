import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Task } from '../src/store/taskRepo.js'

// Module-level mocks
vi.mock('../src/dingtalk/parseCommand.js', () => ({
  parseCommand: vi.fn(),
}))

import { parseCommand } from '../src/dingtalk/parseCommand.js'
import { handleMessage } from '../src/handler.js'

const mockParseCommand = vi.mocked(parseCommand)

function makeRepo(overrides: Partial<{
  findByKey: (key: string) => Task | undefined
  createTask: (mrUrl: string, key: string) => Task
  getTask: (id: string) => Task | undefined
  updateStatus: () => void
}> = {}) {
  return {
    findByKey: vi.fn().mockReturnValue(undefined),
    createTask: vi.fn(),
    getTask: vi.fn(),
    updateStatus: vi.fn(),
    ...overrides,
  }
}

const sendReply = vi.fn().mockResolvedValue(undefined)

beforeEach(() => {
  vi.clearAllMocks()
})

describe('handleMessage', () => {
  it('review command → creates task → returns ✅ reply', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const task: Task = {
      id: 'task-123',
      key: 'mygroup/myrepo:42',
      status: 'queued',
      mrUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    const repo = makeRepo({
      findByKey: vi.fn().mockReturnValue(undefined),
      createTask: vi.fn().mockReturnValue(task),
    })

    const result = await handleMessage('review https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42', {
      repo,
      sendReply,
    })

    expect(repo.createTask).toHaveBeenCalledWith(mrUrl, 'mygroup/myrepo:42')
    expect(result.replyText).toContain('✅ 已收到，正在 review')
    expect(result.replyText).toContain('task-123')
    expect(result.taskId).toBe('task-123')
  })

  it('duplicate review command → findByKey returns queued task → returns ⏳ reply', async () => {
    const mrUrl = 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42'
    mockParseCommand.mockReturnValue({ action: 'review', mrUrl })

    const existingTask: Task = {
      id: 'task-existing',
      key: 'mygroup/myrepo:42',
      status: 'queued',
      mrUrl,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    const repo = makeRepo({
      findByKey: vi.fn().mockReturnValue(existingTask),
      createTask: vi.fn(),
    })

    const result = await handleMessage('review https://gitlab.example.com/mygroup/myrepo/-/merge_requests/42', {
      repo,
      sendReply,
    })

    expect(repo.createTask).not.toHaveBeenCalled()
    expect(result.replyText).toContain('⏳ 已有任务进行中')
    expect(result.replyText).toContain('task-existing')
  })

  it('status command → getTask → returns task status text', async () => {
    mockParseCommand.mockReturnValue({ action: 'status', taskId: 'task-abc' })

    const task: Task = {
      id: 'task-abc',
      key: 'mygroup/myrepo:7',
      status: 'success',
      mrUrl: 'https://gitlab.example.com/mygroup/myrepo/-/merge_requests/7',
      createdAt: 1000,
      updatedAt: 2000,
    }
    const repo = makeRepo({
      getTask: vi.fn().mockReturnValue(task),
    })

    const result = await handleMessage('status task-abc', {
      repo,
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

    const repo = makeRepo()
    const result = await handleMessage('foo bar', { repo, sendReply })

    expect(result.replyText).toContain('支持的命令')
  })
})
