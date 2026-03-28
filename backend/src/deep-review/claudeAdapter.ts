import { spawn } from 'node:child_process'
import { validateDeepReviewResult } from './schema.js'
import {
  DeepReviewError,
  type ClaudeCodeAdapter,
  type ClaudeCodeCommandResult,
  type DeepReviewContext,
} from './types.js'

export { DeepReviewError } from './types.js'

function buildPrompt(context: DeepReviewContext): string {
  return [
    'You are performing a deep repository review.',
    'Constraints:',
    '- Use only read-only commands.',
    '- Do not modify files.',
    '- Return JSON only.',
    '',
    `MR: ${context.mrUrl}`,
    `Title: ${context.mrTitle}`,
    `Project: ${context.projectPath}`,
    `Base SHA: ${context.baseSha}`,
    `Head SHA: ${context.headSha}`,
    `Merge Base SHA: ${context.mergeBaseSha}`,
    `Changed Files: ${context.changedFiles.join(', ') || '(none)'}`,
    `Allowed Commands: ${context.allowedCommands.join(', ')}`,
  ].join('\n')
}

async function defaultRunCommand(input: {
  cwd: string
  prompt: string
  timeoutMs: number
}): Promise<ClaudeCodeCommandResult> {
  return await new Promise<ClaudeCodeCommandResult>((resolve, reject) => {
    const proc = spawn('claude', ['-p', input.prompt], {
      cwd: input.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    })

    let stdout = ''
    let stderr = ''

    const timeout = setTimeout(() => {
      proc.kill('SIGTERM')
      reject(new DeepReviewError('claude_timeout', `Claude Code timed out after ${input.timeoutMs}ms`))
    }, input.timeoutMs)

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
      resolve({
        exitCode: code ?? 1,
        stdout,
        stderr,
      })
    })
  })
}

export function createClaudeCodeAdapter(options?: {
  timeoutMs?: number
  runCommand?: (input: {
    cwd: string
    prompt: string
    timeoutMs: number
  }) => Promise<ClaudeCodeCommandResult>
}): ClaudeCodeAdapter {
  const runCommand = options?.runCommand ?? defaultRunCommand
  const timeoutMs = options?.timeoutMs ?? 10 * 60_000

  return {
    async run(context) {
      let result: ClaudeCodeCommandResult
      try {
        result = await runCommand({
          cwd: context.workspacePath,
          prompt: buildPrompt(context),
          timeoutMs,
        })
      } catch (error) {
        if (error instanceof DeepReviewError) {
          throw error
        }

        throw new DeepReviewError('claude_execute_failed', error instanceof Error ? error.message : String(error))
      }

      if (result.exitCode !== 0) {
        throw new DeepReviewError(
          'claude_exit_nonzero',
          `Claude Code exited with code ${result.exitCode}${result.stderr ? `: ${result.stderr.trim()}` : ''}`,
        )
      }

      let parsed: unknown
      try {
        parsed = JSON.parse(result.stdout)
      } catch (error) {
        throw new DeepReviewError(
          'claude_invalid_json',
          error instanceof Error ? error.message : 'Invalid JSON output from Claude Code',
        )
      }

      return validateDeepReviewResult(parsed)
    },
  }
}
