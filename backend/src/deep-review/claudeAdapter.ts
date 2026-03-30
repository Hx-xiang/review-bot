import { spawn } from 'node:child_process'
import { validateDeepReviewResult } from './schema.js'
import {
  DeepReviewError,
  type ClaudeCodeAdapter,
  type ClaudeCodeCommandResult,
  type DeepReviewContext,
} from './types.js'

export { DeepReviewError } from './types.js'

const MAX_EMPTY_STDOUT_ATTEMPTS = 2

interface ClaudeJsonEnvelope {
  type?: unknown
  subtype?: unknown
  is_error?: unknown
  result?: unknown
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function buildClaudeCommandArgs(prompt: string): string[] {
  return ['-p', '--output-format', 'json', prompt]
}

function unwrapJsonCodeFence(raw: string): string {
  const trimmed = raw.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i)
  return fenced ? fenced[1].trim() : trimmed
}

function unwrapClaudeEnvelope(raw: string): string {
  const normalized = unwrapJsonCodeFence(raw)
  if (!normalized) {
    return normalized
  }

  try {
    const parsed = JSON.parse(normalized) as ClaudeJsonEnvelope
    if (!isRecord(parsed) || !Object.prototype.hasOwnProperty.call(parsed, 'result')) {
      return normalized
    }

    if (typeof parsed.result === 'string') {
      return unwrapJsonCodeFence(parsed.result)
    }

    if (parsed.result === undefined) {
      return ''
    }

    return JSON.stringify(parsed.result)
  } catch {
    return normalized
  }
}

function summarizeCommandOutput(value: string, limit = 200): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  if (!normalized) return '(empty)'
  return normalized.length <= limit ? normalized : `${normalized.slice(0, limit)}...`
}

function sanitizeNodeOptions(value: string | undefined): string | undefined {
  if (!value) return value

  const tokens = value
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean)
    .filter((token) => !token.startsWith('--inspect'))

  return tokens.length > 0 ? tokens.join(' ') : undefined
}

export function buildClaudeCommandEnv(
  env: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const nextEnv: NodeJS.ProcessEnv = { ...env }
  const sanitizedNodeOptions = sanitizeNodeOptions(env.NODE_OPTIONS)

  if (sanitizedNodeOptions) {
    nextEnv.NODE_OPTIONS = sanitizedNodeOptions
  } else {
    delete nextEnv.NODE_OPTIONS
  }

  delete nextEnv.VSCODE_INSPECTOR_OPTIONS

  return nextEnv
}

function buildPrompt(context: DeepReviewContext): string {
  return [
    'You are performing a deep repository review.',
    'Constraints:',
    '- Use only read-only commands.',
    '- Do not modify files.',
    '- Return JSON only.',
    '- All user-facing review content must be written in Simplified Chinese.',
    '- This Chinese-only requirement applies to summary, findings.title, findings.evidence, findings.suggestion, and followUp.',
    '- The JSON must exactly match this schema:',
    '{',
    '  "summary": string,',
    '  "riskLevel": "low" | "medium" | "high",',
    '  "overallConfidence": "low" | "medium" | "high",',
    '  "findings": [',
    '    {',
    '      "severity": "low" | "medium" | "high",',
    '      "category": "correctness" | "regression" | "security" | "data_consistency" | "missing_test",',
    '      "title": string,',
    '      "filePath": string (optional),',
    '      "line": number (optional, positive integer),',
    '      "evidence": string,',
    '      "suggestion": string',
    '    }',
    '  ],',
    '  "followUp": string (optional)',
    '}',
    '- findings must contain at most 5 items.',
    '- Do not use any other severity labels such as critical, moderate, info, or none.',
    '',
    `MR: ${context.mrUrl}`,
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
    const proc = spawn('claude', buildClaudeCommandArgs(input.prompt), {
      cwd: input.cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      env: buildClaudeCommandEnv(),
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
      let result: ClaudeCodeCommandResult | undefined
      for (let attempt = 1; attempt <= MAX_EMPTY_STDOUT_ATTEMPTS; attempt += 1) {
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

        if (result.stdout.trim() !== '' || attempt === MAX_EMPTY_STDOUT_ATTEMPTS) {
          break
        }

        console.warn('[deep-review] retrying claude command after blank stdout', {
          mrUrl: context.mrUrl,
          projectPath: context.projectPath,
          attempt,
          stdoutLength: result.stdout.length,
          stderrLength: result.stderr.length,
        })
      }

      if (!result) {
        throw new DeepReviewError('claude_execute_failed', 'Claude Code did not return a command result')
      }

      if (result.exitCode !== 0) {
        throw new DeepReviewError(
          'claude_exit_nonzero',
          [
            `Claude Code exited with code ${result.exitCode}${result.stderr ? `: ${result.stderr.trim()}` : ''}`,
            `stdoutLength=${result.stdout.length}`,
            `stderrLength=${result.stderr.length}`,
            `stdoutPreview=${summarizeCommandOutput(result.stdout)}`,
            `stderrPreview=${summarizeCommandOutput(result.stderr)}`,
          ].join('; '),
        )
      }

      let parsed: unknown
      const normalizedStdout = unwrapClaudeEnvelope(result.stdout)
      if (!normalizedStdout) {
        throw new DeepReviewError(
          'claude_empty_output',
          [
            'Claude Code returned empty stdout',
            `stdoutLength=${result.stdout.length}`,
            `stderrLength=${result.stderr.length}`,
            `stdoutPreview=${summarizeCommandOutput(result.stdout)}`,
            `stderrPreview=${summarizeCommandOutput(result.stderr)}`,
          ].join('; '),
        )
      }

      try {
        parsed = JSON.parse(normalizedStdout)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid JSON output from Claude Code'
        throw new DeepReviewError(
          'claude_invalid_json',
          [
            message,
            `stdoutLength=${result.stdout.length}`,
            `stderrLength=${result.stderr.length}`,
            `stdoutPreview=${summarizeCommandOutput(result.stdout)}`,
            `stderrPreview=${summarizeCommandOutput(result.stderr)}`,
          ].join('; '),
        )
      }

      try {
        return validateDeepReviewResult(parsed)
      } catch (error) {
        if (error instanceof DeepReviewError && error.code === 'claude_schema_invalid') {
          throw new DeepReviewError(
            error.code,
            [
              error.message,
              `stdoutLength=${result.stdout.length}`,
              `stderrLength=${result.stderr.length}`,
              `stdoutPreview=${summarizeCommandOutput(result.stdout)}`,
              `stderrPreview=${summarizeCommandOutput(result.stderr)}`,
            ].join('; '),
          )
        }

        throw error
      }
    },
  }
}
