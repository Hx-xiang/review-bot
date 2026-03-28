import 'dotenv/config'
import type { AppConfig } from './config.js'
import { loadConfig } from './config.js'
import { ConfigurableGitLabClient } from './gitlab/client.js'
import { createDingTalkNotifier, type NotificationSender } from './notifications/notifier.js'
import { createDrizzleRepositories } from './store/drizzle.js'
import { createMysqlDb } from './store/mysql.js'
import type { ReviewRepositories } from './store/taskRepo.js'

export interface AppServices {
  config: AppConfig
  repositories: ReviewRepositories
  client: ConfigurableGitLabClient
  notify: NotificationSender
  notifyStrict: NotificationSender
  runTaskNow?: (taskId: string) => Promise<boolean>
  close(): Promise<void>
}

export async function createAppServices(env: Record<string, string | undefined> = process.env): Promise<AppServices> {
  const config = loadConfig(env)
  const { pool, db } = await createMysqlDb(config.databaseUrl)
  const repositories = createDrizzleRepositories(db)

  return {
    config,
    repositories,
    client: new ConfigurableGitLabClient(config, repositories.settingsRepo),
    notify: createDingTalkNotifier(config),
    notifyStrict: createDingTalkNotifier(config, { rethrowErrors: true }),
    runTaskNow: undefined,
    async close() {
      await pool.end()
    },
  }
}
