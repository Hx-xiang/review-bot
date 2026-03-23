import { describe, it, expect } from 'vitest'
import { parseCommand } from '../src/dingtalk/parseCommand.js'

describe('parseCommand', () => {
  it('parses a bare supported gitlab mr url as review intent', () => {
    const result = parseCommand(
      'https://git-web.shulex-tech.com/group/repo/-/merge_requests/123'
    )
    expect(result).toEqual({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
    })
  })

  it('parses natural language with mention and mr url as review intent', () => {
    const result = parseCommand(
      '@bot 帮我看看 https://git-web.shulex-tech.com/group/repo/-/merge_requests/123'
    )
    expect(result).toEqual({
      action: 'review',
      mrUrl: 'https://git-web.shulex-tech.com/group/repo/-/merge_requests/123',
    })
  })

  it('throws when no url is found', () => {
    expect(() => parseCommand('帮我看看这个 MR')).toThrow(/no url/i)
  })

  it('throws when multiple urls are found', () => {
    expect(() => parseCommand(
      '看这两个 https://git-web.shulex-tech.com/group/repo/-/merge_requests/1 https://git-web.shulex-tech.com/group/repo/-/merge_requests/2'
    )).toThrow(/multiple urls/i)
  })

  it('throws when host is unsupported', () => {
    expect(() => parseCommand(
      'https://gitlab.example.com/group/repo/-/merge_requests/123',
      ['git-web.shulex-tech.com'],
    )).toThrow(/unsupported host/i)
  })

  it('throws when url is not a merge request link', () => {
    expect(() => parseCommand('https://git-web.shulex-tech.com/group/repo/-/issues/123')).toThrow(/invalid mr url/i)
  })
})
