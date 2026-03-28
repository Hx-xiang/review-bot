import { describe, expect, it, vi } from 'vitest'
import { buildDeepReviewContext, READ_ONLY_COMMANDS } from '../src/deep-review/context.js'

describe('buildDeepReviewContext', () => {
  it('builds deep review context from a snapshot and MR changes', async () => {
    const task = {
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/42',
      projectPath: 'group/repo',
      mrIid: 42,
      sourceBranch: 'feature/foo',
      targetBranch: 'main',
      baseSha: 'base123',
      headSha: 'head123',
      mergeBaseSha: 'merge123',
    }
    const gitlab = {
      getMergeRequestSummary: vi.fn().mockResolvedValue({
        mergeRequest: {
          iid: 42,
          title: 'Improve deep review',
          state: 'opened',
          author: { name: 'Alice', username: 'alice' },
          sha: 'head123',
          source_branch: 'feature/foo',
          target_branch: 'main',
          web_url: 'https://gitlab.example.com/group/repo/-/merge_requests/42',
        },
        diffRefs: {
          base_sha: 'base123',
          start_sha: 'merge123',
          head_sha: 'head123',
        },
        changes: [
          {
            old_path: 'src/foo.ts',
            new_path: 'src/foo.ts',
            diff: '@@ -1 +1 @@\n-old\n+new\n',
            new_file: false,
            deleted_file: false,
            renamed_file: false,
          },
          {
            old_path: 'docs/README-old.md',
            new_path: 'docs/README.md',
            diff: '@@ -1 +1 @@\n-old\n+new\n',
            new_file: false,
            deleted_file: false,
            renamed_file: true,
          },
        ],
      }),
    }

    const context = await buildDeepReviewContext(task, '/tmp/deep-review-task-1', gitlab as never)

    expect(gitlab.getMergeRequestSummary).toHaveBeenCalledWith('group/repo', 42)
    expect(context).toEqual({
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/42',
      mrTitle: 'Improve deep review',
      projectPath: 'group/repo',
      mrIid: 42,
      sourceBranch: 'feature/foo',
      targetBranch: 'main',
      baseSha: 'base123',
      headSha: 'head123',
      mergeBaseSha: 'merge123',
      workspacePath: '/tmp/deep-review-task-1',
      changedFiles: ['src/foo.ts', 'docs/README.md'],
      allowedCommands: READ_ONLY_COMMANDS,
    })
  })
})
