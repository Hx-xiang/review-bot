import type { FastifyInstance } from 'fastify'
import { handleMessage } from './handler.js'
import { createSenderContext, type MessageRequestBody } from './notifications/senderContext.js'
import type { AppServices } from './bootstrap.js'

export async function registerRoutes(app: FastifyInstance, services: AppServices): Promise<void> {
  const { repositories, client, notify } = services

  app.post('/message', async (req) => {
    const body = req.body as MessageRequestBody
    const senderContext = createSenderContext(body)
    const result = await handleMessage(body.text, {
      repo: repositories.taskRepo,
      client,
      senderContext,
      sendReply: async (text) => {
        await notify(text, senderContext)
      },
    })

    return { replyText: result.replyText, taskId: result.taskId }
  })

  app.get('/tasks/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const task = await repositories.taskRepo.getTask(id)
    if (!task) return reply.status(404).send({ error: 'task not found' })
    return task
  })

  app.get('/health', async () => ({ ok: true, ts: Date.now() }))
}
