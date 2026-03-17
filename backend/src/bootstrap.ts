import 'dotenv/config'
import type { AppConfig } from './config.js'
import { loadConfig } from './config.js'
import { GitLabClient } from './gitlab/client.js'
import { createOpenClawNotifier, type NotificationSender } from './notifications/notifier.js'
import { createDrizzleRepositories } from './store/drizzle.js'
import { createMysqlDb } from './store/mysql.js'
import type { ReviewRepositories } from './store/taskRepo.js'

export interface AppServices {
  config: AppConfig
  repositories: ReviewRepositories
  client: GitLabClient
  notify: NotificationSender
  close(): Promise<void>
}

export async function createAppServices(env: Record<string, string | undefined> = process.env): Promise<AppServices> {
  const config = loadConfig(env)
  const { pool, db } = await createMysqlDb(config.databaseUrl)

  return {
    config,
    repositories: createDrizzleRepositories(db),
    client: new GitLabClient(config.gitlabBaseUrl, config.gitlabToken),
    notify: createOpenClawNotifier(),
    async close() {
      await pool.end()
    },
  }
}
