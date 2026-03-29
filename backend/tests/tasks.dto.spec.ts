import { describe, expect, it } from 'vitest'
import { parseTaskListQuery } from '../src/modules/tasks/dto.js'

describe('parseTaskListQuery', () => {
  it('accepts partial as a valid task status', () => {
    expect(parseTaskListQuery({ status: 'partial', limit: '20' })).toEqual({
      status: 'partial',
      projectPath: undefined,
      limit: 20,
    })
  })
})
