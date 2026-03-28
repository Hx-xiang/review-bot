import { describe, expect, it } from 'vitest'
import { parseReviewCommand } from '../src/intake/command.js'

describe('parseReviewCommand', () => {
  it('accepts review <mr-url>', () => {
    expect(parseReviewCommand(
      'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
      ['git-web.shulex-tech.com'],
    )).toEqual({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
    })
  })

  it('accepts deep review <mr-url>', () => {
    expect(parseReviewCommand(
      'deep review https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
      ['git-web.shulex-tech.com'],
    )).toEqual({
      action: 'deep_review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
    })
  })

  it('normalizes a /diffs url to the canonical mr url', () => {
    expect(parseReviewCommand(
      'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/123/diffs?foo=bar',
      ['git-web.shulex-tech.com'],
    )).toEqual({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
    })
  })

  it('rejects url-only input', () => {
    expect(() => parseReviewCommand(
      'https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
      ['git-web.shulex-tech.com'],
    )).toThrow(/unsupported command/i)
  })

  it('rejects non-review verbs', () => {
    expect(() => parseReviewCommand(
      'check https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
      ['git-web.shulex-tech.com'],
    )).toThrow(/unsupported command/i)
  })

  it('rejects multiple urls', () => {
    expect(() => parseReviewCommand(
      'review https://git-web.shulex-tech.com/group/repo/-/merge_requests/1 https://git-web.shulex-tech.com/group/repo/-/merge_requests/2',
      ['git-web.shulex-tech.com'],
    )).toThrow(/multiple urls/i)
  })

  it('rejects unsupported hosts', () => {
    expect(() => parseReviewCommand(
      'review https://gitlab.example.com/group/repo/-/merge_requests/123',
      ['git-web.shulex-tech.com'],
    )).toThrow(/unsupported host/i)
  })
})
