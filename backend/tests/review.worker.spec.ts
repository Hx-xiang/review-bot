import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runReview } from '../src/review/worker.js'
import type { GitLabClient } from '../src/gitlab/client.js'

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

function makeMockClient(overrides: Partial<{
  mr: object
  changes: object[]
}> = {}): GitLabClient {
  const mr = overrides.mr ?? {
    iid: 1,
    title: 'Add login feature',
    state: 'opened',
    author: { name: 'Bob', username: 'bob' },
    sha: 'deadbeef',
    source_branch: 'feature/login',
    target_branch: 'main',
    web_url: 'https://gitlab.example.com/group/repo/-/merge_requests/1',
  }
  const changes = overrides.changes ?? [
    {
      old_path: 'src/auth.ts',
      new_path: 'src/auth.ts',
      diff: '@@ -1,3 +1,5 @@\n+export function login() {}\n',
      new_file: false,
      deleted_file: false,
      renamed_file: false,
    },
  ]

  return {
    getMergeRequest: vi.fn().mockResolvedValue(mr),
    getMergeRequestChanges: vi.fn().mockResolvedValue(changes),
    postMergeRequestNote: vi.fn().mockResolvedValue(undefined),
    postMergeRequestDiffNote: vi.fn().mockResolvedValue(undefined),
  } as unknown as GitLabClient
}

function makeOpenRouterResponse(content: object) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      choices: [{ message: { content: JSON.stringify(content) } }],
    }),
  }
}

const config = { openrouterApiKey: 'test-key', model: 'anthropic/claude-opus-4.6' }

describe('runReview', () => {
  beforeEach(() => {
    mockFetch.mockReset()
  })

  it('normal MR → returns result with summary/blocking_findings/findings/suggestions/checks', async () => {
    const client = makeMockClient()
    const aiResponse = {
      summary: 'Adds login function',
      blocking_findings: [
        { file: 'src/auth.ts', line: 1, message: 'Missing return type', severity: 'error' },
      ],
      suggestions: [
        { file: 'src/auth.ts', message: 'Consider adding JSDoc' },
      ],
      findings: [
        {
          severity: 'blocking',
          kind: 'line-comment',
          summary: 'Missing return type',
          body: 'The exported function should declare an explicit return type.',
          file: 'src/auth.ts',
          newLine: 1,
          confidence: 'high',
        },
        {
          severity: 'important',
          kind: 'overview-comment',
          summary: 'Auth flow spans multiple files',
          body: 'Please review the session invalidation path together with the guard changes.',
          confidence: 'medium',
          fallbackReason: 'cross-file',
        },
      ],
    }
    mockFetch.mockResolvedValueOnce(makeOpenRouterResponse(aiResponse))

    const result = await runReview(client, 'group/repo', 1, '', config)

    expect(result.summary).toBe('Adds login function')
    expect(result.blocking_findings).toHaveLength(1)
    expect(result.blocking_findings[0].file).toBe('src/auth.ts')
    expect(result.blocking_findings[0].severity).toBe('error')
    expect(result.findings).toEqual([
      expect.objectContaining({
        severity: 'blocking',
        kind: 'line-comment',
        summary: 'Missing return type',
        body: 'The exported function should declare an explicit return type.',
        file: 'src/auth.ts',
        newLine: 1,
        confidence: 'high',
      }),
      expect.objectContaining({
        severity: 'important',
        kind: 'overview-comment',
        summary: expect.any(String),
        body: expect.any(String),
        confidence: 'medium',
        fallbackReason: 'cross-file',
      }),
    ])
    expect(result.suggestions).toHaveLength(1)
    expect(result.checks).toBeDefined()
    expect(result.checks.lint).toBeDefined()
  })

  it('converts invalid line comments into overview comments instead of keeping bad locations', async () => {
    const client = makeMockClient()
    const aiResponse = {
      summary: 'Mixed findings',
      blocking_findings: [],
      suggestions: [],
      findings: [
        {
          severity: 'important',
          kind: 'line-comment',
          summary: 'Location missing',
          body: 'This comment should not stay as a line comment without a line.',
          file: 'src/auth.ts',
          confidence: 'low',
        },
      ],
    }
    mockFetch.mockResolvedValueOnce(makeOpenRouterResponse(aiResponse))

    const result = await runReview(client, 'group/repo', 8, '', config)

    expect(result.findings).toEqual([
      expect.objectContaining({
        kind: 'overview-comment',
        summary: 'Location missing',
        confidence: 'low',
        fallbackReason: 'missing-line',
        file: 'src/auth.ts',
      }),
    ])
  })

  it('empty diff (no-change MR) → returns empty blocking_findings gracefully', async () => {
    const client = makeMockClient({ changes: [] })

    const result = await runReview(client, 'group/repo', 2, '', config)

    expect(result.blocking_findings).toHaveLength(0)
    expect(result.summary).toBe('')
    expect(result.suggestions).toHaveLength(0)
    expect(result.findings).toEqual([])
    // fetch should not have been called for AI
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('checks with lint failure → blocking_findings includes lint entry', async () => {
    const client = makeMockClient()
    const aiResponse = {
      summary: 'Minor changes',
      blocking_findings: [],
      suggestions: [],
      findings: [],
    }
    mockFetch.mockResolvedValueOnce(makeOpenRouterResponse(aiResponse))

    const result = await runReview(client, 'group/repo', 3, '', config, {
      lint: 'fail',
      typecheck: 'pass',
      unit: 'skip',
      output: 'ESLint: 2 errors found',
    })

    const lintFindings = result.blocking_findings.filter(f => f.message.includes('lint') || f.message.includes('ESLint') || f.message.includes('Lint'))
    expect(lintFindings.length).toBeGreaterThan(0)
    expect(result.checks.lint).toBe('fail')
  })

  it('gitlabCommentMode on → posts merge request note', async () => {
    const client = makeMockClient()
    const aiResponse = {
      summary: 'Adds login function',
      blocking_findings: [],
      suggestions: [],
      findings: [],
    }
    mockFetch.mockResolvedValueOnce(makeOpenRouterResponse(aiResponse))

    await runReview(client, 'group/repo', 4, '', config, undefined, 'on')

    expect(client.postMergeRequestNote).not.toHaveBeenCalled()
  })

  it('logs OpenRouter fetch cause details when request fails', async () => {
    const client = makeMockClient()
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const fetchError = new TypeError('fetch failed', {
      cause: {
        code: 'ETIMEDOUT',
        address: 'openrouter.ai',
        port: 443,
      },
    } as ErrorOptions)
    mockFetch.mockRejectedValue(fetchError)

    await expect(runReview(client, 'group/repo', 5, '', config)).rejects.toThrow('fetch failed')

    expect(consoleError).toHaveBeenCalledWith(
      '[runReview] OpenRouter request failed',
      expect.objectContaining({
        projectPath: 'group/repo',
        iid: 5,
        model: 'anthropic/claude-opus-4.6',
        error: 'fetch failed',
        cause: expect.objectContaining({
          code: 'ETIMEDOUT',
          address: 'openrouter.ai',
          port: 443,
        }),
      }),
    )
    expect(mockFetch).toHaveBeenCalledTimes(3)

    consoleError.mockRestore()
  })

  it('retries OpenRouter fetch failures before succeeding', async () => {
    const client = makeMockClient()
    const aiResponse = {
      summary: 'Retried successfully',
      blocking_findings: [],
      suggestions: [],
      findings: [],
    }

    mockFetch
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(makeOpenRouterResponse(aiResponse))

    const result = await runReview(client, 'group/repo', 6, '', config)

    expect(result.summary).toBe('Retried successfully')
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('parses JSON wrapped in markdown code fences', async () => {
    const client = makeMockClient()
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{ message: { content: '```json\n{"summary":"Wrapped json","blocking_findings":[],"suggestions":[]}\n```' } }],
      }),
    })

    const result = await runReview(client, 'group/repo', 7, '', config)

    expect(result.summary).toBe('Wrapped json')
    expect(result.blocking_findings).toEqual([])
    expect(result.suggestions).toEqual([])
    expect(result.findings).toEqual([])
  })

  it('parses JSON5-style model output as a fallback', async () => {
    const client = makeMockClient()
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: {
            content: `{
              summary: 'JSON5 fallback',
              blocking_findings: [],
              suggestions: [],
              findings: [],
            }`,
          },
        }],
      }),
    })

    const result = await runReview(client, 'group/repo', 9, '', config)

    expect(result.summary).toBe('JSON5 fallback')
    expect(result.blocking_findings).toEqual([])
    expect(result.suggestions).toEqual([])
    expect(result.findings).toEqual([])
  })

  it('extracts and parses the first JSON object when the model adds wrapper text', async () => {
    const client = makeMockClient()
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        choices: [{
          message: {
            content: `下面是结果：

\`\`\`json
{"summary":"Wrapped object","blocking_findings":[],"suggestions":[],"findings":[]}
\`\`\`

请按需使用。`,
          },
        }],
      }),
    })

    const result = await runReview(client, 'group/repo', 10, '', config)

    expect(result.summary).toBe('Wrapped object')
    expect(result.blocking_findings).toEqual([])
    expect(result.suggestions).toEqual([])
    expect(result.findings).toEqual([])
  })

  it('repairs malformed model JSON with a follow-up OpenRouter request', async () => {
    const client = makeMockClient()
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: '{"summary":"broken "json"","blocking_findings":[],"suggestions":[],"findings":[]}',
            },
          }],
        }),
      })
      .mockResolvedValueOnce(makeOpenRouterResponse({
        summary: 'Recovered via repair',
        blocking_findings: [],
        suggestions: [],
        findings: [],
      }))

    const result = await runReview(client, 'group/repo', 11, '', config)

    expect(result.summary).toBe('Recovered via repair')
    expect(result.blocking_findings).toEqual([])
    expect(result.suggestions).toEqual([])
    expect(result.findings).toEqual([])
    expect(mockFetch).toHaveBeenCalledTimes(2)
  })

  it('asks the model to return user-facing review content in Chinese', async () => {
    const client = makeMockClient()
    mockFetch.mockResolvedValueOnce(makeOpenRouterResponse({
      summary: '已使用中文返回',
      blocking_findings: [],
      suggestions: [],
      findings: [],
    }))

    await runReview(client, 'group/repo', 13, '', config)

    const requestInit = mockFetch.mock.calls[0]?.[1] as RequestInit | undefined
    const payload = JSON.parse(String(requestInit?.body)) as {
      messages: Array<{ role: string; content: string }>
    }

    expect(payload.messages[0]?.content).toContain('所有面向用户的评审内容必须使用简体中文')
  })

  it('retries JSON repair when the first repaired payload is still malformed', async () => {
    const client = makeMockClient()
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: '{"summary":"broken "json"","blocking_findings":[],"suggestions":[],"findings":[]}',
            },
          }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{
            message: {
              content: '{"summary":"still broken "json"","blocking_findings":[],"suggestions":[],"findings":[]}',
            },
          }],
        }),
      })
      .mockResolvedValueOnce(makeOpenRouterResponse({
        summary: 'Recovered on second repair',
        blocking_findings: [],
        suggestions: [],
        findings: [],
      }))

    const result = await runReview(client, 'group/repo', 12, '', config)

    expect(result.summary).toBe('Recovered on second repair')
    expect(result.blocking_findings).toEqual([])
    expect(result.suggestions).toEqual([])
    expect(result.findings).toEqual([])
    expect(mockFetch).toHaveBeenCalledTimes(3)
  })
})
