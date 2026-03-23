import { parseCommand } from './dingtalk/parseCommand.js'
import { createMessageIntakeService } from './intake/messageService.js'
import type { SenderContext, TaskRepo, ReviewRepositories } from './store/taskRepo.js'
import type { ConfigurableGitLabClient } from './gitlab/client.js'
import type { AppConfig } from './config.js'

export interface HandlerContext {
  repo: TaskRepo
  repositories: ReviewRepositories
  client: ConfigurableGitLabClient
  config: AppConfig
  sendReply: (text: string) => Promise<void>
  senderContext?: SenderContext
}

export interface HandleResult {
  replyText: string
  taskId?: string
  mrUrl?: string
}

export async function handleMessage(
  text: string,
  ctx: HandlerContext,
): Promise<HandleResult> {
  const service = createMessageIntakeService({
    repositories: {
      ...ctx.repositories,
      taskRepo: ctx.repo,
    },
    client: ctx.client,
    config: ctx.config,
    parse: parseCommand,
  })

  const result = await service.submit({
    text,
    senderContext: ctx.senderContext,
  })

  return {
    replyText: result.replyText,
    taskId: result.taskId,
    mrUrl: result.mrUrl,
  }
}
