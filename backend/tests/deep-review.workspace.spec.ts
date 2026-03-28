import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDeepReviewWorkspace } from '../src/deep-review/workspace.js'

describe('createDeepReviewWorkspace', () => {
  const rootDirs: string[] = []

  afterEach(() => {
    for (const rootDir of rootDirs.splice(0)) {
      fs.rmSync(rootDir, { recursive: true, force: true })
    }
  })

  it('clones, fetches, checks out a detached head, and cleans up the workspace', async () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deep-review-workspace-'))
    rootDirs.push(rootDir)

    const commands: Array<{ args: string[]; cwd?: string }> = []
    const workspace = createDeepReviewWorkspace({
      rootDir,
      runGit: vi.fn(async (args: string[], cwd?: string) => {
        commands.push({ args, cwd })
      }),
    })

    const handle = await workspace.prepare({
      taskId: 'task-1',
      repoUrl: 'git@example.com:group/repo.git',
      sourceBranch: 'feature/foo',
      targetBranch: 'main',
      headSha: 'abc123',
    })

    expect(handle.path.startsWith(rootDir)).toBe(true)
    expect(commands).toEqual([
      {
        args: ['clone', '--no-checkout', 'git@example.com:group/repo.git', handle.path],
        cwd: undefined,
      },
      {
        args: ['fetch', '--no-tags', 'origin', 'feature/foo', 'main'],
        cwd: handle.path,
      },
      {
        args: ['checkout', '--detach', 'abc123'],
        cwd: handle.path,
      },
    ])

    await handle.cleanup()
    expect(fs.existsSync(handle.path)).toBe(false)
  })
})
