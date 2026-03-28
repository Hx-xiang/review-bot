import type { AppConfig } from '../config.js'
import type { SettingsRepo } from '../store/types.js'
import type {
  DiffNoteInput,
  MergeRequest,
  MRChange,
  MergeRequestChangesResponse,
} from './types.js'

export type { DiffNoteInput, MergeRequest, MRChange } from './types.js'

export interface MergeRequestSummary {
  mergeRequest: MergeRequest
  changes: MRChange[]
  diffRefs: MergeRequestChangesResponse['diff_refs']
}

const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 504])
const MAX_FETCH_ATTEMPTS = 3

export class GitLabClient {
  constructor(private baseUrl: string, private token: string) {}

  private get headers() {
    return {
      'PRIVATE-TOKEN': this.token,
      'Content-Type': 'application/json',
    }
  }

  private async request(url: string, options?: RequestInit): Promise<Response> {
    let lastError: unknown

    for (let attempt = 1; attempt <= MAX_FETCH_ATTEMPTS; attempt += 1) {
      try {
        const res = await fetch(url, { ...options, headers: this.headers })
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            throw new Error(`GitLab permission denied: HTTP ${res.status}`)
          }
          if (res.status === 404) {
            throw new Error(`GitLab resource not found: ${url}`)
          }
          if (RETRYABLE_HTTP_STATUS.has(res.status) && attempt < MAX_FETCH_ATTEMPTS) {
            console.warn('[GitLabClient] retrying HTTP error', { url, status: res.status, attempt })
            continue
          }
          throw new Error(`GitLab API error: HTTP ${res.status}`)
        }
        return res
      } catch (err) {
        lastError = err
        const isNetworkError = err instanceof TypeError && err.message === 'fetch failed'
        const cause = err instanceof Error && 'cause' in err
          ? (err as Error & { cause?: unknown }).cause
          : undefined
        if (isNetworkError && attempt < MAX_FETCH_ATTEMPTS) {
          console.warn('[GitLabClient] retrying network error', {
            url,
            attempt,
            error: err.message,
            cause,
          })
          continue
        }
        throw err
      }
    }

    throw lastError instanceof Error ? lastError : new Error('GitLab request failed')
  }

  private projectUrl(projectPath: string): string {
    return `${this.baseUrl}/api/v4/projects/${encodeURIComponent(projectPath)}`
  }

  async getMergeRequest(projectPath: string, iid: number): Promise<MergeRequest> {
    const url = `${this.projectUrl(projectPath)}/merge_requests/${iid}`
    const res = await this.request(url)
    return res.json() as Promise<MergeRequest>
  }

  async getMergeRequestChanges(projectPath: string, iid: number): Promise<MRChange[]> {
    const data = await this.getMergeRequestChangesWithDiffRefs(projectPath, iid)
    return data.changes
  }

  async getMergeRequestChangesWithDiffRefs(projectPath: string, iid: number): Promise<MergeRequestChangesResponse> {
    const url = `${this.projectUrl(projectPath)}/merge_requests/${iid}/changes`
    const res = await this.request(url)
    return res.json() as Promise<MergeRequestChangesResponse>
  }

  async getMergeRequestSummary(projectPath: string, iid: number): Promise<MergeRequestSummary> {
    const [mergeRequest, changesResponse] = await Promise.all([
      this.getMergeRequest(projectPath, iid),
      this.getMergeRequestChangesWithDiffRefs(projectPath, iid),
    ])

    return {
      mergeRequest,
      changes: changesResponse.changes,
      diffRefs: changesResponse.diff_refs,
    }
  }

  async postMergeRequestNote(projectPath: string, iid: number, body: string): Promise<void> {
    const url = `${this.projectUrl(projectPath)}/merge_requests/${iid}/notes`
    await this.request(url, {
      method: 'POST',
      body: JSON.stringify({ body }),
    })
  }

  async postMergeRequestDiffNote(projectPath: string, iid: number, input: DiffNoteInput): Promise<void> {
    const { diff_refs, changes } = await this.getMergeRequestChangesWithDiffRefs(projectPath, iid)
    const change = this.findMatchingChange(changes, input.file)

    this.assertHasUsableLine(input)
    this.assertLineExistsInDiff(change, input)

    const position = {
      position_type: 'text',
      base_sha: diff_refs.base_sha,
      start_sha: diff_refs.start_sha,
      head_sha: diff_refs.head_sha,
      new_path: change.new_path,
      old_path: change.old_path,
      ...(typeof input.newLine === 'number' ? { new_line: input.newLine } : {}),
      ...(typeof input.oldLine === 'number' ? { old_line: input.oldLine } : {}),
    }
    const url = `${this.projectUrl(projectPath)}/merge_requests/${iid}/discussions`

    await this.request(url, {
      method: 'POST',
      body: JSON.stringify({
        body: input.body,
        position,
      }),
    })
  }

  private findMatchingChange(changes: MRChange[], file: string): MRChange {
    const change = changes.find(item => item.new_path === file || item.old_path === file)
    if (!change) {
      throw new Error(`Diff note requires a valid diff location: file not found in MR diff (${file})`)
    }
    return change
  }

  private assertHasUsableLine(input: DiffNoteInput): void {
    if (typeof input.newLine !== 'number' && typeof input.oldLine !== 'number') {
      throw new Error(`Diff note requires a valid diff location: missing newLine/oldLine for ${input.file}`)
    }
  }

  private assertLineExistsInDiff(change: MRChange, input: DiffNoteInput): void {
    const { newLines, oldLines } = this.collectDiffLines(change)

    if (typeof input.newLine === 'number' && !newLines.has(input.newLine)) {
      throw new Error(`Diff note requires a valid diff location: new line ${input.newLine} not found in ${change.new_path}`)
    }

    if (typeof input.oldLine === 'number' && !oldLines.has(input.oldLine)) {
      throw new Error(`Diff note requires a valid diff location: old line ${input.oldLine} not found in ${change.old_path}`)
    }
  }

  private collectDiffLines(change: MRChange): { newLines: Set<number>; oldLines: Set<number> } {
    const newLines = new Set<number>()
    const oldLines = new Set<number>()
    let oldLine = 0
    let newLine = 0

    for (const line of change.diff.split('\n')) {
      const hunkMatch = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/)
      if (hunkMatch) {
        oldLine = parseInt(hunkMatch[1], 10)
        newLine = parseInt(hunkMatch[2], 10)
        continue
      }

      if (!line) continue

      const prefix = line[0]
      if (prefix === '+') {
        newLines.add(newLine)
        newLine += 1
        continue
      }
      if (prefix === '-') {
        oldLines.add(oldLine)
        oldLine += 1
        continue
      }
      if (prefix === ' ') {
        oldLine += 1
        newLine += 1
      }
    }

    return { newLines, oldLines }
  }
}

export class ConfigurableGitLabClient {
  private cache?: { baseUrl: string; token: string; expiresAt: number }
  private static CACHE_TTL_MS = 5 * 60 * 1000

  constructor(private config: AppConfig, private settingsRepo: SettingsRepo) {}

  private async resolveCredentials(): Promise<{ baseUrl: string; token: string }> {
    if (this.cache && this.cache.expiresAt > Date.now()) {
      return { baseUrl: this.cache.baseUrl, token: this.cache.token }
    }
    const baseUrlSetting = await this.settingsRepo.getSetting?.('gitlab_base_url')
    const tokenSetting = await this.settingsRepo.getSetting?.('gitlab_access_token')
    const baseUrl = typeof baseUrlSetting?.value === 'string' && baseUrlSetting.value.trim().length > 0
      ? baseUrlSetting.value.trim().replace(/\/$/, '')
      : this.config.gitlabBaseUrl
    const token = typeof tokenSetting?.value === 'string' && tokenSetting.value.trim().length > 0
      ? tokenSetting.value.trim()
      : this.config.gitlabToken
    if (!baseUrl || !token) {
      throw new Error('GitLab base URL 或 Access Token 未配置完整')
    }
    this.cache = { baseUrl, token, expiresAt: Date.now() + ConfigurableGitLabClient.CACHE_TTL_MS }
    return { baseUrl, token }
  }

  private async withClient<T>(fn: (client: GitLabClient) => Promise<T>): Promise<T> {
    const { baseUrl, token } = await this.resolveCredentials()
    const client = new GitLabClient(baseUrl, token)
    return fn(client)
  }

  async getMergeRequest(projectPath: string, iid: number): Promise<MergeRequest> {
    return this.withClient(client => client.getMergeRequest(projectPath, iid))
  }

  async getMergeRequestChanges(projectPath: string, iid: number): Promise<MRChange[]> {
    return this.withClient(client => client.getMergeRequestChanges(projectPath, iid))
  }

  async getMergeRequestChangesWithDiffRefs(projectPath: string, iid: number): Promise<MergeRequestChangesResponse> {
    return this.withClient(client => client.getMergeRequestChangesWithDiffRefs(projectPath, iid))
  }

  async getMergeRequestSummary(projectPath: string, iid: number): Promise<MergeRequestSummary> {
    return this.withClient(client => client.getMergeRequestSummary(projectPath, iid))
  }

  async postMergeRequestNote(projectPath: string, iid: number, body: string): Promise<void> {
    return this.withClient(client => client.postMergeRequestNote(projectPath, iid, body))
  }

  async postMergeRequestDiffNote(projectPath: string, iid: number, input: DiffNoteInput): Promise<void> {
    return this.withClient(client => client.postMergeRequestDiffNote(projectPath, iid, input))
  }
}
