import { describe, expect, it, vi } from 'vitest'
import {
  buildClaudeCommandEnv,
  buildClaudeCommandArgs,
  createClaudeCodeAdapter,
  DeepReviewError,
} from '../src/deep-review/claudeAdapter.js'

const baseContext = {
  mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/1',
  mrTitle: 'Test deep review',
  projectPath: 'group/repo',
  mrIid: 1,
  sourceBranch: 'feature/foo',
  targetBranch: 'main',
  baseSha: 'base123',
  headSha: 'head123',
  mergeBaseSha: 'merge123',
  workspacePath: '/tmp/deep-review-1',
  changedFiles: ['src/foo.ts'],
  allowedCommands: ['git diff --stat'],
} as const

describe('createClaudeCodeAdapter', () => {
  it('removes debugger flags from claude child process environment', () => {
    const env = buildClaudeCommandEnv({
      NODE_OPTIONS: '--inspect --trace-warnings',
      VSCODE_INSPECTOR_OPTIONS: '{"inspectorIpc":"/tmp/node-cdp.sock"}',
      PATH: '/usr/bin',
    })

    expect(env.NODE_OPTIONS).toBe('--trace-warnings')
    expect(env.VSCODE_INSPECTOR_OPTIONS).toBeUndefined()
    expect(env.PATH).toBe('/usr/bin')
  })

  it('builds claude cli args for structured json output', () => {
    expect(buildClaudeCommandArgs('review prompt')).toEqual([
      '-p',
      '--output-format',
      'json',
      'review prompt',
    ])
  })

  it('accepts valid JSON output', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockResolvedValue({
        exitCode: 0,
        stdout: JSON.stringify({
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
              evidence: '这里直接访问了可能为 null 的对象属性。',
              suggestion: '先校验对象是否存在，再继续读取字段。',
            },
          ],
        }),
        stderr: '',
      }),
    })

    await expect(adapter.run(baseContext)).resolves.toEqual(expect.objectContaining({
      riskLevel: 'high',
      overallConfidence: 'high',
      findings: [
        expect.objectContaining({
          title: '空值判断缺失',
        }),
      ],
    }))
  })

  it('accepts json wrapped in markdown code fences', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockResolvedValue({
        exitCode: 0,
        stdout: [
          '```json',
          JSON.stringify({
            summary: '发现一个高风险问题',
            riskLevel: 'high',
            overallConfidence: 'high',
            findings: [],
          }, null, 2),
          '```',
        ].join('\n'),
        stderr: '',
      }),
    })

    await expect(adapter.run(baseContext)).resolves.toEqual(expect.objectContaining({
      summary: '发现一个高风险问题',
      riskLevel: 'high',
    }))
  })

  it('accepts claude sdk json envelope output', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockResolvedValue({
        exitCode: 0,
        stdout: JSON.stringify({
          type: 'result',
          subtype: 'success',
          is_error: false,
          result: JSON.stringify({
            summary: '通过 sdk envelope 返回',
            riskLevel: 'low',
            overallConfidence: 'medium',
            findings: [],
          }),
        }),
        stderr: '',
      }),
    })

    await expect(adapter.run(baseContext)).resolves.toEqual(expect.objectContaining({
      summary: '通过 sdk envelope 返回',
      riskLevel: 'low',
    }))
  })

  it('normalizes common severity aliases from claude output', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockResolvedValue({
        exitCode: 0,
        stdout: JSON.stringify({
          summary: '发现一个中风险问题',
          riskLevel: 'Moderate',
          overallConfidence: 'HIGH',
          findings: [
            {
              severity: 'critical',
              category: 'correctness',
              title: '空值判断缺失',
              evidence: '这里直接访问了可能为 null 的对象属性。',
              suggestion: '先校验对象是否存在，再继续读取字段。',
            },
          ],
        }),
        stderr: '',
      }),
    })

    await expect(adapter.run(baseContext)).resolves.toEqual(expect.objectContaining({
      riskLevel: 'medium',
      overallConfidence: 'high',
      findings: [
        expect.objectContaining({
          severity: 'high',
        }),
      ],
    }))
  })

  it('maps invalid json output to claude_invalid_json', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockResolvedValue({
        exitCode: 0,
        stdout: 'not json',
        stderr: '',
      }),
    })

    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_invalid_json',
    })
  })

  it('maps blank stdout to claude_empty_output', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockResolvedValue({
        exitCode: 0,
        stdout: '\n',
        stderr: '',
      }),
    })

    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_empty_output',
      message: expect.stringContaining('stdoutLength=1'),
    })
  })

  it('retries once when claude returns blank stdout', async () => {
    const runCommand = vi
      .fn()
      .mockResolvedValueOnce({
        exitCode: 0,
        stdout: '\n',
        stderr: '',
      })
      .mockResolvedValueOnce({
        exitCode: 0,
        stdout: JSON.stringify({
          summary: '重试后成功',
          riskLevel: 'low',
          overallConfidence: 'medium',
          findings: [],
        }),
        stderr: '',
      })

    const adapter = createClaudeCodeAdapter({ runCommand })

    await expect(adapter.run(baseContext)).resolves.toEqual(expect.objectContaining({
      summary: '重试后成功',
      riskLevel: 'low',
    }))
    expect(runCommand).toHaveBeenCalledTimes(2)
  })

  it('includes stdout diagnostics when json output is truncated', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockResolvedValue({
        exitCode: 0,
        stdout: '{"summary":"cut off"',
        stderr: '',
      }),
    })

    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_invalid_json',
      message: expect.stringContaining('stdoutPreview'),
    })
  })

  it('maps schema violations to claude_schema_invalid', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockResolvedValue({
        exitCode: 0,
        stdout: JSON.stringify({
          summary: '缺少必须字段',
          findings: [],
        }),
        stderr: '',
      }),
    })

    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_schema_invalid',
    })
  })

  it('includes output diagnostics when schema validation fails', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockResolvedValue({
        exitCode: 0,
        stdout: JSON.stringify({
          summary: '存在风险',
          riskLevel: 'urgent',
          overallConfidence: 'high',
          findings: [],
        }),
        stderr: 'model used nonstandard label',
      }),
    })

    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_schema_invalid',
      message: expect.stringContaining('riskLevel must be low|medium|high, got: urgent'),
    })
    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_schema_invalid',
      message: expect.stringContaining('stdoutPreview'),
    })
    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_schema_invalid',
      message: expect.stringContaining('stderrPreview'),
    })
  })

  it('maps non-zero exit to claude_exit_nonzero', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockResolvedValue({
        exitCode: 1,
        stdout: 'panic: command blocked by sandbox',
        stderr: '',
      }),
    })

    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_exit_nonzero',
      message: expect.stringContaining('Claude Code exited with code 1'),
    })
    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_exit_nonzero',
      message: expect.stringContaining('stdoutPreview'),
    })
    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_exit_nonzero',
      message: expect.stringContaining('panic: command blocked by sandbox'),
    })
  })

  it('preserves explicit DeepReviewError failures like timeouts', async () => {
    const adapter = createClaudeCodeAdapter({
      runCommand: vi.fn().mockRejectedValue(new DeepReviewError('claude_timeout', 'timed out')),
    })

    await expect(adapter.run(baseContext)).rejects.toMatchObject({
      code: 'claude_timeout',
    })
  })

  it('includes explicit schema instructions in the claude prompt', async () => {
    const runCommand = vi.fn().mockResolvedValue({
      exitCode: 0,
      stdout: JSON.stringify({
        summary: '未发现高风险问题',
        riskLevel: 'low',
        overallConfidence: 'medium',
        findings: [],
      }),
      stderr: '',
    })
    const adapter = createClaudeCodeAdapter({ runCommand })

    await adapter.run(baseContext)

    expect(runCommand).toHaveBeenCalledWith(expect.objectContaining({
      prompt: expect.stringContaining('"riskLevel": "low" | "medium" | "high"'),
    }))
    expect(runCommand).toHaveBeenCalledWith(expect.objectContaining({
      prompt: expect.stringContaining('"severity": "low" | "medium" | "high"'),
    }))
    expect(runCommand).toHaveBeenCalledWith(expect.objectContaining({
      prompt: expect.stringContaining('Return JSON only.'),
    }))
    expect(runCommand).toHaveBeenCalledWith(expect.objectContaining({
      prompt: expect.stringContaining('All user-facing review content must be written in Simplified Chinese.'),
    }))
  })
})
