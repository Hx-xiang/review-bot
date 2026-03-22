import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import cors from '@fastify/cors'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance } from 'fastify'
import type { AppServices } from './bootstrap.js'
import { registerRoutes } from './routes.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const webuiDistPath = path.resolve(__dirname, '..', '..', 'webui', 'dist')

export async function createServer(services: AppServices): Promise<FastifyInstance> {
  const app = Fastify({ logger: true })

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true)
      if (origin === 'http://localhost:5173') {
        return cb(null, true)
      }
      return cb(null, true)
    },
  })

  await registerRoutes(app, services)
  await registerAdminUi(app)
  return app
}

export async function startServer(services: AppServices): Promise<FastifyInstance> {
  const app = await createServer(services)
  await app.listen({ port: services.config.port, host: '0.0.0.0' })
  return app
}

async function registerAdminUi(app: FastifyInstance): Promise<void> {
  if (!fs.existsSync(path.join(webuiDistPath, 'index.html'))) {
    app.log.info('[admin-ui] build not found, skipping static hosting')
    return
  }

  await app.register(fastifyStatic, {
    root: path.join(webuiDistPath, 'assets'),
    prefix: '/admin/assets/',
  })

  const indexPath = path.join(webuiDistPath, 'index.html')
  app.get('/admin', async (_, reply) => {
    return reply.type('text/html').send(fs.createReadStream(indexPath))
  })

  app.get('/admin/*', async (req, reply) => {
    if ((req.url ?? '').startsWith('/admin/api')) {
      return reply.callNotFound()
    }
    return reply.type('text/html').send(fs.createReadStream(indexPath))
  })
}
