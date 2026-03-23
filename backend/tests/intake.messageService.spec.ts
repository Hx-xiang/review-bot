import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMessageIntakeService } from '../src/intake/messageService.js'
import { createMemoryRepositories } from '../src/store/memory.js'
import type { AppConfig } from '../src/config.js'
import type { ParsedCommand } from '../src/dingtalk/parseCommand.js'

const config: AppConfig = {
  gitlabBaseUrl: 'https://git-web.shulex-tech.com',
  gitlabToken: 'token',
  directDingtalkAppKey: undefined,
  directDingtalkAppSecret: undefined,
  directDingtalkStreamEnabled: false,
  dingtalkWebhookToken: '',
  gitlabCommentMode: 'off',
  port: 17001,
  openrouterApiKey: 'test-key',
  openrouterModel: 'anthropic/claude-opus-4.6',
  databaseUrl: 'mysql://user:pass@127.0.0.1:3306/review_bot',
}

function makeClient() {
  return {
    getMergeRequest: vi.fn().mockResolvedValue({ sha: 'abc123' }),
    getMergeRequestChanges: vi.fn(),
    postMergeRequestNote: vi.fn(),
  }
}

describe('message intake service', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns a fixed ack and records the inbound message id when review is accepted', async () => {
    const repositories = createMemoryRepositories()
    const client = makeClient()
    const service = createMessageIntakeService({
      repositories,
      client: client as never,
      config,
      parse: vi.fn().mockReturnValue({
        action: 'review',
        mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      } satisfies ParsedCommand),
    })

    const result = await service.submit({
      text: 'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      messageId: 'msg-001',
    })

    expect(result).toEqual({
      duplicate: false,
      replyText: '已收到，正在处理，请稍候。',
      taskId: expect.any(String),
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    })
    await expect(repositories.messageReceiptRepo.getByMessageId('msg-001')).resolves.toEqual(
      expect.objectContaining({
        messageId: 'msg-001',
        taskId: result.taskId,
        replyText: '已收到，正在处理，请稍候。',
      }),
    )
  })

  it('deduplicates the same inbound message id without creating a second task', async () => {
    const repositories = createMemoryRepositories()
    const client = makeClient()
    const parse = vi.fn().mockReturnValue({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
    } satisfies ParsedCommand)

    const service = createMessageIntakeService({
      repositories,
      client: client as never,
      config,
      parse,
    })

    const first = await service.submit({
      text: 'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      messageId: 'msg-dup',
    })
    const second = await service.submit({
      text: 'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      messageId: 'msg-dup',
    })

    expect(second).toEqual({
      duplicate: true,
      replyText: first.replyText,
      taskId: first.taskId,
      mrUrl: first.mrUrl,
    })
    expect(parse).toHaveBeenCalledTimes(1)
    await expect(repositories.taskRepo.listTasks()).resolves.toHaveLength(1)
  })

  it('returns help text and records the reply for invalid commands', async () => {
    const repositories = createMemoryRepositories()
    const service = createMessageIntakeService({
      repositories,
      client: makeClient() as never,
      config,
      parse: vi.fn().mockImplementation(() => {
        throw new Error('unsupported command')
      }),
    })

    const result = await service.submit({
      text: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1',
      messageId: 'msg-help',
    })

    expect(result).toEqual({
      duplicate: false,
      replyText: '我没有识别到可 review 的 GitLab MR 链接。\n目前仅支持配置中心里登记的 GitLab 域名。',
    })
    await expect(repositories.messageReceiptRepo.getByMessageId('msg-help')).resolves.toEqual(
      expect.objectContaining({
        replyText: '我没有识别到可 review 的 GitLab MR 链接。\n目前仅支持配置中心里登记的 GitLab 域名。',
      }),
    )
  })
})
