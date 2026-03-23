import 'dotenv/config'
import crypto from 'node:crypto'
import { createMysqlDb } from '../src/store/mysql.js'
import { tasks } from '../src/store/schema.js'

async function main() {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not set')
  }

  const { db, pool } = await createMysqlDb(databaseUrl)

  try {
    const now = Date.now()
    const id = crypto.randomUUID()
    const taskKey = `manual-${now}`

    await db.insert(tasks).values({
      id,
      key: taskKey,
      status: 'pending',
      mrUrl: 'https://git-web.shulex-tech.com/example/project/-/merge_requests/123',
      projectPath: 'example/project',
      mrIid: 123,
      headSha: crypto.randomBytes(20).toString('hex'),
      resultJson: { note: 'manual insert via scripts/insert-task.ts' },
      senderStaffId: 'staff_automation',
      senderDingtalkId: 'dingtalk_automation',
      senderNick: 'Review Bot',
      conversationId: 'conv_manual_insert',
      sessionWebhook: 'https://dingtalk.example.com/webhook/manual',
      sessionWebhookExpiredAt: now + 3600_000,
      createdAt: now,
      updatedAt: now,
    }).execute()

    console.log('Inserted new task row:', { id, taskKey })
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
