import { describe, it, expect } from 'vitest'
import { parseCommand } from '../src/dingtalk/parseCommand.js'

describe('parseCommand', () => {
  it('parses pure review command', () => {
    const result = parseCommand(
      'review https://gitlab.example.com/group/repo/-/merge_requests/123'
    )
    expect(result).toEqual({
      action: 'review',
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/123',
    })
  })

  it('parses review command with @mention prefix', () => {
    const result = parseCommand(
      '@bot review https://gitlab.example.com/group/repo/-/merge_requests/123'
    )
    expect(result).toEqual({
      action: 'review',
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/123',
    })
  })

  it('parses status command', () => {
    const result = parseCommand('status abc-123')
    expect(result).toEqual({ action: 'status', taskId: 'abc-123' })
  })

  it('throws on unsupported command', () => {
    expect(() => parseCommand('hello world')).toThrow(/unsupported/i)
  })

  it('throws on empty string', () => {
    expect(() => parseCommand('')).toThrow(/empty/i)
  })
})
