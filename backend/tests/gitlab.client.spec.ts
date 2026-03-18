import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GitLabClient } from '../src/gitlab/client.js'

describe('GitLabClient', () => {
  const mockFetch = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch)
    mockFetch.mockReset()
  })

  const client = new GitLabClient('https://gitlab.example.com', 'test-token')
  const projectPath = 'group/repo'

  describe('getMergeRequest', () => {
    it('returns MR with expected fields on success', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          iid: 42,
          title: 'Test MR',
          state: 'opened',
          author: { name: 'Alice', username: 'alice' },
          sha: 'abc123',
          source_branch: 'feature/foo',
          target_branch: 'main',
          web_url: 'https://gitlab.example.com/group/repo/-/merge_requests/42',
        }),
      })

      const mr = await client.getMergeRequest(projectPath, 42)

      expect(mr.iid).toBe(42)
      expect(mr.title).toBe('Test MR')
      expect(mr.state).toBe('opened')
      expect(mr.author.name).toBe('Alice')
      expect(mr.author.username).toBe('alice')
      expect(mr.sha).toBe('abc123')
      expect(mr.source_branch).toBe('feature/foo')
      expect(mr.target_branch).toBe('main')
    })
  })

  describe('getMergeRequestChanges', () => {
    it('returns changes array on success', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          changes: [
            {
              old_path: 'src/foo.ts',
              new_path: 'src/foo.ts',
              diff: '@@ -1,3 +1,4 @@\n+// new line\n',
              new_file: false,
              deleted_file: false,
              renamed_file: false,
            },
          ],
        }),
      })

      const changes = await client.getMergeRequestChanges(projectPath, 42)

      expect(changes).toHaveLength(1)
      expect(changes[0].old_path).toBe('src/foo.ts')
      expect(changes[0].new_path).toBe('src/foo.ts')
      expect(changes[0].diff).toContain('new line')
    })
  })

  describe('postMergeRequestNote', () => {
    it('calls fetch with POST and body field', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ id: 1 }),
      })

      await client.postMergeRequestNote(projectPath, 42, 'LGTM!')

      expect(mockFetch).toHaveBeenCalledOnce()
      const [url, options] = mockFetch.mock.calls[0]
      expect(options.method).toBe('POST')
      const bodyParsed = JSON.parse(options.body)
      expect(bodyParsed.body).toBe('LGTM!')
      expect(url).toContain('group%2Frepo')
    })
  })

  describe('error handling', () => {
    it('throws with "permission" on 401 response', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })

      await expect(client.getMergeRequest(projectPath, 1)).rejects.toThrow('permission')
    })

    it('throws with "permission" on 403 response', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) })

      await expect(client.getMergeRequest(projectPath, 1)).rejects.toThrow('permission')
    })

    it('throws with "not found" on 404 response', async () => {
      mockFetch.mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })

      await expect(client.getMergeRequest(projectPath, 1)).rejects.toThrow('not found')
    })

    it('retries network fetch failures before succeeding', async () => {
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      mockFetch
        .mockRejectedValueOnce(new TypeError('fetch failed', {
          cause: { code: 'ETIMEDOUT', address: 'gitlab.example.com', port: 443 },
        } as ErrorOptions))
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            iid: 42,
            title: 'Retried MR',
            state: 'opened',
            author: { name: 'Alice', username: 'alice' },
            sha: 'abc123',
            source_branch: 'feature/foo',
            target_branch: 'main',
            web_url: 'https://gitlab.example.com/group/repo/-/merge_requests/42',
          }),
        })

      const mr = await client.getMergeRequest(projectPath, 42)

      expect(mr.title).toBe('Retried MR')
      expect(mockFetch).toHaveBeenCalledTimes(2)
      expect(consoleWarn).toHaveBeenCalledWith(
        '[GitLabClient] retrying network error',
        expect.objectContaining({
          url: expect.stringContaining('/merge_requests/42'),
          attempt: 1,
          error: 'fetch failed',
          cause: expect.objectContaining({ code: 'ETIMEDOUT', address: 'gitlab.example.com', port: 443 }),
        }),
      )
      consoleWarn.mockRestore()
    })
  })
})
