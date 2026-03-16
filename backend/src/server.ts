import Fastify, { type FastifyInstance } from 'fastify'
import type { AppServices } from './bootstrap.js'
import { registerRoutes } from './routes.js'

export async function createServer(services: AppServices): Promise<FastifyInstance> {
  const app = Fastify({ logger: true })
  await registerRoutes(app, services)
  return app
}

export async function startServer(services: AppServices): Promise<FastifyInstance> {
  const app = await createServer(services)
  await app.listen({ port: services.config.port, host: '0.0.0.0' })
  return app
}
