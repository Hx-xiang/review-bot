import { createAppServices } from './bootstrap.js'
import { parseReviewCommand } from './intake/command.js'
import { createMessageIntakeService } from './intake/messageService.js'
import { startDingTalkStream } from './dingtalk/stream.js'
import type { GitLabClient } from './gitlab/client.js'
import { startServer } from './server.js'
import { startWorkerRunner } from './worker-runner.js'

const services = await createAppServices(process.env)
const directIntakeService = createMessageIntakeService({
  repositories: services.repositories,
  client: services.client,
  config: services.config,
  parse: parseReviewCommand,
})

startWorkerRunner({
  repo: services.repositories.taskRepo,
  client: services.client as unknown as GitLabClient,
  config: services.config,
  sendReply: services.notify,
}).catch((error) => {
  console.error(error)
  process.exit(1)
})

startDingTalkStream({
  config: services.config,
  submit: (input) => directIntakeService.submit(input),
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
