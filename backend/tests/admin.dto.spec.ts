import { describe, expect, it } from 'vitest'
import { parseAdminTaskListQuery, parseCreateManualTaskDto } from '../src/modules/admin/dto.js'

describe('admin dto', () => {
  it('accepts partial as a valid admin task list status', () => {
    expect(parseAdminTaskListQuery({ status: 'partial', page: '2', pageSize: '10' })).toEqual({
      status: 'partial',
      projectPath: undefined,
      page: 2,
      pageSize: 10,
    })
  })

  it('accepts partial as a valid manual task status', () => {
    expect(parseCreateManualTaskDto({
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/1',
      status: 'partial',
    })).toEqual({
      mrUrl: 'https://gitlab.example.com/group/repo/-/merge_requests/1',
      projectPath: undefined,
      mrIid: undefined,
      headSha: undefined,
      status: 'partial',
      senderContext: undefined,
    })
  })
})
