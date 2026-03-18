export interface MergeRequest {
  iid: number
  title: string
  state: string
  author: { name: string; username: string }
  sha: string
  source_branch: string
  target_branch: string
  web_url: string
}

export interface MRChange {
  old_path: string
  new_path: string
  diff: string
  new_file: boolean
  deleted_file: boolean
  renamed_file: boolean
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
    const url = `${this.projectUrl(projectPath)}/merge_requests/${iid}/changes`
    const res = await this.request(url)
    const data = await res.json() as { changes: MRChange[] }
    return data.changes
  }

  async postMergeRequestNote(projectPath: string, iid: number, body: string): Promise<void> {
    const url = `${this.projectUrl(projectPath)}/merge_requests/${iid}/notes`
    await this.request(url, {
      method: 'POST',
      body: JSON.stringify({ body }),
    })
  }
}
