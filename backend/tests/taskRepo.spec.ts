import { describe, it, expect, beforeEach } from 'vitest'
import Database from 'better-sqlite3'
import { createTaskRepo } from '../src/store/taskRepo.js'

describe('TaskRepo', () => {
  let repo: ReturnType<typeof createTaskRepo>

  beforeEach(() => {
    const db = new Database(':memory:')
    repo = createTaskRepo(db)
  })

  it('creates a task with status queued', () => {
    const task = repo.createTask('https://gitlab.example.com/mr/1', 'key-001')
    expect(task.id).toBeTruthy()
    expect(task.status).toBe('queued')
    expect(task.mrUrl).toBe('https://gitlab.example.com/mr/1')
    expect(task.key).toBe('key-001')
    expect(task.createdAt).toBeGreaterThan(0)
    expect(task.updatedAt).toBeGreaterThan(0)
  })

  it('findByKey returns existing task (idempotency)', () => {
    const task1 = repo.createTask('https://gitlab.example.com/mr/2', 'key-002')
    const task2 = repo.createTask('https://gitlab.example.com/mr/2', 'key-002')
    expect(task2.id).toBe(task1.id)
    const found = repo.findByKey('key-002')
    expect(found).toBeDefined()
    expect(found!.id).toBe(task1.id)
  })

  it('status transitions: queued → running → success', () => {
    const task = repo.createTask('https://gitlab.example.com/mr/3', 'key-003')
    expect(task.status).toBe('queued')

    repo.updateStatus(task.id, 'running')
    const running = repo.getTask(task.id)
    expect(running!.status).toBe('running')

    repo.updateStatus(task.id, 'success', { score: 95 })
    const done = repo.getTask(task.id)
    expect(done!.status).toBe('success')
    expect(done!.result).toEqual({ score: 95 })
    expect(done!.updatedAt).toBeGreaterThanOrEqual(task.updatedAt)
  })

  it('status transitions: queued → running → failed', () => {
    const task = repo.createTask('https://gitlab.example.com/mr/4', 'key-004')

    repo.updateStatus(task.id, 'running')
    repo.updateStatus(task.id, 'failed', { error: 'timeout' })

    const failed = repo.getTask(task.id)
    expect(failed!.status).toBe('failed')
    expect(failed!.result).toEqual({ error: 'timeout' })
  })

  it('listQueued returns queued tasks ordered by createdAt', async () => {
    const first = repo.createTask('https://gitlab.example.com/mr/5', 'key-005')
    await new Promise((resolve) => setTimeout(resolve, 2))
    const second = repo.createTask('https://gitlab.example.com/mr/6', 'key-006')

    repo.updateStatus(second.id, 'running')

    const queued = repo.listQueued()
    expect(queued.map((task) => task.id)).toEqual([first.id])
  })

  it('getTask returns undefined for unknown id', () => {
    const task = repo.getTask('non-existent-id')
    expect(task).toBeUndefined()
  })
})
