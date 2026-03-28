import { spawn } from 'node:child_process'
import type { DeepReviewContext, DeepReviewTaskSnapshot } from './types.js'
import { READ_ONLY_COMMANDS } from './types.js'

export { READ_ONLY_COMMANDS } from './types.js'

const DEFAULT_GIT_DIFF_TIMEOUT_MS = 30_000

async function listChangedFiles(
  workspacePath: string,
  mergeBaseSha: string,
  headSha: string,
  timeoutMs = DEFAULT_GIT_DIFF_TIMEOUT_MS,
): Promise<string[]> {
  return await new Promise<string[]>((resolve, reject) => {
    const proc = spawn('git', ['diff', '--name-only', `${mergeBaseSha}...${headSha}`], {
      cwd: workspacePath,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    })

    let stdout = ''
    let stderr = ''
    const timeout = setTimeout(() => {
      proc.kill('SIGTERM')
      reject(new Error(`git diff --name-only timed out after ${timeoutMs}ms`))
    }, timeoutMs)

    proc.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()
    })

    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })

    proc.on('error', (error) => {
      clearTimeout(timeout)
      reject(error)
    })

    proc.on('close', (code) => {
      clearTimeout(timeout)
      if (code !== 0) {
        reject(new Error(`git diff --name-only failed with exit code ${code ?? 'unknown'}${stderr ? `: ${stderr.trim()}` : ''}`))
        return
      }

      resolve(
        Array.from(new Set(
          stdout
            .split('\n')
            .map((line) => line.trim())
            .filter(Boolean),
        )),
      )
    })
  })
}

export async function buildDeepReviewContext(
  task: DeepReviewTaskSnapshot,
  workspacePath: string,
): Promise<DeepReviewContext> {
  const changedFiles = await listChangedFiles(workspacePath, task.mergeBaseSha, task.headSha)

  return {
    ...task,
    workspacePath,
    changedFiles,
    allowedCommands: [...READ_ONLY_COMMANDS],
  }
}
