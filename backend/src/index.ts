import { createAppServices } from './bootstrap.js'
import { startServer } from './server.js'
import { startWorkerRunner } from './worker-runner.js'

const services = await createAppServices(process.env)

startWorkerRunner({
  repo: services.repositories.taskRepo,
  client: services.client,
  config: services.config,
  sendReply: services.notify,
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
