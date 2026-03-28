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

  describe('getMergeRequestSummary', () => {
    it('returns MR metadata and changes together', async () => {
      mockFetch
        .mockResolvedValueOnce({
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
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            diff_refs: {
              base_sha: 'base123',
              start_sha: 'start123',
              head_sha: 'head123',
            },
            changes: [
              {
                old_path: 'src/foo.ts',
                new_path: 'src/foo.ts',
                diff: '@@ -1 +1 @@\n-old\n+new\n',
                new_file: false,
                deleted_file: false,
                renamed_file: false,
              },
            ],
          }),
        })

      const summary = await client.getMergeRequestSummary(projectPath, 42)

      expect(summary.mergeRequest.title).toBe('Test MR')
      expect(summary.mergeRequest.sha).toBe('abc123')
      expect(summary.diffRefs).toEqual({
        base_sha: 'base123',
        start_sha: 'start123',
        head_sha: 'head123',
      })
      expect(summary.changes).toHaveLength(1)
      expect(summary.changes[0].new_path).toBe('src/foo.ts')
      expect(mockFetch).toHaveBeenCalledTimes(2)
    })
  })

  describe('postMergeRequestDiffNote', () => {
    it('posts a diff discussion when file and line match the current MR diff', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            diff_refs: {
              base_sha: 'base123',
              start_sha: 'start123',
              head_sha: 'head123',
            },
            changes: [
              {
                old_path: 'src/foo.ts',
                new_path: 'src/foo.ts',
                diff: '@@ -40,2 +40,4 @@\n context\n+added line\n+another line\n',
                new_file: false,
                deleted_file: false,
                renamed_file: false,
              },
            ],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 201,
          json: async () => ({ id: 99 }),
        })

      await client.postMergeRequestDiffNote(projectPath, 42, {
        body: 'Missing null guard',
        file: 'src/foo.ts',
        newLine: 41,
      })

      expect(mockFetch).toHaveBeenCalledTimes(2)
      const [url, options] = mockFetch.mock.calls[1]
      expect(String(url)).toContain('/discussions')
      expect(options.method).toBe('POST')
      expect(JSON.parse(options.body)).toEqual(expect.objectContaining({
        body: 'Missing null guard',
        position: expect.objectContaining({
          position_type: 'text',
          base_sha: 'base123',
          start_sha: 'start123',
          head_sha: 'head123',
          new_path: 'src/foo.ts',
          new_line: 41,
        }),
      }))
    })

    it('rejects missing line information with a validation error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          diff_refs: {
            base_sha: 'base123',
            start_sha: 'start123',
            head_sha: 'head123',
          },
          changes: [
            {
              old_path: 'src/foo.ts',
              new_path: 'src/foo.ts',
              diff: '@@ -1 +1 @@\n-old\n+new\n',
              new_file: false,
              deleted_file: false,
              renamed_file: false,
            },
          ],
        }),
      })

      await expect(client.postMergeRequestDiffNote(projectPath, 42, {
        body: 'Cross-file issue',
        file: 'src/foo.ts',
      })).rejects.toThrow('requires a valid diff location: missing newLine/oldLine')

      expect(mockFetch).toHaveBeenCalledTimes(1)
    })

    it('rejects files that are not present in the current MR diff', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          diff_refs: {
            base_sha: 'base123',
            start_sha: 'start123',
            head_sha: 'head123',
          },
          changes: [
            {
              old_path: 'src/foo.ts',
              new_path: 'src/foo.ts',
              diff: '@@ -1 +1 @@\n-old\n+new\n',
              new_file: false,
              deleted_file: false,
              renamed_file: false,
            },
          ],
        }),
      })

      await expect(client.postMergeRequestDiffNote(projectPath, 42, {
        body: 'Cross-file issue',
        file: 'src/unknown.ts',
        newLine: 1,
      })).rejects.toThrow('requires a valid diff location: file not found in MR diff')

      expect(mockFetch).toHaveBeenCalledTimes(1)
    })

    it('uses old_path/old_line correctly for rename and delete scenarios', async () => {
      mockFetch
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            diff_refs: {
              base_sha: 'base123',
              start_sha: 'start123',
              head_sha: 'head123',
            },
            changes: [
              {
                old_path: 'src/legacy.ts',
                new_path: 'src/modern.ts',
                diff: '@@ -10,2 +10,2 @@\n-old implementation\n+new implementation\n',
                new_file: false,
                deleted_file: false,
                renamed_file: true,
              },
            ],
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 201,
          json: async () => ({ id: 101 }),
        })

      await client.postMergeRequestDiffNote(projectPath, 42, {
        body: 'Legacy path still matters here',
        file: 'src/legacy.ts',
        oldLine: 10,
      })

      const [, options] = mockFetch.mock.calls[1]
      expect(JSON.parse(options.body)).toEqual(expect.objectContaining({
        position: expect.objectContaining({
          old_path: 'src/legacy.ts',
          new_path: 'src/modern.ts',
          old_line: 10,
        }),
      }))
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
