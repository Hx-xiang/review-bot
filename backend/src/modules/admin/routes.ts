import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { AppServices } from '../../bootstrap.js'
import { parseAdminTaskListQuery, parseCreateManualTaskDto, parseUpsertSettingDto } from './dto.js'
import type { Task } from '../../store/types.js'

export async function registerAdminRoutes(app: FastifyInstance, services: AppServices): Promise<void> {
  const { repositories } = services

  app.get('/admin/api/tasks', async (req, reply) => {
    try {
      const query = parseAdminTaskListQuery((req.query ?? {}) as Record<string, unknown>)
      const offset = (query.page - 1) * query.pageSize
      const items = await repositories.taskRepo.listTasks({
        status: query.status,
        projectPath: query.projectPath,
        limit: query.pageSize,
        offset,
      })
      const total = await repositories.taskRepo.countTasks({
        status: query.status,
        projectPath: query.projectPath,
      })

      return {
        items,
        page: query.page,
        pageSize: query.pageSize,
        total,
      }
    } catch (error) {
      return reply.status(400).send({ error: (error as Error).message })
    }
  })

  app.post('/admin/api/tasks', async (req, reply) => {
    try {
      const body = parseCreateManualTaskDto((req.body ?? {}) as Record<string, unknown>)
      const task = await repositories.taskRepo.createTask({
        mrUrl: body.mrUrl,
        projectPath: body.projectPath,
        mrIid: body.mrIid,
        headSha: body.headSha,
        senderContext: body.senderContext,
        key: `manual:${randomUUID()}`,
      })

      if (body.status && body.status !== 'queued') {
        await repositories.taskRepo.updateStatus(task.id, body.status)
        const updated = await repositories.taskRepo.getTask(task.id)
        return reply.status(201).send(updated ?? task)
      }

      return reply.status(201).send(task)
    } catch (error) {
      return reply.status(400).send({ error: (error as Error).message })
    }
  })

  app.delete('/admin/api/tasks/:id', async (req) => {
    const { id } = req.params as { id: string }
    await repositories.taskRepo.deleteTask(id)
    return { ok: true }
  })

  app.get('/admin/api/settings', async () => {
    const items = await repositories.settingsRepo.listSettings()
    return { items }
  })

  app.get('/admin/api/summary', async () => {
    const statusKeys = ['queued', 'running', 'success', 'partial', 'failed', 'stale'] as const
    const entries = await Promise.all(statusKeys.map(async (status) => [status, await repositories.taskRepo.countTasks({ status })]))
    const totals = Object.fromEntries(entries) as Record<typeof statusKeys[number], number>
    const total = await repositories.taskRepo.countTasks()
    const recentTasks = await repositories.taskRepo.listTasks({ limit: 5 })
    const sampleTasks = await repositories.taskRepo.listTasks({ limit: 200 })

    return {
      totals: { total, ...totals },
      dailyStats: buildDailyStats(sampleTasks),
      projectStats: buildProjectStats(sampleTasks),
      recentTasks,
    }
  })

  app.put('/admin/api/settings/:key', async (req, reply) => {
    try {
      const dto = parseUpsertSettingDto(req.params as Record<string, unknown>, (req.body ?? {}) as Record<string, unknown>)
      const setting = await repositories.settingsRepo.upsertSetting(dto.key, dto.value, dto.description)
      return setting
    } catch (error) {
      return reply.status(400).send({ error: (error as Error).message })
    }
  })
}
function buildDailyStats(tasks: Task[], days = 7) {
  const end = new Date()
  end.setHours(0, 0, 0, 0)
  const labels: { label: string; key: string }[] = []
  for (let i = days - 1; i >= 0; i -= 1) {
    const date = new Date(end)
    date.setDate(end.getDate() - i)
    const key = date.toISOString().slice(0, 10)
    labels.push({ label: `${date.getMonth() + 1}/${date.getDate()}`, key })
  }

  const counts = new Map<string, number>()
  for (const task of tasks) {
    const key = new Date(task.createdAt).toISOString().slice(0, 10)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  return labels.map(({ label, key }) => ({ label, total: counts.get(key) ?? 0 }))
}

function buildProjectStats(tasks: Task[], limit = 5) {
  const map = new Map<string, number>()
  for (const task of tasks) {
    if (!task.projectPath) continue
    map.set(task.projectPath, (map.get(task.projectPath) ?? 0) + 1)
  }

  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([projectPath, total]) => ({ projectPath, total }))
}
