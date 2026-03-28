import fs from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import type {
  DeepReviewWorkspaceHandle,
  DeepReviewWorkspaceInput,
  DeepReviewWorkspaceOptions,
  DeepReviewWorkspaceRunner,
} from './types.js'

function sanitizeSegment(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return cleaned.length > 0 ? cleaned.slice(0, 32) : 'task'
}

async function defaultRunGit(args: string[], cwd?: string, timeoutMs = 0): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const proc = spawn('git', args, {
      cwd,
      stdio: 'pipe',
      shell: false,
    })

    let stderr = ''
    let timeout: ReturnType<typeof setTimeout> | undefined

    if (timeoutMs > 0) {
      timeout = setTimeout(() => {
        proc.kill('SIGTERM')
        reject(new Error(`git ${args.join(' ')} timed out after ${timeoutMs}ms`))
      }, timeoutMs)
    }

    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })

    proc.on('error', (error) => {
      if (timeout) clearTimeout(timeout)
      reject(error)
    })

    proc.on('close', (code) => {
      if (timeout) clearTimeout(timeout)
      if (code === 0) {
        resolve()
        return
      }
      reject(new Error(`git ${args.join(' ')} failed with exit code ${code ?? 'unknown'}${stderr ? `: ${stderr.trim()}` : ''}`))
    })
  })
}

export function createDeepReviewWorkspace(options: DeepReviewWorkspaceOptions): DeepReviewWorkspaceRunner {
  const runGit = options.runGit ?? defaultRunGit
  const timeoutMs = options.timeoutMs ?? 0

  return {
    async prepare(input: DeepReviewWorkspaceInput): Promise<DeepReviewWorkspaceHandle> {
      await fs.mkdir(options.rootDir, { recursive: true })
      const workRoot = await fs.mkdtemp(path.join(options.rootDir, `${sanitizeSegment(input.taskId)}-`))
      const workspacePath = path.join(workRoot, 'repo')

      try {
        await runGit(['clone', '--no-checkout', input.repoUrl, workspacePath], undefined, timeoutMs)
        await runGit(['fetch', '--no-tags', 'origin', input.sourceBranch, input.targetBranch], workspacePath, timeoutMs)
        await runGit(['checkout', '--detach', input.headSha], workspacePath, timeoutMs)
      } catch (error) {
        await fs.rm(workRoot, { recursive: true, force: true })
        throw error
      }

      return {
        path: workspacePath,
        cleanup: async () => {
          await fs.rm(workRoot, { recursive: true, force: true })
        },
      }
    },
  }
}
