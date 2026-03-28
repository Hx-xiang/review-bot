import { describe, expect, it } from 'vitest'
import { buildDeepReviewContext, READ_ONLY_COMMANDS } from '../src/deep-review/context.js'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execFile } from 'node:child_process'

async function execGit(args: string[], cwd: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    execFile('git', args, { cwd }, (error) => {
      if (error) {
        reject(error)
        return
      }
      resolve()
    })
  })
}

describe('buildDeepReviewContext', () => {
  it('builds deep review context from a snapshot and workspace diff', async () => {
    const workspacePath = await mkdtemp(path.join(os.tmpdir(), 'deep-review-context-'))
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

    try {
      await execGit(['init'], workspacePath)
      await execGit(['config', 'user.name', 'Test User'], workspacePath)
      await execGit(['config', 'user.email', 'test@example.com'], workspacePath)

      await mkdir(path.join(workspacePath, 'src'), { recursive: true })
      await mkdir(path.join(workspacePath, 'docs'), { recursive: true })
      await writeFile(path.join(workspacePath, 'src/foo.ts'), 'old\n')
      await writeFile(path.join(workspacePath, 'docs/README.md'), 'before\n')
      await execGit(['add', '.'], workspacePath)
      await execGit(['commit', '-m', 'base'], workspacePath)
      const mergeBaseSha = await new Promise<string>((resolve, reject) => {
        execFile('git', ['rev-parse', 'HEAD'], { cwd: workspacePath }, (error, stdout) => {
          if (error) {
            reject(error)
            return
          }
          resolve(stdout.trim())
        })
      })

      await writeFile(path.join(workspacePath, 'src/foo.ts'), 'new\n')
      await writeFile(path.join(workspacePath, 'docs/README.md'), 'after\n')
      await execGit(['add', '.'], workspacePath)
      await execGit(['commit', '-m', 'head'], workspacePath)
      const headSha = await new Promise<string>((resolve, reject) => {
        execFile('git', ['rev-parse', 'HEAD'], { cwd: workspacePath }, (error, stdout) => {
          if (error) {
            reject(error)
            return
          }
          resolve(stdout.trim())
        })
      })

      const context = await buildDeepReviewContext({
        ...task,
        headSha,
        mergeBaseSha,
      }, workspacePath)

      expect(context).toEqual({
        mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/42',
        projectPath: 'group/repo',
        mrIid: 42,
        sourceBranch: 'feature/foo',
        targetBranch: 'main',
        baseSha: 'base123',
        headSha,
        mergeBaseSha,
        workspacePath,
        changedFiles: ['docs/README.md', 'src/foo.ts'],
        allowedCommands: READ_ONLY_COMMANDS,
      })
    } finally {
      await rm(workspacePath, { recursive: true, force: true })
    }
  })
})
