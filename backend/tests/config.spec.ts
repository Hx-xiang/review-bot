import { describe, it, expect } from 'vitest'
import { loadConfig } from '../src/config.js'

const BASE_ENV = {
  GITLAB_BASE_URL: 'https://gitlab.example.com',
  GITLAB_TOKEN: 'glpat-test-token',
  DINGTALK_APP_KEY: 'app-key-123',
  DINGTALK_APP_SECRET: 'app-secret-456',
  DATABASE_URL: 'mysql://user:pass@127.0.0.1:3306/review_bot',
}

describe('loadConfig', () => {
  it('缺少 GITLAB_BASE_URL 时抛错', () => {
    const env = { ...BASE_ENV, GITLAB_BASE_URL: '' }
    expect(() => loadConfig(env)).toThrow('GITLAB_BASE_URL')
  })

  it('缺少 GITLAB_TOKEN 时抛错', () => {
    const env = { ...BASE_ENV, GITLAB_TOKEN: '' }
    expect(() => loadConfig(env)).toThrow('GITLAB_TOKEN')
  })

  it('缺少 DATABASE_URL 时抛错', () => {
    const env = { ...BASE_ENV, DATABASE_URL: '' }
    expect(() => loadConfig(env)).toThrow('DATABASE_URL')
  })

  it('所有必填变量存在时返回正确配置', () => {
    const config = loadConfig(BASE_ENV)
    expect(config.gitlabBaseUrl).toBe('https://gitlab.example.com')
    expect(config.gitlabToken).toBe('glpat-test-token')
    expect(config.dingtalkAppKey).toBe('app-key-123')
    expect(config.dingtalkAppSecret).toBe('app-secret-456')
    expect(config.databaseUrl).toBe('mysql://user:pass@127.0.0.1:3306/review_bot')
    expect(config.gitlabCommentMode).toBe('off')
    expect(config.port).toBe(17001)
  })

  it('未配置 OPENROUTER_MODEL 时默认使用 anthropic/claude-opus-4.6', () => {
    const config = loadConfig(BASE_ENV)
    expect(config.openrouterModel).toBe('anthropic/claude-opus-4.6')
  })

  it('配置 OPENROUTER_MODEL 时使用环境变量值', () => {
    const config = loadConfig({ ...BASE_ENV, OPENROUTER_MODEL: 'anthropic/claude-opus-4.6' })
    expect(config.openrouterModel).toBe('anthropic/claude-opus-4.6')
  })
})
