import { describe, it, expect } from 'vitest'
import { createMysqlPool } from '../src/store/mysql.js'
import { loadConfig } from '../src/config.js'

const BASE_ENV = {
  GITLAB_BASE_URL: 'https://gitlab.example.com',
  GITLAB_TOKEN: 'glpat-test-token',
  DINGTALK_APP_KEY: 'app-key-123',
  DINGTALK_APP_SECRET: 'app-secret-456',
  DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/review_bot',
}

describe('mysql storage foundation', () => {
  it('loads OceanBase/MySQL database URL from config', () => {
    const config = loadConfig(BASE_ENV)
    expect(config.databaseUrl).toBe('mysql://user:pass@127.0.0.1:3306/review_bot')
  })

  it('creates a mysql pool lazily from the database url', async () => {
    const pool = createMysqlPool(BASE_ENV.DATABASE_URL)
    expect(pool).toBeDefined()
    expect(typeof pool.getConnection).toBe('function')
    await pool.end()
  })
})
