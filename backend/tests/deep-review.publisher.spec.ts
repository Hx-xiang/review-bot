import { describe, expect, it, vi } from 'vitest'
import { createDeepReviewPublisher } from '../src/deep-review/publisher.js'

const task = {
  id: 'task-1',
  taskType: 'deep_review',
  mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/1',
  projectPath: 'group/repo',
  mrIid: 1,
  senderContext: { conversationId: 'conv-1', staffId: 'staff-1' },
} as const

const result = {
  summary: '发现一个高风险问题',
  riskLevel: 'high',
  overallConfidence: 'high',
  findings: [
    {
      severity: 'high',
      category: 'correctness',
      title: '空值判断缺失',
      filePath: 'src/foo.ts',
      line: 12,
      evidence: '对象可能为空。',
      suggestion: '补空值判断。',
    },
    {
      severity: 'medium',
      category: 'missing_test',
      title: '缺少回归测试',
      evidence: '没有覆盖失败路径。',
      suggestion: '增加单测。',
    },
    {
      severity: 'low',
      category: 'regression',
      title: '文案回退风险',
      evidence: '旧字段被删除。',
      suggestion: '补兼容逻辑。',
    },
    {
      severity: 'low',
      category: 'security',
      title: '日志字段未脱敏',
      evidence: '敏感标识直接输出。',
      suggestion: '脱敏后再打印。',
    },
  ],
} as const

describe('createDeepReviewPublisher', () => {
  it('publishes a GitLab overview and a truncated DingTalk summary', async () => {
    const gitlab = {
      postMergeRequestNote: vi.fn().mockResolvedValue(undefined),
    }
    const notify = vi.fn().mockResolvedValue(undefined)
    const publisher = createDeepReviewPublisher({
      gitlab: gitlab as never,
      notify,
    })

    const publishResult = await publisher.publish({ task: task as never, reviewResult: result })

    expect(publishResult).toEqual({ ok: true, status: 'success', errors: [] })
    expect(gitlab.postMergeRequestNote).toHaveBeenCalledWith(
      'group/repo',
      1,
      expect.stringContaining('Deep Review'),
    )
    expect(notify).toHaveBeenCalledWith(
      expect.stringContaining('✅ Deep Review 完成 (task: task-1)'),
      task.senderContext,
    )
    expect(notify.mock.calls[0][0]).toContain('问题: 4 条')
    expect(notify.mock.calls[0][0]).not.toContain('日志字段未脱敏')
  })

  it('returns partial when one publish channel fails', async () => {
    const publisher = createDeepReviewPublisher({
      gitlab: {
        postMergeRequestNote: vi.fn().mockRejectedValue(new Error('gitlab down')),
      } as never,
      notify: vi.fn().mockResolvedValue(undefined),
    })

    await expect(publisher.publish({ task: task as never, reviewResult: result })).resolves.toEqual({
      ok: false,
      status: 'partial',
      errors: ['gitlab:gitlab down'],
    })
  })

  it('returns partial when notify throws', async () => {
    const publisher = createDeepReviewPublisher({
      gitlab: {
        postMergeRequestNote: vi.fn().mockResolvedValue(undefined),
      } as never,
      notify: vi.fn().mockRejectedValue(new Error('dingtalk down')),
    })

    await expect(publisher.publish({ task: task as never, reviewResult: result })).resolves.toEqual({
      ok: false,
      status: 'partial',
      errors: ['notify:dingtalk down'],
    })
  })
})
