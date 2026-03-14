import 'dotenv/config'
import Fastify from 'fastify'
import { spawnSync } from 'child_process'
import { loadConfig } from './config.js'
import { createDb } from './store/db.js'
import { createTaskRepo } from './store/taskRepo.js'
import { GitLabClient } from './gitlab/client.js'
import { handleMessage } from './handler.js'
import { startWorkerRunner } from './worker-runner.js'
import * as fs from 'fs'
import * as path from 'path'

const config = loadConfig(process.env)
const dbDir = path.dirname(config.dbPath)
fs.mkdirSync(dbDir, { recursive: true })
const db = createDb(config.dbPath)
const repo = createTaskRepo(db)
const client = new GitLabClient(config.gitlabBaseUrl, config.gitlabToken)

const app = Fastify({ logger: true })

// POST /message  ← OpenClaw 收到钉钉消息后调这个
app.post('/message', async (req, reply) => {
  const { text, senderId } = req.body as { text: string; senderId?: string }
  const result = await handleMessage(text, {
    repo,
    client,
    senderId,
    sendReply: async (msg) => {
      await notifyDingTalk(msg, senderId)
    }
  })
  return { replyText: result.replyText, taskId: result.taskId }
})

// GET /tasks/:id  ← 查询任务状态
app.get('/tasks/:id', async (req, reply) => {
  const { id } = req.params as { id: string }
  const task = repo.getTask(id)
  if (!task) return reply.status(404).send({ error: 'task not found' })
  return task
})

// GET /health
app.get('/health', async () => ({ ok: true, ts: Date.now() }))

// worker runner 启动
startWorkerRunner({
  repo,
  client,
  config,
  sendReply: async (msg, senderId) => notifyDingTalk(msg, senderId)
})

async function notifyDingTalk(msg: string, senderId?: string) {
  try {
    const target = senderId ?? 'me'
    const result = spawnSync('openclaw', [
      'message', 'send',
      '--channel', 'dingtalk-connector',
      '--target', target,
      '--message', msg
    ], {
      timeout: 15000,
      encoding: 'utf8',
      env: { ...process.env }
    })
    if (result.error) throw result.error
    console.log('[notify]', result.stdout?.trim())
  } catch (e) {
    console.error('[notify] failed:', e)
  }
}

app.listen({ port: config.port, host: '0.0.0.0' }, (err) => {
  if (err) { console.error(err); process.exit(1) }
  console.log(`Review Bot running on port ${config.port}`)
})
