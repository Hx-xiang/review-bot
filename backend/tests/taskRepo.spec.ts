import { describe, it, expect, beforeEach } from 'vitest'
import { createMemoryRepositories } from '../src/store/memory.js'
import type { ReviewRepositories, TaskRepo } from '../src/store/taskRepo.js'

describe('TaskRepo', () => {
  let repo: TaskRepo
  let stores: ReviewRepositories

  beforeEach(() => {
    stores = createMemoryRepositories()
    repo = stores.taskRepo
  })

  it('creates a task with status queued', async () => {
    const task = await repo.createTask({ mrUrl: 'https://gitlab.example.com/mr/1', key: 'key-001' })
    expect(task.id).toBeTruthy()
    expect(task.status).toBe('queued')
    expect(task.mrUrl).toBe('https://gitlab.example.com/mr/1')
    expect(task.key).toBe('key-001')
    expect(task.createdAt).toBeGreaterThan(0)
    expect(task.updatedAt).toBeGreaterThan(0)
  })

  it('stores deep review snapshot fields on created tasks', async () => {
    const task = await repo.createTask({
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/7',
      key: 'group/repo:7:abc123',
      projectPath: 'group/repo',
      mrIid: 7,
      headSha: 'abc123',
      sourceBranch: 'feature/foo',
      targetBranch: 'main',
      baseSha: 'base-123',
      mergeBaseSha: 'merge-base-123',
      taskType: 'deep_review',
    } as never)

    expect(task).toEqual(expect.objectContaining({
      taskType: 'deep_review',
      sourceBranch: 'feature/foo',
      targetBranch: 'main',
      headSha: 'abc123',
      baseSha: 'base-123',
      mergeBaseSha: 'merge-base-123',
    }))
  })

  it('findByKey returns existing task (idempotency)', async () => {
    const task1 = await repo.createTask({ mrUrl: 'https://gitlab.example.com/mr/2', key: 'key-002' })
    const task2 = await repo.createTask({ mrUrl: 'https://gitlab.example.com/mr/2', key: 'key-002' })
    expect(task2.id).toBe(task1.id)
    const found = await repo.findByKey('key-002')
    expect(found).toBeDefined()
    expect(found!.id).toBe(task1.id)
  })

  it('status transitions: queued -> running -> success', async () => {
    const task = await repo.createTask({ mrUrl: 'https://gitlab.example.com/mr/3', key: 'key-003' })
    expect(task.status).toBe('queued')

    await repo.updateStatus(task.id, 'running')
    const running = await repo.getTask(task.id)
    expect(running!.status).toBe('running')

    await repo.updateStatus(task.id, 'success', { score: 95 })
    const done = await repo.getTask(task.id)
    expect(done!.status).toBe('success')
    expect(done!.result).toEqual({ score: 95 })
    expect(done!.updatedAt).toBeGreaterThanOrEqual(task.updatedAt)
  })

  it('status transitions: queued -> running -> failed', async () => {
    const task = await repo.createTask({ mrUrl: 'https://gitlab.example.com/mr/4', key: 'key-004' })

    await repo.updateStatus(task.id, 'running')
    await repo.updateStatus(task.id, 'failed', { error: 'timeout' })

    const failed = await repo.getTask(task.id)
    expect(failed!.status).toBe('failed')
    expect(failed!.result).toEqual({ error: 'timeout' })
  })

  it('listQueued returns queued tasks ordered by createdAt', async () => {
    const first = await repo.createTask({ mrUrl: 'https://gitlab.example.com/mr/5', key: 'key-005' })
    await new Promise((resolve) => setTimeout(resolve, 2))
    const second = await repo.createTask({ mrUrl: 'https://gitlab.example.com/mr/6', key: 'key-006' })

    await repo.updateStatus(second.id, 'running')

    const queued = await repo.listQueued()
    expect(queued.map((task) => task.id)).toEqual([first.id])
  })

  it('records audit events and rule snapshots from project bindings', async () => {
    const rule = await stores.ruleRepo.upsertRule({
      name: 'Default review policy',
      code: 'default-policy',
      content: { reviewers: ['security'] },
    })
    await stores.projectRuleBindingRepo.createBinding({
      projectPath: 'group/repo',
      ruleId: rule.id,
      priority: 10,
    })

    const task = await repo.createTask({
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/7',
      key: 'group/repo:7:abc123',
      projectPath: 'group/repo',
      mrIid: 7,
      headSha: 'abc123',
    })

    const auditEvents = await stores.auditRepo.listByTask(task.id)
    const snapshots = await stores.taskRuleSnapshotRepo.listByTask(task.id)

    expect(auditEvents.map((event) => event.eventType)).toContain('task.created')
    expect(snapshots).toHaveLength(1)
    expect(snapshots[0]).toEqual(expect.objectContaining({
      ruleId: rule.id,
      ruleVersion: rule.version,
      content: { reviewers: ['security'] },
    }))
  })

  it('lists tasks with filters for management queries', async () => {
    const first = await repo.createTask({
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/8',
      key: 'group/repo:8:sha-1',
      projectPath: 'group/repo',
    })
    await new Promise((resolve) => setTimeout(resolve, 2))
    const second = await repo.createTask({
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/9',
      key: 'group/repo:9:sha-2',
      projectPath: 'group/repo',
    })
    await new Promise((resolve) => setTimeout(resolve, 2))
    const third = await repo.createTask({
      mrUrl: 'https://gitlab.example.com/other/repo/-/merge_requests/1',
      key: 'other/repo:1:sha-3',
      projectPath: 'other/repo',
    })

    await repo.updateStatus(first.id, 'running')
    await repo.updateStatus(second.id, 'success', { summary: 'done' })

    const byProject = await repo.listTasks({ projectPath: 'group/repo' })
    const running = await repo.listTasks({ status: 'running' })
    const limited = await repo.listTasks({ limit: 2 })

    expect(byProject.map((task) => task.id)).toEqual([second.id, first.id])
    expect(running.map((task) => task.id)).toEqual([first.id])
    expect(limited).toHaveLength(2)
    expect(limited.map((task) => task.id)).toEqual([third.id, second.id])
  })

  it('upserts project rule bindings for the same project and rule', async () => {
    const rule = await stores.ruleRepo.upsertRule({
      name: 'Security baseline',
      code: 'security-baseline',
      content: { reviewers: ['security'] },
    })

    const created = await stores.projectRuleBindingRepo.upsertBinding({
      projectPath: 'group/repo',
      ruleId: rule.id,
      enabled: true,
      priority: 10,
    })
    const updated = await stores.projectRuleBindingRepo.upsertBinding({
      projectPath: 'group/repo',
      ruleId: rule.id,
      enabled: false,
      priority: 50,
    })

    expect(updated.id).toBe(created.id)
    expect(updated.enabled).toBe(false)
    expect(updated.priority).toBe(50)
    await expect(stores.projectRuleBindingRepo.listByProject('group/repo')).resolves.toEqual([updated])
  })

  it('getTask returns undefined for unknown id', async () => {
    const task = await repo.getTask('non-existent-id')
    expect(task).toBeUndefined()
  })
})
