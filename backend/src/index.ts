import { createAppServices } from './bootstrap.js'
import { installProcessLogMirroring, resolveDefaultLogDir } from './logging/fileLogger.js'
import { parseReviewCommand } from './intake/command.js'
import { createMessageIntakeService } from './intake/messageService.js'
import { startDingTalkStream } from './dingtalk/stream.js'
import type { GitLabClient } from './gitlab/client.js'
import { startServer } from './server.js'
import { runQueuedTaskById, startWorkerRunner } from './worker-runner.js'

installProcessLogMirroring()
console.info('[logging] file persistence enabled', {
  logDir: resolveDefaultLogDir(),
})

const services = await createAppServices(process.env)
const directIntakeService = createMessageIntakeService({
  repositories: services.repositories,
  client: services.client,
  config: services.config,
  parse: parseReviewCommand,
})
const runTaskNow = async (taskId: string) => runQueuedTaskById({
  repo: services.repositories.taskRepo,
  client: services.client as unknown as GitLabClient,
  config: services.config,
  sendReply: services.notify,
  deepReviewNotify: services.notifyStrict,
}, taskId)

services.runTaskNow = runTaskNow

startWorkerRunner({
  repo: services.repositories.taskRepo,
  client: services.client as unknown as GitLabClient,
  config: services.config,
  sendReply: services.notify,
  deepReviewNotify: services.notifyStrict,
}).catch((error) => {
  console.error(error)
  process.exit(1)
})

startDingTalkStream({
  config: services.config,
  submit: async (input) => {
    const result = await directIntakeService.submit(input)
    if (!result.duplicate && result.taskId) {
      void runTaskNow(result.taskId).catch((error) => {
        console.error('[worker-runner] immediate trigger failed', {
          taskId: result.taskId,
          error: error instanceof Error ? error.message : String(error),
        })
      })
    }
    return result
  },
  notify: services.notify,
}).catch((error) => {
  console.error(error)
  process.exit(1)
})

startServer(services)
  .then(() => {
    console.log(`Review Bot running on port ${services.config.port}`)
  })
  .catch(async (error) => {
    console.error(error)
    await services.close()
    process.exit(1)
  })
