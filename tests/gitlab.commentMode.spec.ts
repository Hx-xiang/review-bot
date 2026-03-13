import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runReview } from '../src/review/worker.js'
import type { GitLabClient } from '../src/gitlab/client.js'
import type { CheckResult } from '../src/review/runChecks.js'

const mockMR = {
  iid: 1,
  title: 'Test MR',
  state: 'opened',
  author: { name: 'Alice', username: 'alice' },
  sha: 'abc123',
  source_branch: 'feature',
  target_branch: 'main',
  web_url: 'https://gitlab.example.com/mr/1',
}

const mockChanges = [
  {
    old_path: 'src/foo.ts',
    new_path: 'src/foo.ts',
    diff: '@@ -1 +1 @@\n-old\n+new',
    new_file: false,
    deleted_file: false,
    renamed_file: false,
  },
]

const mockAIResult = {
  summary: 'Looks good overall',
  blocking_findings: [{ file: 'src/foo.ts', message: 'Unused variable', severity: 'warning' }],
  suggestions: [{ file: 'src/foo.ts', message: 'Consider adding a comment' }],
}

const checksOverride: CheckResult = {
  lint: 'pass',
  typecheck: 'pass',
  unit: 'skip',
  output: '',
}

function makeClient(overrides?: Partial<GitLabClient>): GitLabClient {
  return {
    getMergeRequest: vi.fn().mockResolvedValue(mockMR),
    getMergeRequestChanges: vi.fn().mockResolvedValue(mockChanges),
    postMergeRequestNote: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as GitLabClient
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        choices: [{ message: { content: JSON.stringify(mockAIResult) } }],
      }),
    }),
  )
})

describe('GitLab comment mode', () => {
  it('GITLAB_COMMENT_MODE=off → postMergeRequestNote is NOT called', async () => {
    const client = makeClient()

    await runReview(client, 'group/project', 1, '', { openrouterApiKey: 'key' }, checksOverride, 'off')

    expect(client.postMergeRequestNote).not.toHaveBeenCalled()
  })

  it('GITLAB_COMMENT_MODE=on → postMergeRequestNote is called with summary in body', async () => {
    const client = makeClient()

    await runReview(client, 'group/project', 1, '', { openrouterApiKey: 'key' }, checksOverride, 'on')

    expect(client.postMergeRequestNote).toHaveBeenCalledOnce()
    const [, , body] = (client.postMergeRequestNote as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(body).toContain(mockAIResult.summary)
  })
})
