import type { FastifyInstance } from 'fastify'
import { handleMessage } from './handler.js'
import { createSenderContext, type MessageRequestBody } from './notifications/senderContext.js'
import type { AppServices } from './bootstrap.js'
import { createTaskQueryService } from './modules/tasks/service.js'
import { parseTaskListQuery } from './modules/tasks/dto.js'
import { createAuditQueryService } from './modules/audit/service.js'
import { parseAuditTimelineQuery } from './modules/audit/dto.js'
import {
  parseRuleListQuery,
  parseUpsertProjectRuleBindingDto,
  parseUpsertRuleDto,
} from './modules/rules/dto.js'
import { createRuleManagementService } from './modules/rules/service.js'
import { registerAdminRoutes } from './modules/admin/routes.js'

export async function registerRoutes(app: FastifyInstance, services: AppServices): Promise<void> {
  const { repositories, client, notify } = services
  const taskQueryService = createTaskQueryService(repositories)
  const auditQueryService = createAuditQueryService(repositories)
  const ruleManagementService = createRuleManagementService(repositories)

  app.post('/message', async (req) => {
    const body = req.body as MessageRequestBody
    const senderContext = createSenderContext(body)
    const result = await handleMessage(body.text, {
      repo: repositories.taskRepo,
      repositories,
      client,
      config: services.config,
      senderContext,
      sendReply: async (text) => {
        await notify(text, senderContext)
      },
    })

    if (result.taskId) {
      console.info('[message] accepted review task', {
        taskId: result.taskId,
        mrUrl: result.mrUrl,
        conversationId: senderContext?.conversationId,
        staffId: senderContext?.staffId,
        dingtalkId: senderContext?.dingtalkId,
        hasSessionWebhook: Boolean(senderContext?.sessionWebhook),
        sessionWebhookExpiredAt: senderContext?.sessionWebhookExpiredAt,
      })

      if (services.runTaskNow) {
        void services.runTaskNow(result.taskId).catch((error) => {
          console.error('[worker-runner] immediate trigger failed', {
            taskId: result.taskId,
            error: error instanceof Error ? error.message : String(error),
          })
        })
      }
    }

    if (senderContext?.conversationId && result.taskId) {
      return {
        text: '已收到，正在 review，请稍候。',
        replyText: '已收到，正在 review，请稍候。',
        taskId: result.taskId,
      }
    }

    return {
      text: result.replyText,
      replyText: result.replyText,
      taskId: result.taskId,
    }
  })

  app.get('/tasks/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = await repositories.taskRepo.getTask(id)
    if (!task) return reply.status(404).send({ error: 'task not found' })
    return task
  })

  app.get('/tasks', async (req, reply) => {
    try {
      const query = parseTaskListQuery((req.query ?? {}) as Record<string, unknown>)
      const tasks = await taskQueryService.listTasks(query)
      return { items: tasks }
    } catch (error) {
      return reply.status(400).send({ error: (error as Error).message })
    }
  })

  app.get('/tasks/:id/detail', async (req, reply) => {
    const { id } = req.params as { id: string }
    const detail = await taskQueryService.getTaskDetail(id)
    if (!detail) return reply.status(404).send({ error: 'task not found' })
    return detail
  })

  app.get('/tasks/:taskId/audit', async (req, reply) => {
    try {
      const { taskId } = parseAuditTimelineQuery(req.params as Record<string, unknown>)
      const task = await repositories.taskRepo.getTask(taskId)
      if (!task) return reply.status(404).send({ error: 'task not found' })

      const items = await auditQueryService.getTaskTimeline(taskId)
      return { items }
    } catch (error) {
      return reply.status(400).send({ error: (error as Error).message })
    }
  })

  app.get('/rules', async (req, reply) => {
    try {
      const query = parseRuleListQuery((req.query ?? {}) as Record<string, unknown>)
      const items = await ruleManagementService.listRules(query)
      return { items }
    } catch (error) {
      return reply.status(400).send({ error: (error as Error).message })
    }
  })

  app.get('/rules/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const { projectPath } = parseRuleListQuery((req.query ?? {}) as Record<string, unknown>)
    const item = await ruleManagementService.getRule(id, projectPath)
    if (!item) return reply.status(404).send({ error: 'rule not found' })
    return item
  })

  app.put('/rules/:id', async (req, reply) => {
    try {
      const { id } = req.params as { id: string }
      const rule = await ruleManagementService.upsertRule(
        parseUpsertRuleDto((req.body ?? {}) as Record<string, unknown>, id),
      )
      return rule
    } catch (error) {
      return reply.status(400).send({ error: (error as Error).message })
    }
  })

  app.get('/projects/:projectPath/rule-bindings', async (req) => {
    const { projectPath } = req.params as { projectPath: string }
    const items = await ruleManagementService.listProjectBindings(projectPath)
    return { items }
  })

  app.put('/projects/:projectPath/rules/:ruleId/binding', async (req, reply) => {
    try {
      const binding = await ruleManagementService.upsertProjectBinding(
        parseUpsertProjectRuleBindingDto(
          req.params as Record<string, unknown>,
          (req.body ?? {}) as Record<string, unknown>,
        ),
      )
      return binding
    } catch (error) {
      const message = (error as Error).message
      const statusCode = message.startsWith('rule not found:') ? 404 : 400
      return reply.status(statusCode).send({ error: message })
    }
  })

  await registerAdminRoutes(app, services)

  app.get('/health', async () => ({ ok: true, ts: Date.now() }))
}
