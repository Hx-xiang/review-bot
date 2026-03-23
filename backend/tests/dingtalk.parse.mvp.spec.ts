import { describe, it, expect } from 'vitest'
import { parseCommand } from '../src/dingtalk/parseCommand.js'

describe('parseCommand mvp url normalization', () => {
  it('normalizes a /diffs mr url into the main mr url', () => {
    const result = parseCommand(
      'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1726/diffs'
    )

    expect(result).toEqual({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1726',
    })
  })

  it('normalizes an mr url with query string into the main mr url', () => {
    const result = parseCommand(
      'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1726/diffs?commit_id=abc#note_1'
    )

    expect(result).toEqual({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/1726',
    })
  })
})
